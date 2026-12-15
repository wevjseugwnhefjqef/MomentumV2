// ai.js — Claude features: meal scan (photo → nutrition estimate + short health note) and the daily food check.
// Shrinks your photo, holds the instructions sent to Claude, calls the API and checks the answer.
//
// Your API key lives only in this phone's storage (under its own name, so it's never in backups).
// Calls go straight from the phone to the Claude API. Nothing passes through GitHub or any other server.

import { state } from './store.js';

const KEY_STORE = 'momentum.aiKey';
const API_URL = 'https://api.anthropic.com/v1/messages';

/** Models you can pick in Settings. Prices: platform.claude.com/docs/en/about-claude/pricing */
export const MODELS = {
  'claude-haiku-5-5': { label: 'Fast (Haiku 5.5)', note: 'Quick and very cheap. Roughly $1 covers about 2,000 scans.' },
  'claude-sonnet-5-5': { label: 'Most accurate (Sonnet 5.5)', note: 'A bit slower. Roughly 1 cent per scan.' },
};
export const DEFAULT_MODEL = 'claude-haiku-5-5';
const model = () => (MODELS[state.settings.aiModel] ? state.settings.aiModel : DEFAULT_MODEL);

/* ---------- Key storage (this phone only) ---------- */

export function getKey() {
  try { return localStorage.getItem(KEY_STORE) || ''; } catch (e) { return ''; }
}
export function setKey(k) {
  try { if (k) localStorage.setItem(KEY_STORE, k); else localStorage.removeItem(KEY_STORE); } catch (e) { /* storage blocked */ }
}

/* ---------- Photo prep ---------- */

/**
 * Shrinks a photo to at most `maxEdge` px on its long side (JPEG), and makes an 80 px square thumbnail.
 * The full-size photo is never stored.
 */
export async function prepareImage(file, maxEdge = 1024) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('image'));
      i.src = url;
    });
    const w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) throw new Error('image');
    const s = Math.min(1, maxEdge / Math.max(w, h));
    const cw = Math.round(w * s), ch = Math.round(h * s);
    const c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    c.getContext('2d').drawImage(img, 0, 0, cw, ch);
    const dataUrl = c.toDataURL('image/jpeg', 0.82);

    const t = document.createElement('canvas');
    t.width = 80; t.height = 80;
    const side = Math.min(w, h);
    t.getContext('2d').drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, 80, 80);
    const thumb = t.toDataURL('image/jpeg', 0.6);

    return { dataUrl, base64: dataUrl.slice(dataUrl.indexOf(',') + 1), width: cw, height: ch, thumb };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ---------- What we ask the AI ---------- */

const SYSTEM = `You estimate nutrition from a photo of food for a personal food log.

Rules:
- Identify every food and drink in the photo. Estimate portions using size clues: plate, bowl, utensils, hands, packaging.
- The user's description beats the photo when they disagree. If they name a restaurant or brand, use its published nutrition if you know it.
- Count hidden calories: cooking oil, butter, dressing, sauces, cheese, sugary drinks.
- Use standard nutrition values (like USDA). For every item, calories should roughly equal protein×4 + carbs×4 + fat×9; fix them if not.
- Estimate the full amount shown. Do not reduce it for how much the user ate; the app handles that separately.
- If the photo is too unclear to estimate, say what you need in "needs_more_info" and set confidence to "low". Otherwise leave "needs_more_info" as an empty string.
- "portion" is short and concrete, like "1 cup", "6 oz", "2 slices". "grams" is your best estimate of the item's weight.
- "assumptions" is one short sentence on the biggest assumption, like "Assumed 1 tbsp cooking oil".
- Round calories to whole numbers and grams of macros to one decimal.
- "health_rating" is how healthy this meal is overall: "healthy", "mixed" or "unhealthy".
- "health_note" is a quick take in 1–2 short, friendly sentences (under 35 words): what's good about it and, if it helps, one simple swap or addition. No lecturing.

Reply with JSON only, no other text, in exactly this shape:
{"items":[{"name":"","portion":"","grams":0,"calories":0,"protein_g":0,"carbs_g":0,"fat_g":0}],"confidence":"high|medium|low","assumptions":"","needs_more_info":"","health_rating":"healthy|mixed|unhealthy","health_note":""}`;

