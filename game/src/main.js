// main.js — the bridge between the captain and the rules: it owns the page
// (HUD, chart canvas, survey panel, captain's log, overlays), forwards every
// order to game.js, and draws whatever the rules answer. It also stages the
// maker's screenshots: ?shot=start|play|planet|end&seed=N sets up a real
// scene of the game (played or arranged through the same rules) for the
// camera, as shots.json describes.

import { CONFIG } from './config.js';
import { hashSeed } from './random.js';
import { distance, systemById } from './world.js';
import {
  createGame, currentSystem, isDetected, canJump, doJump, scanSystem,
  surveyPlanet, scoopFuel, atPort, buyFuel, repairHull, buyUpgrade,
  emergencyBurn, chooseEventOption, chartedCount, score, scoreBreakdown,
} from './game.js';
import { drawMap, drawPlanet, worldToScreen, screenToWorld } from './render.js';
import { sfx, setMuted, isMuted } from './audio.js';

const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
let seed = seedParam ? (Number.isFinite(+seedParam) ? +seedParam : hashSeed(seedParam)) : (Date.now() % 900000) + 17;

let state = createGame(seed);
let selectedId = null;
let focusPlanetId = null;
let helpOpen = false;

const $ = (id) => document.getElementById(id);
const canvas = $('map');
const ctx = canvas.getContext('2d');
const view = { w: 900, h: 560, camX: CONFIG.sector.width / 2, camY: CONFIG.sector.height / 2, scale: 0.3 };
let fitScale = 0.3;

function fitView() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  view.w = rect.width;
  view.h = rect.height;
  fitScale = Math.min(view.w / (CONFIG.sector.width + 220), view.h / (CONFIG.sector.height + 220));
  if (!view.touched) {
    view.scale = fitScale;
    view.camX = CONFIG.sector.width / 2;
    view.camY = CONFIG.sector.height / 2;
  }
}

function loop(time) {
  drawMap(ctx, state, view, { selectedId, time });
  requestAnimationFrame(loop);
}

// --- HUD -------------------------------------------------------------------

function bar(label, value, max, cls) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const low = pct <= 25 ? ' low' : '';
  return `<div class="res"><div class="res-label">${label}</div>
    <div class="res-value">${Math.round(value)} <span class="cost">/ ${max}</span></div>
    <div class="bar${low}"><div class="${cls}" style="width:${pct}%"></div></div></div>`;
}

function renderHud() {
  const s = state.ship;
  $('resources').innerHTML =
    bar('Fuel', s.fuel, s.fuelMax, 'fill-fuel') +
    bar('Hull', s.hull, s.hullMax, 'fill-hull') +
    `<div class="res"><div class="res-label">Data</div><div class="res-value">◆ ${s.data}</div></div>` +
    `<div class="res"><div class="res-label">Samples</div><div class="res-value">▣ ${s.samples}</div></div>` +
    `<div class="res"><div class="res-label">Echo Vaults</div><div class="res-value">● ${s.vaults.length} / ${CONFIG.sector.vaultCount}</div></div>` +
    `<div class="res"><div class="res-label">Cycle</div><div class="res-value">${state.cycle}</div></div>` +
    `<div class="res"><div class="res-label">Charted</div><div class="res-value">${chartedCount(state)} / ${state.sector.systems.length}</div></div>`;
}

// --- Captain's log -----------------------------------------------------------

function renderLog() {
  const el = $('log');
  el.innerHTML = state.log.map((e) =>
    `<div class="entry"><span class="cycle">C${e.cycle}</span><span class="kind-${e.kind}">${e.text}</span></div>`).join('');
  el.scrollTop = el.scrollHeight;
}

// --- Survey panel --------------------------------------------------------------

function anomalyLine(planet) {
  if (!planet.anomaly) return '';
  if (planet.anomaly === 'vault') return '<div class="p-line anomaly">⚠ Echo Vault signature — a vault sleeps here.</div>';
  if (state.ship.upgrades.includes('scanner')) {
    const names = { signal: 'a repeating signal', ruin: 'orbital ruins', cache: 'a buried cache' };
    return `<div class="p-line anomaly">Anomaly: ${names[planet.anomaly] ?? 'unidentified'}.</div>`;
  }
  return '<div class="p-line anomaly">Anomaly: unidentified signature.</div>';
}

