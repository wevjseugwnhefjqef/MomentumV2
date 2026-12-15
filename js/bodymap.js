// bodymap.js — a simple front and back body drawing. Each muscle area is colored by recovery
// (green ready, amber almost, red resting) and opens that muscle when tapped.

// [muscle, svg shape] — shapes are drawn in a 120 × 252 box
const FRONT = [
  ['Shoulders', '<ellipse cx="31" cy="55" rx="10" ry="11"/>'],
  ['Shoulders', '<ellipse cx="89" cy="55" rx="10" ry="11"/>'],
  ['Chest', '<path d="M59 46V74c-7 2.5-15 0.5-18-6c-2-8-1-16 3-20c5-3 10-3 15-2z"/>'],
  ['Chest', '<path d="M61 46V74c7 2.5 15 0.5 18-6c2-8 1-16-3-20c-5-3-10-3-15-2z"/>'],
  ['Biceps', '<ellipse cx="26" cy="83" rx="7" ry="14"/>'],
  ['Biceps', '<ellipse cx="94" cy="83" rx="7" ry="14"/>'],
  ['Core', '<rect x="46" y="78" width="28" height="46" rx="8"/>'],
  ['Core', '<path d="M42 77l2.5 1.5v42l-2.5-5c-2-11-2-27 0-38.5z"/>'],
  ['Core', '<path d="M78 77l-2.5 1.5v42l2.5-5c2-11 2-27 0-38.5z"/>'],
  ['Legs', '<ellipse cx="50" cy="168" rx="11" ry="27"/>'],
  ['Legs', '<ellipse cx="70" cy="168" rx="11" ry="27"/>'],
  ['Legs', '<ellipse cx="50" cy="222" rx="7.5" ry="19"/>'],
  ['Legs', '<ellipse cx="70" cy="222" rx="7.5" ry="19"/>'],
];
const BACK = [
  ['Back', '<path d="M51 37h18l17 11l-26 10l-26-10z"/>'],
  ['Shoulders', '<ellipse cx="31" cy="55" rx="10" ry="11"/>'],
  ['Shoulders', '<ellipse cx="89" cy="55" rx="10" ry="11"/>'],
  ['Back', '<path d="M42 55l16 6v35c-6 2-12-4-15-12c-3-10-3-21-1-29z"/>'],
  ['Back', '<path d="M78 55l-16 6v35c6 2 12-4 15-12c3-10 3-21 1-29z"/>'],
  ['Back', '<rect x="47" y="99" width="26" height="24" rx="7"/>'],
  ['Triceps', '<ellipse cx="26" cy="83" rx="7" ry="14"/>'],
  ['Triceps', '<ellipse cx="94" cy="83" rx="7" ry="14"/>'],
  ['Legs', '<ellipse cx="51" cy="137" rx="10" ry="11"/>'],
  ['Legs', '<ellipse cx="69" cy="137" rx="10" ry="11"/>'],
  ['Legs', '<ellipse cx="50" cy="172" rx="10" ry="21"/>'],
  ['Legs', '<ellipse cx="70" cy="172" rx="10" ry="21"/>'],
  ['Legs', '<ellipse cx="50" cy="221" rx="8.5" ry="18"/>'],
  ['Legs', '<ellipse cx="70" cy="221" rx="8.5" ry="18"/>'],
];
// Parts that aren't a muscle group in the app (head, forearms, hands, hips, knees, feet)
const BASE_FRONT = `<ellipse cx="60" cy="20" rx="12" ry="14"/><rect x="54" y="31" width="12" height="11" rx="3"/>
  <ellipse cx="21" cy="113" rx="6" ry="16"/><ellipse cx="99" cy="113" rx="6" ry="16"/><circle cx="19" cy="134" r="5"/><circle cx="101" cy="134" r="5"/>
  <path d="M45 126h30l-3 16c-6 4-18 4-24 0z"/><circle cx="50" cy="198" r="5.5"/><circle cx="70" cy="198" r="5.5"/>
  <ellipse cx="50" cy="245" rx="7" ry="3.5"/><ellipse cx="70" cy="245" rx="7" ry="3.5"/>`;
const BASE_BACK = `<ellipse cx="60" cy="20" rx="12" ry="14"/><rect x="54" y="31" width="12" height="8" rx="3"/>
  <ellipse cx="21" cy="113" rx="6" ry="16"/><ellipse cx="99" cy="113" rx="6" ry="16"/><circle cx="19" cy="134" r="5"/><circle cx="101" cy="134" r="5"/>
  <circle cx="50" cy="196" r="5"/><circle cx="70" cy="196" r="5"/>
  <ellipse cx="50" cy="245" rx="7" ry="3.5"/><ellipse cx="70" cy="245" rx="7" ry="3.5"/>`;

function figure(parts, base, rec, label) {
  const shapes = parts.map(([m, shape]) => shape.replace(/^<(\w+)/, `<$1 class="bm-part ${rec[m].status}" data-act="muscle" data-m="${m}"`)).join('');
  return `<div class="body-fig"><svg viewBox="0 0 120 252" aria-hidden="true"><g class="bm-base">${base}</g>${shapes}</svg><span class="label">${label}</span></div>`;
}

/** Front and back figures. Tapping a colored area opens that muscle (the list below the map does the same for screen readers). */
export function bodyMap(rec) {
  return `<div class="body-map">${figure(FRONT, BASE_FRONT, rec, 'Front')}${figure(BACK, BASE_BACK, rec, 'Back')}</div>`;
}