const ITEM_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    name: { type: 'string' },
    portion: { type: 'string' },
    grams: { type: 'number' },
    calories: { type: 'number' },
    protein_g: { type: 'number' },
    carbs_g: { type: 'number' },
    fat_g: { type: 'number' },
  },
  required: ['name', 'portion', 'grams', 'calories', 'protein_g', 'carbs_g', 'fat_g'],
};

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    items: { type: 'array', items: ITEM_SCHEMA },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    assumptions: { type: 'string' },
    needs_more_info: { type: 'string' },
    health_rating: { type: 'string', enum: ['healthy', 'mixed', 'unhealthy'] },
    health_note: { type: 'string' },
  },
  required: ['items', 'confidence', 'assumptions', 'needs_more_info', 'health_rating', 'health_note'],
};

const RATINGS = ['healthy', 'mixed', 'unhealthy'];

/* ---------- Talking to the API ---------- */

export class AIError extends Error {
  constructor(kind, message, status = 0) { super(message); this.kind = kind; this.status = status; }
}

async function post(body, key, signal) {
  let res;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        // Required for calling the API straight from a browser with your own key
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify(body),
    });
  } catch (e) {
    if (e && e.name === 'AbortError') throw new AIError('cancelled', 'Cancelled');
    throw new AIError('network', 'Couldn’t reach the AI. Check your internet connection.');
  }
  let data = null;
  try { data = await res.json(); } catch (e) { /* not JSON */ }
  if (!res.ok) {
    const msg = (data && data.error && data.error.message) || '';
    if (res.status === 401 || res.status === 403) {
      throw new AIError('key', 'Your API key didn’t work. Check it in Settings › AI.', res.status);
    }
    if (/credit balance/i.test(msg)) {
      throw new AIError('credits', 'Your Claude API credits have run out. Add more in the Claude Console.', res.status);
    }
    if (res.status === 429 || res.status === 529 || res.status >= 500) {
      throw new AIError('busy', 'The AI is busy right now. Try again in a minute.', res.status);
    }
    throw new AIError('request', msg || `The AI request failed (error ${res.status}).`, res.status);
  }
  return data;
}

/** Sends a tiny request to check the key works. Resolves true, or throws AIError. */
export async function testKey(key) {
  if (!key) throw new AIError('key', 'Paste your API key first.');
  await post({ model: model(), max_tokens: 16, messages: [{ role: 'user', content: 'Reply with the word OK.' }] }, key);
  return true;
}

/** Pull the JSON out of the reply and clean it up. Returns null when it can't be read. */
export function parseReply(data, clean = normalize) {
  if (!data || !Array.isArray(data.content) || data.stop_reason === 'refusal') return null;
  const text = data.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  if (!text) return null;
  let obj = null;
  const attempts = [text, text.replace(/^```(?:json)?\s*|\s*```$/g, ''), text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)];
  for (const t of attempts) {
    try { obj = JSON.parse(t); break; } catch (e) { /* try the next way */ }
  }
  return obj ? clean(obj) : null;
}

const n = (v) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : 0; };
const r1 = (x) => Math.round(x * 10) / 10;

export function normalize(obj) {
  if (!obj || !Array.isArray(obj.items)) return null;
  const items = obj.items.filter((it) => it && typeof it === 'object').map((it) => {
    const p = r1(n(it.protein_g)), c = r1(n(it.carbs_g)), f = r1(n(it.fat_g));
    let cal = Math.round(n(it.calories));
    // Keep calories honest: they should be close to protein×4 + carbs×4 + fat×9
    const fromMacros = p * 4 + c * 4 + f * 9;
    if (fromMacros > 0 && (cal === 0 || Math.abs(cal - fromMacros) / fromMacros > 0.25)) cal = Math.round(fromMacros);
    return {
      name: String(it.name || '').trim() || 'Food',
      portion: String(it.portion || '').trim(),
      grams: Math.round(n(it.grams)),
      calories: cal,
      protein_g: p,
      carbs_g: c,
      fat_g: f,
    };
  });
  const conf = String(obj.confidence || '').toLowerCase();
  return {
    items,
    confidence: ['high', 'medium', 'low'].includes(conf) ? conf : 'medium',
    assumptions: String(obj.assumptions || '').trim(),
    needs_more_info: String(obj.needs_more_info || '').trim(),
    health_rating: RATINGS.includes(String(obj.health_rating || '').toLowerCase()) ? String(obj.health_rating).toLowerCase() : '',
    health_note: shortText(obj.health_note, 240),
  };
}