function planetCard(system, planet) {
  const div = document.createElement('div');
  div.className = 'planet' + (focusPlanetId === planet.id ? ' focused' : '');
  const portrait = document.createElement('canvas');
  div.appendChild(portrait);
  const info = document.createElement('div');
  info.className = 'p-info';
  let lines = `<div class="p-name">${planet.name}</div>`;
  if (!system.scanned) {
    lines += `<div class="p-type">unresolved world</div><div class="p-line">Scan the system to resolve this world.</div>`;
  } else if (planet.type === 'gasgiant') {
    lines += `<div class="p-type">gas giant</div>` +
      (planet.scooped
        ? '<div class="p-line">Scoop lanes skimmed for this visit.</div>'
        : `<div class="p-line">Scoop yield: ${CONFIG.actions.scoopFuel[0]}–${CONFIG.actions.scoopFuel[1]} fuel · the weather bites ${Math.round(CONFIG.actions.scoopRisk * 100)}% of runs.</div>`);
    if (!planet.scooped && state.phase === 'play') lines += `<button data-act="scoop" data-id="${planet.id}">Scoop fuel (1 cycle)</button>`;
  } else {
    lines += `<div class="p-type">${planet.type}</div>`;
    if (focusPlanetId === planet.id) lines += `<div class="planet-detail">${planet.flavour}</div>`;
    if (planet.surveyed) {
      lines += '<div class="p-line">Surveyed ✓ — its data and samples are aboard.</div>';
    } else {
      lines += `<div class="p-line">Survey yield: ◆ ${planet.yieldData} data${planet.yieldSamples ? ` · ▣ ${planet.yieldSamples} samples` : ''} · landing ${state.ship.upgrades.includes('rig') ? 0 : CONFIG.actions.surveyFuel} fuel</div>`;
      lines += `<div class="p-line">Surface hazard<div class="hazard"><div style="width:${Math.round(planet.hazard * 100)}%"></div></div></div>`;
      lines += anomalyLine(planet);
      if (state.phase === 'play') lines += `<button data-act="survey" data-id="${planet.id}">Survey ${planet.name}</button>`;
    }
  }
  info.innerHTML = lines;
  div.appendChild(info);
  requestAnimationFrame(() => drawPlanet(portrait, planet, focusPlanetId === planet.id ? 92 : 62));
  div.addEventListener('click', (ev) => {
    if (ev.target.tagName === 'BUTTON') return;
    focusPlanetId = focusPlanetId === planet.id ? null : planet.id;
    renderPanel();
  });
  return div;
}

function portSection(system) {
  const s = state.ship;
  const wrap = document.createElement('div');
  let html = `<h3>⚓ ${system.isHome ? 'Home Beacon yards' : 'Starport services'}</h3><div class="port-grid">`;
  const fuelCost = Math.ceil(10 * CONFIG.ports.fuelPerData);
  const repairCost = Math.ceil(10 * CONFIG.ports.repairPerData);
  html += `<span>Fuel, 10 units (${fuelCost} data)</span><button data-act="buy-fuel" ${s.fuel >= s.fuelMax || s.data < fuelCost ? 'disabled' : ''}>Buy</button>`;
  html += `<span>Hull patch, 10 pts (${repairCost} data)</span><button data-act="repair" ${s.hull >= s.hullMax || s.data < repairCost ? 'disabled' : ''}>Patch</button>`;
  html += `</div><h3>Refits</h3>`;
  for (const up of CONFIG.upgrades) {
    const owned = s.upgrades.includes(up.id);
    html += `<div class="upgrade"><div class="u-row"><span class="u-name">${up.name}</span>` +
      (owned ? '<span class="owned">FITTED ✓</span>' : `<button data-act="upgrade" data-id="${up.id}" ${s.data < up.cost ? 'disabled' : ''}>Fit · ◆ ${up.cost}</button>`) +
      `</div><div class="u-blurb">${up.blurb}</div></div>`;
  }
  wrap.innerHTML = html;
  return wrap;
}

