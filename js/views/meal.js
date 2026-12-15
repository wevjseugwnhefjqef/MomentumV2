// views/meal.js — AI Meal Scan: photo → short description → estimate → adjust → log.

import { state, ui, commit, refresh } from '../store.js';
import { esc, num, uid, parseNum } from '../util.js';
import * as L from '../logic.js';
import { on, openSheet, closeSheet, refreshSheet, sheetHead, toast, sheetRoot } from '../ui.js';
import { I } from '../icons.js';
import { prepareImage, estimateMeal, getKey } from '../ai.js';
import { openAddFood } from './food.js';

const EATEN = [[1, 'All'], [0.5, 'Half'], [0.2, 'A few bites']];
const HEALTH_WORD = { healthy: 'Healthy choice', mixed: 'Mixed', unhealthy: 'On the less healthy side' };
const CONF = { high: ['High', 'green'], medium: ['Medium', 'amber'], low: ['Low', 'red'] };

/** Everything about the meal being scanned. Cleared when the sheet closes. */
let meal = null;

const newMeal = (date) => ({
  date, step: 'details', img: null, desc: '', eaten: 1, slider: 1,
  items: [], confidence: '', assumptions: '', needsMore: '', name: '', save: true, editing: null, ctrl: null,
});

const r1 = (x) => Math.round(x * 10) / 10;
const factor = () => meal.slider * meal.eaten;

function totals() {
  const f = factor();
  const t = { cal: 0, p: 0, c: 0, f: 0 };
  for (const it of meal.items) {
    t.cal += (Number(it.calories) || 0) * f;
    t.p += (Number(it.protein_g) || 0) * f;
    t.c += (Number(it.carbs_g) || 0) * f;
    t.f += (Number(it.fat_g) || 0) * f;
  }
  return t;
}

