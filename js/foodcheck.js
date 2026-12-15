// foodcheck.js — the AI's quick daily check on how healthy your food looks.
// Runs a few seconds after today's food log changes (if you've added an API key), and on demand.

import { state, save, refresh } from './store.js';
import * as L from './logic.js';
import { addDays } from './util.js';
import { getKey, checkDay } from './ai.js';
import { sheetIsOpen } from './ui.js';

const running = {};   // date → true while asking
const failed = {};    // date → { sig, message } after a failed try (so it doesn't retry on every redraw)
let timer = null;

export const checkStatus = (k) => ({ running: !!running[k], error: failed[k] && failed[k].sig === L.foodSignature(k) ? failed[k].message : '' });

/** The saved check for a day, and whether it still matches what's logged. */
export function savedCheck(k) {
  const c = state.foodChecks && state.foodChecks[k];
  return c ? { ...c, fresh: c.sig === L.foodSignature(k) } : null;
}

const canAuto = (k) => !!getKey() && state.settings.aiFoodCheck !== false && k === L.today();

/** Called while drawing the Food tab: if today's check is out of date, ask again shortly (once per change). */
export function autoCheck(k) {
  if (!canAuto(k) || running[k]) return;
  const sig = L.foodSignature(k);
  if (!sig) return;
  const c = state.foodChecks && state.foodChecks[k];
  if (c && c.sig === sig) return;
  if (failed[k] && failed[k].sig === sig) return;
  clearTimeout(timer);
  timer = setTimeout(() => runCheck(k), 2500);
}

export async function runCheck(k) {
  if (running[k] || !getKey()) return;
  const sig = L.foodSignature(k);
  const foods = L.foodOn(k);
  if (!foods.length) return;
  running[k] = true;
  delete failed[k];
  redraw();
  try {
    const s = state.settings;
    const tot = L.foodTotals(k);
    const r = await checkDay({
      foods,
      goals: { goalType: s.goalType, calorieGoal: s.calorieGoal, proteinGoal: s.proteinGoal, cal: tot.cal, p: tot.p },
      dayDone: k < L.today(),
    });
    state.foodChecks = state.foodChecks || {};
    state.foodChecks[k] = { sig, rating: r.rating, summary: r.summary, tip: r.tip, at: Date.now(), dayDone: k < L.today() };
    // Keep two weeks of checks
    const cutoff = addDays(L.today(), -14);
    for (const d of Object.keys(state.foodChecks)) if (d < cutoff) delete state.foodChecks[d];
    save();
  } catch (e) {
    failed[k] = { sig, message: e.message || 'The food check didn’t work.' };
  } finally {
    running[k] = false;
    redraw();
  }
}

function redraw() {
  const a = document.activeElement;
  const typing = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT');
  if (!sheetIsOpen() && !typing) refresh();
}