function renderPanel() {
  const panel = $('panel');
  panel.innerHTML = '';
  const here = currentSystem(state);
  const selected = selectedId ? systemById(state.sector, selectedId) : null;

  if (!selected) {
    const hinted = [...state.hinted].map((id) => systemById(state.sector, id)).filter((s) => s && !s.visited);
    panel.innerHTML = `<h2>The Chart Table</h2>
      <div class="sub">Aboard the Second Lantern at <strong>${here.name}</strong>. Click any system on the chart to plot a course.</div>
      <h3>Mission</h3>
      <div class="p-line">Echo Vaults recovered: <strong>${state.ship.vaults.length} of ${CONFIG.sector.vaultCount}</strong>. They hide on worlds in systems of depth ≳ 0.5. Recover them all and return to Home Beacon.</div>
      ${hinted.length ? `<h3>Vault bearings</h3>${hinted.map((s) => `<div class="p-line">✦ ${s.name} — pinned by an encounter's bearing, ${Math.round(distance(here, s))} units out.</div>`).join('')}` : ''}
      <h3>Standing orders</h3>
      <div class="p-line">Jump inside the green ring. Scan every new star. Survey the promising worlds. Keep one eye on the fuel gauge and one on the deep.</div>`;
    return;
  }

  const head = document.createElement('div');
  const d = distance(here, selected);
  const badges = [
    selected.isHome ? '<span class="badge port">HOME</span>' : '',
    selected.hasPort && !selected.isHome ? '<span class="badge port">⚓ STARPORT</span>' : '',
    selected.inNebula ? '<span class="badge">IN THE HUSH</span>' : '',
    state.hinted.has(selected.id) && !selected.visited ? '<span class="badge vault">✦ VAULT BEARING</span>' : '',
    selected.id === here.id ? '<span class="badge here">YOU ARE HERE</span>' : '',
  ].join('');
  head.innerHTML = `<h2>${selected.name}</h2>
    <div class="sub">${selected.star.label} · depth ${selected.depth.toFixed(2)} · ${Math.round(d)} units away</div>
    <div style="margin-top:5px">${badges}</div>`;
  panel.appendChild(head);

  if (selected.id !== here.id) {
    const check = canJump(state, selected.id);
    const row = document.createElement('div');
    row.className = 'action-row';
    const btn = document.createElement('button');
    btn.className = 'primary';
    btn.textContent = check.ok ? `Jump to ${selected.name} · ${check.cost} fuel` : 'Jump unavailable';
    btn.disabled = !check.ok;
    btn.addEventListener('click', () => orderJump(selected.id));
    row.appendChild(btn);
    panel.appendChild(row);
    const note = document.createElement('div');
    note.className = 'cost';
    note.textContent = check.ok
      ? (selected.visited ? 'Charted system. Its worlds are listed below.' : 'Uncharted: jump there to bring it onto the chart.')
      : check.reason;
    panel.appendChild(note);
    if (selected.visited) panel.appendChild(planetList(selected));
    return;
  }

  // The current system: actions and worlds.
  const row = document.createElement('div');
  row.className = 'action-row';
  if (!here.scanned) {
    const btn = document.createElement('button');
    btn.className = 'primary';
    btn.textContent = `Scan ${here.name} · 1 cycle`;
    btn.addEventListener('click', orderScan);
    row.appendChild(btn);
  } else {
    const done = document.createElement('div');
    done.className = 'cost';
    done.textContent = 'System scanned. Its worlds are resolved below.';
    row.appendChild(done);
  }
  panel.appendChild(row);
  panel.appendChild(planetList(here));
  if (atPort(state)) panel.appendChild(portSection(here));
}

function planetList(system) {
  const wrap = document.createElement('div');
  const title = document.createElement('h3');
  title.textContent = system.planets.length ? `Worlds of ${system.name}` : 'No worlds';
  wrap.appendChild(title);
  if (!system.planets.length) {
    const p = document.createElement('div');
    p.className = 'sub';
    p.textContent = 'A bare star, useful as a waypoint and little else.';
    wrap.appendChild(p);
  }
  for (const planet of system.planets) wrap.appendChild(planetCard(system, planet));
  return wrap;
}

// --- Orders -------------------------------------------------------------------