/** Trim the AI's text and keep it short, ending on a full sentence when it has to be cut. */
function shortText(v, max) {
  let t = String(v || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  t = t.slice(0, max);
  const end = Math.max(t.lastIndexOf('. '), t.lastIndexOf('! '));
  return end > 40 ? t.slice(0, end + 1) : t.replace(/\s+\S*$/, '') + '…';
}

/**
 * Send one request that should come back as JSON in a fixed shape.
 * Asks the API to enforce the shape (dropped if it won't accept that), and retries once if the answer can't be read.
 */
async function askJSON({ system, content, schema, clean, maxTokens, signal }) {
  const key = getKey();
  if (!key) throw new AIError('key', 'Add your API key in Settings › AI first.');
  let strict = true;
  let tries = 0;
  while (tries < 2) {
    tries++;
    const body = { model: model(), max_tokens: maxTokens, system, messages: [{ role: 'user', content }] };
    if (strict) body.output_config = { effort: 'low', format: { type: 'json_schema', schema } };
    let data;
    try {
      data = await post(body, key, signal);
    } catch (e) {
      // If the API rejects the strict-format options, try once more with the plain prompt
      if (e.kind === 'request' && e.status === 400 && strict) { strict = false; tries--; continue; }
      throw e;
    }
    const parsed = parseReply(data, clean);
    if (parsed) return parsed;
  }
  throw new AIError('format', 'The AI’s answer couldn’t be read.');
}

/**
 * Ask Claude to estimate a meal from a photo (+ optional description), with a short health note.
 * Retries once if the answer isn't valid JSON. Throws AIError when it can't get an answer.
 */
export async function estimateMeal({ base64, desc, signal }) {
  const content = [
    { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: base64 } },
    { type: 'text', text: desc ? `My description: ${desc}` : 'No description. Work from the photo.' },
  ];
  return askJSON({ system: SYSTEM, content, schema: SCHEMA, clean: normalize, maxTokens: 4000, signal });
}

/* ---------- Daily food check ---------- */

const CHECK_SYSTEM = `You look over what someone has eaten today, from their own food log, and say how healthy it looks.

Rules:
- Judge the overall pattern: protein, fiber, fruit and vegetables, whole vs. heavily processed foods, added sugar, fried food, sugary drinks and alcohol. Calories matter only against their goal.
- "rating" is "healthy", "mixed" or "unhealthy".
- "summary" is 1–2 short, friendly sentences (under 40 words). If the day isn't over, talk about it as "so far". Mention a real food from the log.
- "tip" is one specific, doable suggestion for their next meal or tomorrow (under 20 words), or an empty string if nothing's needed.
- Be encouraging and honest. Never shame, never mention weight or body image, and don't give medical advice.

Reply with JSON only, in exactly this shape:
{"rating":"healthy|mixed|unhealthy","summary":"","tip":""}`;

const CHECK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    rating: { type: 'string', enum: ['healthy', 'mixed', 'unhealthy'] },
    summary: { type: 'string' },
    tip: { type: 'string' },
  },
  required: ['rating', 'summary', 'tip'],
};

function cleanCheck(obj) {
  const rating = String(obj && obj.rating || '').toLowerCase();
  const summary = shortText(obj && obj.summary, 260);
  if (!RATINGS.includes(rating) || !summary) return null;
  return { rating, summary, tip: shortText(obj.tip, 140) };
}

/**
 * How healthy today's food looks. `foods` = [{ name, serving, qty, cal, p, c, f, time }].
 * `dayDone` is false while the day is still going.
 */
export async function checkDay({ foods, goals, dayDone, signal }) {
  const lines = foods.map((e) => {
    const q = Number(e.qty) || 1;
    const when = e.time ? new Date(e.time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
    return `- ${when ? when + ': ' : ''}${e.name} (${q !== 1 ? q + ' × ' : ''}${e.serving || '1 serving'}) — ${Math.round(e.cal * q)} kcal, ${Math.round(e.p * q)} g protein, ${Math.round((e.c || 0) * q)} g carbs, ${Math.round((e.f || 0) * q)} g fat`;
  }).join('\n');
  const text = `Goal: ${goals.goalType === 'cut' ? 'lose fat' : goals.goalType === 'bulk' ? 'build muscle' : 'maintain'} — ${goals.calorieGoal} kcal and ${goals.proteinGoal} g protein a day.
Totals so far: ${Math.round(goals.cal)} kcal, ${Math.round(goals.p)} g protein.
${dayDone ? 'This day is over.' : `The day isn't over yet (it's ${new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}).`}

Food log:
${lines}`;
  return askJSON({ system: CHECK_SYSTEM, content: [{ type: 'text', text }], schema: CHECK_SCHEMA, clean: cleanCheck, maxTokens: 1500, signal });
}