function defaultName() {
  const d = meal.desc.trim();
  if (d) {
    let s = d.split(/[,.;\n]/)[0].trim();
    if (s.length > 40) s = s.slice(0, 40).trim() + '…';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  const names = meal.items.map((i) => i.name).filter(Boolean);
  return names.length ? names.slice(0, 3).join(', ') + (names.length > 3 ? '…' : '') : 'Meal';
}

/* ---------- Sheet ---------- */

function eatenChips() {
  return `<div class="chips" role="group" aria-label="How much did you eat?">${EATEN.map(([v, l]) => {
    const onV = meal.eaten === v;
    return `<button class="chip ${onV ? 'on' : ''}" data-act="meal-eaten" data-v="${v}" aria-pressed="${onV}">${l}</button>`;
  }).join('')}</div>`;
}

function retakeButton(label = 'Retake') {
  return `<label class="pill ghost photo-btn">${I.camera}${label}<input type="file" accept="image/*" data-ch="meal-photo" data-date="${meal.date}" data-keep="1" class="vh-input"></label>`;
}

function mealSheet() {
  if (!meal) return '';
  if (meal.step === 'loading') {
    return `${sheetHead('Scan meal')}
    <div class="stack">
      <div class="meal-photo loading"><img src="${meal.img.dataUrl}" alt="Your meal photo">
        <div class="meal-overlay" role="status"><span class="spinner" aria-hidden="true"></span><span class="h3">Estimating…</span><span class="small soft">Usually takes a few seconds</span></div></div>
      <button class="btn secondary" data-act="meal-cancel">Cancel</button>
    </div>`;
  }
  if (meal.step === 'result') return resultView();

  const hasKey = !!getKey();
  return `${sheetHead('Scan meal')}
  <div class="stack">
    <div class="meal-photo"><img src="${meal.img.dataUrl}" alt="Your meal photo">${retakeButton()}</div>
    <div class="field"><label class="label" for="meal-desc">What is it? <span class="muted">(optional)</span></label>
      <textarea id="meal-desc" class="input" rows="2" data-in="meal-desc" placeholder="e.g. Chipotle bowl, white rice, black beans, double chicken, no sour cream">${esc(meal.desc)}</textarea></div>
    <div class="field"><span class="label">How much did you eat?</span>${eatenChips()}</div>
    ${hasKey
      ? `<button class="btn" data-act="meal-estimate">${I.sparkle}Estimate</button>`
      : `<div class="note">AI estimates need your Claude API key. Add it once in Settings › AI.</div>
         <button class="btn" data-act="meal-go-settings">Add my API key</button>`}
    <button class="link center" data-act="meal-manual">Enter it myself instead</button>
  </div>`;
}

function itemRow(it, i) {
  const f = factor();
  if (meal.editing === i) {
    const fld = (k, label, mode = 'decimal') => `<label class="mini-field"><span>${label}</span>
      <input class="input slim" inputmode="${mode}" data-in="mi" data-i="${i}" data-k="${k}" value="${esc(it[k] || '')}" placeholder="0"></label>`;
    return `<div class="meal-item editing" data-mrow="${i}">
      <input class="input slim" data-in="mi" data-i="${i}" data-k="name" value="${esc(it.name)}" placeholder="Food" aria-label="Food name" autocomplete="off">
      <div class="grid2">
        <input class="input slim" data-in="mi" data-i="${i}" data-k="portion" value="${esc(it.portion)}" placeholder="Portion, e.g. 1 cup" aria-label="Portion" autocomplete="off">
        <input class="input slim" inputmode="decimal" data-in="mi" data-i="${i}" data-k="grams" value="${esc(it.grams || '')}" placeholder="Grams" aria-label="Grams">
      </div>
      <div class="grid4">${fld('calories', 'kcal', 'numeric')}${fld('protein_g', 'Protein')}${fld('carbs_g', 'Carbs')}${fld('fat_g', 'Fat')}</div>
      <span class="small">These numbers are for the full amount in the photo. The slider and "how much you ate" are applied after.</span>
      <div class="row between"><button class="link danger-text" data-act="meal-item-del" data-i="${i}">Remove item</button>
        <button class="pill solid tall" data-act="meal-item-done">Done</button></div>
    </div>`;
  }
  return `<div class="meal-item" data-mrow="${i}">
    <button class="col grow left min0 as-btn" data-act="meal-item-edit" data-i="${i}" aria-label="Edit ${esc(it.name)}">
      <span class="t-title clamp2">${esc(it.name || 'Unnamed item')}</span>
      <span class="t-meta">${esc(it.portion || 'Tap to set portion')}${it.grams ? ` · ${num(it.grams * f)} g` : ''}</span></button>
    <span class="col right"><span class="num-sm" data-mr="cal">${num(it.calories * f)} kcal</span>
      <span class="t-meta" data-mr="mac">P ${num(it.protein_g * f)} · C ${num(it.carbs_g * f)} · F ${num(it.fat_g * f)}</span></span>
    <button class="icon-btn sm ghost" data-act="meal-item-del" data-i="${i}" aria-label="Remove ${esc(it.name)}">${I.x}</button>
  </div>`;
}

function resultView() {
  const t = totals();
  const [confLabel, confColor] = CONF[meal.confidence] || CONF.medium;
  return `${sheetHead('Meal estimate')}
  <div class="stack">
    <div class="row gap12">
      <img class="meal-thumb" src="${meal.img.thumb}" alt="">
      <div class="field grow min0"><label class="label" for="meal-name">Name</label>
        <input id="meal-name" class="input slim" data-in="meal-name" value="${esc(meal.name)}" autocomplete="off"></div>
    </div>
    <section class="card flat stack sm" aria-label="Totals">
      <div class="row between baseline"><span class="big-num"><span data-mt="cal">${num(t.cal)}</span><small> kcal</small></span>
        <span class="tag ${confColor}">${confLabel} confidence</span></div>
      <div class="macro-row">
        <span><b data-mt="p">${num(t.p)}</b> g protein</span><span><b data-mt="c">${num(t.c)}</b> g carbs</span><span><b data-mt="f">${num(t.f)}</b> g fat</span>
      </div>
      ${meal.assumptions ? `<p class="small">${esc(meal.assumptions)}</p>` : ''}
    </section>
    ${meal.healthNote ? `<div class="ai-note" aria-label="Health check">
      <span class="row gap8">${meal.health ? `<i class="health-dot health-${meal.health}"></i><span class="t-title health-word ${meal.health}">${esc(HEALTH_WORD[meal.health])}</span>` : `<span class="t-title">Health check</span>`}</span>
      <span class="body-text">${esc(meal.healthNote)}</span></div>` : ''}
    ${meal.needsMore ? `<div class="note warn"><span>${esc(meal.needsMore)}</span>
      <button class="pill ghost" data-act="meal-more-info">Add details and try again</button></div>` : ''}
    <div class="field"><span class="label">How much did you eat?</span>${eatenChips()}</div>
    <div class="field">
      <div class="row between"><label class="label" for="meal-slider">Portion size</label><span class="num-sm" data-mt="slider">${meal.slider.toFixed(2)}×</span></div>
      <input id="meal-slider" class="range" type="range" min="0.5" max="2" step="0.05" value="${meal.slider}" data-in="meal-slider" aria-valuetext="${meal.slider.toFixed(2)} times">
      <div class="row between small"><span>0.5× smaller</span><span>2× bigger</span></div>
    </div>
    <div class="field"><span class="label">What it found</span>
      <div class="list card flat meal-items">${meal.items.length ? meal.items.map(itemRow).join('') : '<p class="empty">No items. Add one below.</p>'}</div>
      <button class="btn secondary sm" data-act="meal-item-add">${I.plus}Add item</button>
    </div>
    <button class="row between toggle-row" data-act="meal-save-toggle" role="switch" aria-checked="${meal.save}">
      <span class="col left"><span class="t-title">Save to My foods</span><span class="t-meta">Log this meal again with one tap</span></span>
      <span class="switch ${meal.save ? 'on' : ''}"><i></i></span></button>
    <button class="btn" data-act="meal-log">Log it</button>
    <button class="link center" data-act="meal-manual">Enter it myself instead</button>
  </div>`;
}

/** Update the numbers in place while you drag the slider or type, without redrawing the sheet. */
function updateLive() {
  const root = sheetRoot();
  if (!root || !meal) return;
  const t = totals();
  const set = (sel, v) => { const el = root.querySelector(sel); if (el) el.textContent = v; };
  set('[data-mt="cal"]', num(t.cal));
  set('[data-mt="p"]', num(t.p));
  set('[data-mt="c"]', num(t.c));
  set('[data-mt="f"]', num(t.f));
  set('[data-mt="slider"]', `${meal.slider.toFixed(2)}×`);
  const f = factor();
  meal.items.forEach((it, i) => {
    const row = root.querySelector(`[data-mrow="${i}"]:not(.editing)`);
    if (!row) return;
    const cal = row.querySelector('[data-mr="cal"]');
    const mac = row.querySelector('[data-mr="mac"]');
    if (cal) cal.textContent = `${num(it.calories * f)} kcal`;
    if (mac) mac.textContent = `P ${num(it.protein_g * f)} · C ${num(it.carbs_g * f)} · F ${num(it.fat_g * f)}`;
  });
}

/* ---------- Running the estimate ---------- */

async function run() {
  meal.step = 'loading';
  meal.ctrl = new AbortController();
  const mine = meal;
  refreshSheet();
  try {
    const r = await estimateMeal({ base64: mine.img.base64, desc: mine.desc.trim(), signal: mine.ctrl.signal });
    if (meal !== mine || mine.step !== 'loading') return; // closed or cancelled meanwhile
    if (!r.items.length) {
      fallback(r.needs_more_info || 'The AI couldn’t tell what’s in the photo.');
      return;
    }
    Object.assign(mine, {
      items: r.items, confidence: r.confidence, assumptions: r.assumptions, needsMore: r.needs_more_info,
      health: r.health_rating, healthNote: r.health_note,
      slider: 1, editing: null, step: 'result',
    });
    if (!mine.name) mine.name = defaultName();
    refreshSheet();
  } catch (e) {
    if (meal !== mine) return;
    if (e.kind === 'cancelled') { mine.step = 'details'; refreshSheet(); return; }
    fallback(e.message || 'Something went wrong.');
  }
}

/** Open the normal manual form with whatever we know so far. */
function fallback(reason) {
  const t = meal.items.length ? totals() : null;
  const form = {
    name: meal.name || defaultName(),
    serving: '1 meal',
    cal: t ? String(Math.round(t.cal)) : '',
    p: t ? String(r1(t.p)) : '',
    c: t ? String(Math.round(t.c)) : '',
    f: t ? String(r1(t.f)) : '',
    qty: 1, save: true, barcode: null, editFoodId: null,
  };
  const date = meal.date;
  openAddFood(date, { tab: 'new', form, note: reason ? `${reason} You can enter it here instead.` : '' });
}

/* ---------- Actions ---------- */

on({
  // Fired by the "Scan meal" button's file picker (camera or photo library)
  'meal-photo': async (el) => {
    const file = el.files && el.files[0];
    el.value = '';
    if (!file) return;
    const keep = el.dataset.keep && meal;
    if (!keep) meal = newMeal(el.dataset.date || ui.foodDate || L.today());
    try {
      meal.img = await prepareImage(file);
    } catch (e) {
      toast('Couldn’t read that photo. Try another one.');
      return;
    }
    meal.step = 'details';
    if (keep) refreshSheet();
    else openSheet(mealSheet, { label: 'Scan meal', onClose: () => { if (meal && meal.ctrl) meal.ctrl.abort(); meal = null; } });
  },
  'meal-desc': (el) => { meal.desc = el.value; },
  'meal-eaten': (el) => {
    meal.eaten = Number(el.dataset.v);
    refreshSheet();
  },
  'meal-estimate': () => run(),
  'meal-cancel': () => { if (meal && meal.ctrl) meal.ctrl.abort(); },
  'meal-more-info': () => { meal.step = 'details'; refreshSheet(); const t = document.getElementById('meal-desc'); if (t) t.focus(); },
  'meal-go-settings': () => { closeSheet(); ui.tab = 'today'; ui.sub = 'settings'; refresh(); },
  'meal-manual': () => fallback(''),

  'meal-slider': (el) => { meal.slider = Number(el.value) || 1; updateLive(); },
  'meal-name': (el) => { meal.name = el.value; },
  'meal-item-edit': (el) => { meal.editing = Number(el.dataset.i); refreshSheet(); },
  'meal-item-done': () => { meal.editing = null; refreshSheet(); },
  mi: (el) => {
    const it = meal.items[Number(el.dataset.i)];
    if (!it) return;
    const k = el.dataset.k;
    it[k] = k === 'name' || k === 'portion' ? el.value : (parseNum(el.value) || 0);
    updateLive();
  },
  'meal-item-del': (el) => {
    const i = Number(el.dataset.i);
    meal.items.splice(i, 1);
    meal.editing = null;
    refreshSheet();
  },
  'meal-item-add': () => {
    meal.items.push({ name: '', portion: '', grams: 0, calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
    meal.editing = meal.items.length - 1;
    refreshSheet();
  },
  'meal-save-toggle': () => { meal.save = !meal.save; refreshSheet(); },

  'meal-log': () => {
    const f = factor();
    const items = meal.items
      .filter((it) => (it.name || '').trim() || it.calories)
      .map((it) => ({
        name: (it.name || '').trim() || 'Item',
        portion: it.portion || '',
        grams: Math.round((Number(it.grams) || 0) * f),
        cal: Math.round((Number(it.calories) || 0) * f),
        p: r1((Number(it.protein_g) || 0) * f),
        c: r1((Number(it.carbs_g) || 0) * f),
        f: r1((Number(it.fat_g) || 0) * f),
      }));
    if (!items.length) { toast('Add at least one item first'); return; }
    const sum = (k) => items.reduce((a, it) => a + it[k], 0);
    const cal = Math.round(sum('cal')), p = r1(sum('p')), c = r1(sum('c')), fat = r1(sum('f'));
    const name = (meal.name || '').trim() || defaultName();
    const eatenLabel = (EATEN.find(([v]) => v === meal.eaten) || [1, 'All'])[1];
    const serving = meal.eaten === 1 ? '1 meal' : `${eatenLabel.toLowerCase()} of the meal`;
    let foodId = null;
    if (meal.save) {
      const existing = state.foods.find((x) => x.name.toLowerCase() === name.toLowerCase() && x.items);
      const food = existing || { id: uid() };
      Object.assign(food, { name, serving: '1 meal', cal, p, c, f: fat, items, uses: (food.uses || 0) + 1, lastUsed: Date.now() });
      if (!existing) state.foods.push(food);
      foodId = food.id;
    }
    state.foodLog.push({
      id: uid(), date: meal.date, time: Date.now(), name, serving, cal, p, c, f: fat, qty: 1, foodId,
      items, thumb: meal.img.thumb, source: 'ai', confidence: meal.confidence,
      health: meal.health || undefined, healthNote: meal.healthNote || undefined,
    });
    closeSheet();
    commit();
    toast(`Logged ${name} · ${num(cal)} kcal`);
  },
});