function afterOrder(sound) {
  if (sound) sound();
  renderAll();
  if (state.phase === 'event') showEvent();
  if (state.phase === 'won' || state.phase === 'lost') showEnd();
}

function orderJump(id) {
  const before = state.log.length;
  const res = doJump(state, id);
  if (!res.ok) { flashLog(res.reason); return; }
  selectedId = id;
  focusPlanetId = null;
  const newEntries = state.log.slice(before);
  afterOrder(newEntries.some((e) => e.kind === 'danger') ? sfx.danger : sfx.jump);
}

function orderScan() {
  const res = scanSystem(state);
  if (!res.ok) { flashLog(res.reason); return; }
  afterOrder(sfx.scan);
}

function orderSurvey(planetId) {
  const before = state.log.length;
  const res = surveyPlanet(state, planetId);
  if (!res.ok) { flashLog(res.reason); return; }
  const fresh = state.log.slice(before);
  afterOrder(res.vault ? sfx.vault : fresh.some((e) => e.kind === 'danger') ? sfx.danger : sfx.found);
}

function orderScoop(planetId) {
  const res = scoopFuel(state, planetId);
  if (!res.ok) { flashLog(res.reason); return; }
  afterOrder(sfx.coin);
}

function flashLog(reason) {
  // A refused order is explained in the log, where a captain looks first.
  state.log.push({ cycle: state.cycle, text: 'Order refused: ' + reason, kind: 'danger' });
  renderLog();
  sfx.danger();
}

// Panel buttons (delegated, since the panel re-renders).
$('panel').addEventListener('click', (ev) => {
  const btn = ev.target.closest('button[data-act]');
  if (!btn || btn.disabled) return;
  const act = btn.dataset.act;
  if (act === 'survey') orderSurvey(btn.dataset.id);
  else if (act === 'scoop') orderScoop(btn.dataset.id);
  else if (act === 'buy-fuel') { const r = buyFuel(state, 10); r.ok ? afterOrder(sfx.coin) : flashLog(r.reason); }
  else if (act === 'repair') { const r = repairHull(state, 10); r.ok ? afterOrder(sfx.coin) : flashLog(r.reason); }
  else if (act === 'upgrade') { const r = buyUpgrade(state, btn.dataset.id); r.ok ? afterOrder(sfx.coin) : flashLog(r.reason); }
});

// --- Overlays -------------------------------------------------------------------

function showEvent() {
  const p = state.pendingEvent;
  if (!p) return;
  $('event-title').textContent = p.title;
  $('event-text').textContent = p.text;
  const box = $('event-options');
  box.innerHTML = '';
  p.options.forEach((opt, i) => {
    const b = document.createElement('button');
    b.innerHTML = `${opt.label}<span class="hint">${opt.hint}</span>`;
    b.addEventListener('click', () => {
      const res = chooseEventOption(state, i);
      $('event-modal').classList.add('hidden');
      if (res.ok) afterOrder(sfx.found);
    });
    box.appendChild(b);
  });
  $('event-modal').classList.remove('hidden');
  sfx.event();
}

function showEnd() {
  const won = state.phase === 'won';
  $('end-kicker').textContent = won ? 'VOYAGE COMPLETE' : 'VOYAGE ENDED';
  $('end-title').textContent = won ? 'The Chart Is Complete' : 'The Lantern Does Not Come Home';
  $('end-story').textContent = won
    ? `After ${state.cycle} cycles, the Second Lantern brings all five Echo Vaults home. The Office stamps the chart, argues about the naming rights, and pours something amber.`
    : state.loseReason;
  $('end-table').innerHTML = scoreBreakdown(state)
    .map((p) => `<tr><td>${p.label}</td><td>${p.points > 0 ? '+' : ''}${p.points}</td></tr>`).join('');
  $('end-score').textContent = `Final score: ${score(state)}`;
  $('end-screen').classList.remove('hidden');
  if (won) sfx.vault();
}

function newVoyage() {
  seed = (Date.now() % 900000) + 17;
  state = createGame(seed);
  selectedId = null;
  focusPlanetId = null;
  view.touched = false;
  fitView();
  $('end-screen').classList.add('hidden');
  $('event-modal').classList.add('hidden');
  $('seed-label').textContent = '#' + seed;
  $('title-screen').classList.remove('hidden');
  renderAll();
}

function renderAll() {
  renderHud();
  renderPanel();
  renderLog();
}

// --- Input -------------------------------------------------------------------

let drag = null;
canvas.addEventListener('pointerdown', (ev) => {
  drag = { x: ev.offsetX, y: ev.offsetY, camX: view.camX, camY: view.camY, moved: false };
  canvas.setPointerCapture(ev.pointerId);
});
canvas.addEventListener('pointermove', (ev) => {
  if (!drag) return;
  const dx = ev.offsetX - drag.x, dy = ev.offsetY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
  if (drag.moved) {
    view.touched = true;
    view.camX = drag.camX - dx / view.scale;
    view.camY = drag.camY - dy / view.scale;
  }
});
canvas.addEventListener('pointerup', (ev) => {
  const wasDrag = drag && drag.moved;
  drag = null;
  if (wasDrag) return;
  const w = screenToWorld(view, ev.offsetX, ev.offsetY);
  let best = null, bestPx = 26;
  for (const s of state.sector.systems) {
    if (!isDetected(state, s)) continue;
    const p = worldToScreen(view, s.x, s.y);
    const px = Math.hypot(p.x - ev.offsetX, p.y - ev.offsetY);
    if (px < bestPx) { bestPx = px; best = s; }
  }
  selectedId = best ? best.id : null;
  focusPlanetId = null;
  sfx.click();
  renderPanel();
});
canvas.addEventListener('dblclick', () => {
  if (selectedId && selectedId !== state.ship.systemId) orderJump(selectedId);
});
canvas.addEventListener('wheel', (ev) => {
  ev.preventDefault();
  const before = screenToWorld(view, ev.offsetX, ev.offsetY);
  const factor = ev.deltaY < 0 ? 1.12 : 0.89;
  view.scale = Math.max(fitScale * 0.7, Math.min(2.4, view.scale * factor));
  const after = screenToWorld(view, ev.offsetX, ev.offsetY);
  view.camX += before.x - after.x;
  view.camY += before.y - after.y;
  view.touched = true;
}, { passive: false });

window.addEventListener('keydown', (ev) => {
  if (ev.key === 'h' || ev.key === 'H') { helpOpen = !helpOpen; $('help-modal').classList.toggle('hidden', !helpOpen); }
  else if (ev.key === 'm' || ev.key === 'M') toggleSound();
  else if (ev.key === 'Escape') { $('help-modal').classList.add('hidden'); helpOpen = false; selectedId = null; renderPanel(); }
  else if ((ev.key === 'j' || ev.key === 'J') && selectedId) orderJump(selectedId);
  else if ((ev.key === 's' || ev.key === 'S') && state.phase === 'play') orderScan();
});

function toggleSound() {
  setMuted(!isMuted());
  $('btn-sound').textContent = 'Sound: ' + (isMuted() ? 'off' : 'on');
}

$('btn-sound').addEventListener('click', toggleSound);
$('btn-help').addEventListener('click', () => { helpOpen = true; $('help-modal').classList.remove('hidden'); });
$('btn-close-help').addEventListener('click', () => { helpOpen = false; $('help-modal').classList.add('hidden'); });
$('btn-restart').addEventListener('click', newVoyage);
$('btn-again').addEventListener('click', newVoyage);
$('btn-burn').addEventListener('click', () => {
  const r = emergencyBurn(state);
  r.ok ? afterOrder(sfx.danger) : flashLog(r.reason);
});
$('btn-begin').addEventListener('click', () => {
  $('title-screen').classList.add('hidden');
  sfx.found();
  renderAll();
});

// --- Screenshot staging (the maker's camera, driven by shots.json) -----------

function settleEvent() {
  if (state.phase === 'event') {
    chooseEventOption(state, 0);
  }
}

function autoVoyage(legs) {
  for (let i = 0; i < legs; i++) {
    settleEvent();
    const here = currentSystem(state);
    if (!here.scanned) scanSystem(state);
    const target = state.sector.systems
      .filter((s) => !s.visited && canJump(state, s.id).ok)
      .sort((a, b) => distance(here, a) - distance(here, b))[0];
    if (!target) break;
    doJump(state, target.id);
    settleEvent();
    const arrived = currentSystem(state);
    if (!arrived.scanned) scanSystem(state);
    const world = arrived.planets.find((p) => p.landable && !p.surveyed);
    if (world) surveyPlanet(state, world.id);
    settleEvent();
  }
}

function stageWin() {
  // Arrange the real end state through the sector's own data: every vault
  // surveyed and aboard, the Lantern home, a voyage's worth of statistics.
  for (const sysId of state.sector.vaultSystems) {
    const sys = systemById(state.sector, sysId);
    sys.visited = true;
    sys.scanned = true;
    for (const p of sys.planets) {
      p.scanned = true;
      if (p.hasVault) { p.surveyed = true; p.hasVault = false; p.anomaly = null; state.ship.vaults.push(p.id); }
    }
  }
  const byNear = [...state.sector.systems].sort((a, b) => a.depth - b.depth);
  for (const s of byNear.slice(0, 18)) { s.visited = true; }
  state.stats.surveys = 16;
  state.stats.jumps = 27;
  state.stats.dataEarned = 640;
  state.stats.samplesEarned = 23;
  state.ship.samples = 9;
  state.ship.data = 148;
  state.ship.fuel = 43;
  state.ship.hull = 78;
  state.cycle = 64;
  state.ship.systemId = state.sector.homeId;
  state.log.push({ cycle: 61, text: 'THE ECHO VAULT OF THE FIFTH WORLD IS ABOARD. That is 5 of 5. The Hush keeps the rest, for now.', kind: 'vault' });
  state.log.push({ cycle: 64, text: 'Home Beacon takes the five Echo Vaults into its vault of vaults. The chart of the Hush Sector is complete, and it has your name in the corner.', kind: 'story' });
  state.phase = 'won';
}

// Frame the camera on the ship for the action shots: the whole sector is
// mostly fog, and a photograph of fog convinces nobody.
function centreOnShip(zoom) {
  const here = currentSystem(state);
  view.touched = true;
  view.camX = here.x;
  view.camY = here.y;
  view.scale = Math.min(0.62, fitScale * zoom);
}

function stageShot(kind) {
  $('title-screen').classList.add('hidden');
  if (kind === 'start') {
    $('title-screen').classList.remove('hidden');
    return;
  }
  if (kind === 'play') {
    autoVoyage(3);
    const here = currentSystem(state);
    const next = state.sector.systems
      .filter((s) => s.id !== here.id && isDetected(state, s))
      .sort((a, b) => distance(here, a) - distance(here, b))[0];
    selectedId = next ? next.id : null;
    centreOnShip(2.1);
  } else if (kind === 'planet') {
    autoVoyage(3);
    let here = currentSystem(state);
    if (!here.planets.some((p) => p.landable)) {
      const hop = state.sector.systems.filter((s) => !s.visited && s.planets.some((p) => p.landable) && canJump(state, s.id).ok)
        .sort((a, b) => distance(here, a) - distance(here, b))[0];
      if (hop) { doJump(state, hop.id); settleEvent(); here = currentSystem(state); if (!here.scanned) scanSystem(state); }
    }
    selectedId = here.id;
    const world = here.planets.find((p) => p.landable && !p.surveyed) ?? here.planets.find((p) => p.landable);
    if (world) {
      if (!world.surveyed) surveyPlanet(state, world.id);
      settleEvent();
      focusPlanetId = world.id;
    }
    centreOnShip(2.1);
  } else if (kind === 'end') {
    stageWin();
  }
  renderAll();
  if (state.phase === 'won') showEnd();
}

// --- Boot -------------------------------------------------------------------

$('seed-label').textContent = '#' + seed;
fitView();
window.addEventListener('resize', fitView);
renderAll();
requestAnimationFrame(loop);

const shot = params.get('shot');
if (shot) stageShot(shot);

// A handle for the maker's own playtest driver; harmless in play.
window.__farchart = {
  get state() { return state; },
  get selectedId() { return selectedId; },
  get view() { return view; },
  actions: { doJump, scanSystem, surveyPlanet, scoopFuel, chooseEventOption, buyFuel, repairHull, buyUpgrade, emergencyBurn },
  select(id) { selectedId = id; renderPanel(); },
  renderAll,
};
