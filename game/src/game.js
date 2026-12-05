// game.js — the rules of Far Chart, with no DOM in them: voyage state, jumps
// and fuel, scanning and surveying, scooping, ports and upgrades, the event
// deck's consequences, winning, losing and scoring. The browser layer
// (main.js) only ever calls these functions and draws what they return, so
// the whole game can be played headlessly in the test suite.

import { CONFIG } from './config.js';
import { makeRng } from './random.js';
import { generateSector, systemById, distance } from './world.js';
import { EVENTS, eventsFor } from './events.js';

const ONCE_EVENTS = new Set(['leviathan', 'stowaway', 'gravity-ghost', 'monolith', 'bell']);

export function createGame(seed) {
  const sector = generateSector(makeRng(seed));
  const state = {
    seed,
    rng: makeRng((seed ^ 0x85ebca6b) >>> 0),
    phase: 'play', // play | event | won | lost
    cycle: 1,
    sector,
    ship: {
      systemId: sector.homeId,
      fuel: CONFIG.ship.fuelStart,
      fuelMax: CONFIG.ship.fuelMax,
      hull: CONFIG.ship.hullStart,
      hullMax: CONFIG.ship.hullMax,
      data: CONFIG.ship.dataStart,
      samples: 0,
      vaults: [],
      upgrades: [],
    },
    hinted: new Set(),
    firedEvents: new Set(),
    pendingEvent: null,
    loseReason: null,
    log: [],
    stats: { jumps: 0, surveys: 0, scoops: 0, dataEarned: 0, samplesEarned: 0, events: 0 },
  };
  pushLog(state, 'The Second Lantern leaves Home Beacon with a full chart table and an empty one: five Echo Vaults to find in the Hush Sector, and bring home.', 'story');
  pushLog(state, 'Orders: jump between systems, scan each new star, survey its worlds. Vaults hide deep. Watch the fuel gauge the way sailors watch weather.', 'story');
  return state;
}

export function pushLog(state, text, kind = 'info') {
  state.log.push({ cycle: state.cycle, text, kind });
  if (state.log.length > 220) state.log.splice(0, state.log.length - 220);
}

export function currentSystem(state) {
  return systemById(state.sector, state.ship.systemId);
}

export function hasUpgrade(state, id) {
  return state.ship.upgrades.includes(id);
}

export function jumpRange(state) {
  return CONFIG.ship.jumpRange * (hasUpgrade(state, 'engine') ? 1.3 : 1);
}

export function sensorRange(state) {
  return CONFIG.ship.sensorRange * (hasUpgrade(state, 'scanner') ? 1.6 : 1);
}

export function isDetected(state, system) {
  if (system.visited || state.hinted.has(system.id)) return true;
  return distance(currentSystem(state), system) <= sensorRange(state);
}

export function jumpCost(state, target) {
  const d = distance(currentSystem(state), target);
  const base = Math.max(1, Math.ceil(d * CONFIG.ship.fuelPerUnit));
  return hasUpgrade(state, 'engine') ? Math.max(1, Math.ceil(base * 0.8)) : base;
}

export function canJump(state, targetId) {
  if (state.phase !== 'play') return { ok: false, reason: 'The voyage is not under way.' };
  const target = systemById(state.sector, targetId);
  if (!target || target.id === state.ship.systemId) return { ok: false, reason: 'Already here.' };
  const d = distance(currentSystem(state), target);
  if (d > jumpRange(state)) return { ok: false, reason: `Too far: ${Math.round(d)} units against a jump range of ${Math.round(jumpRange(state))}.` };
  const cost = jumpCost(state, target);
  if (cost > state.ship.fuel) return { ok: false, reason: `Not enough fuel: the jump needs ${cost}, the tanks hold ${state.ship.fuel}.` };
  return { ok: true, cost, distance: d };
}

export function doJump(state, targetId) {
  const check = canJump(state, targetId);
  if (!check.ok) return check;
  const from = currentSystem(state);
  const target = systemById(state.sector, targetId);
  state.ship.fuel -= check.cost;
  state.ship.systemId = target.id;
  state.cycle += 1 + Math.floor(check.distance / 220);
  state.stats.jumps++;
  const firstVisit = !target.visited;
  target.visited = true;
  pushLog(state, `Jump ${from.name} → ${target.name}: ${check.cost} fuel, ${Math.round(check.distance)} units through ${target.inNebula ? 'the hush of a nebula' : 'clear dark'}.`, 'travel');
  if (firstVisit) {
    pushLog(state, `First charting of ${target.name} (${target.star.label}, depth ${target.depth.toFixed(2)}): ${target.planets.length} world${target.planets.length === 1 ? '' : 's'} on the plot${target.hasPort ? ', and a starport beacon' : ''}.`, 'found');
  }
  // Arrival in a nebula can shake the ship.
  if (target.inNebula && state.rng.chance(0.3)) {
    const dmg = damageHull(state, state.rng.int(2, 6));
    pushLog(state, `Ion weather inside the nebula worries the hull: ${dmg} damage.`, 'danger');
  }
  if (checkEndStates(state)) return { ok: true, arrived: target.id };
  if (target.isHome && state.ship.vaults.length >= CONFIG.sector.vaultCount) {
    state.phase = 'won';
    pushLog(state, 'Home Beacon takes the five Echo Vaults into its vault of vaults. The chart of the Hush Sector is complete, and it has your name in the corner.', 'story');
    return { ok: true, arrived: target.id, won: true };
  }
  maybeJumpEvent(state, target);
  return { ok: true, arrived: target.id };
}

export function scanSystem(state) {
  const system = currentSystem(state);
  if (state.phase !== 'play') return { ok: false, reason: 'The voyage is not under way.' };
  if (system.scanned) return { ok: false, reason: `${system.name} is already scanned.` };
  system.scanned = true;
  state.cycle += CONFIG.actions.scanCycles;
  for (const p of system.planets) p.scanned = true;
  const anomalies = system.planets.filter((p) => p.anomaly);
  const vaultHere = system.planets.some((p) => p.hasVault);
  pushLog(state, `Deep scan of ${system.name}: ${system.planets.length} world${system.planets.length === 1 ? '' : 's'} resolved${anomalies.length ? `, ${anomalies.length} anomal${anomalies.length === 1 ? 'y' : 'ies'} flagged` : ', nothing anomalous'}.`, 'scan');
  if (vaultHere) pushLog(state, 'One signature matches the Echo Vault pattern exactly. Whatever else this system holds, it holds a vault.', 'found');
  if (checkEndStates(state)) return { ok: true };
  return { ok: true, anomalies: anomalies.length, vaultHere };
}

export function surveyPlanet(state, planetId) {
  const system = currentSystem(state);
  const planet = system.planets.find((p) => p.id === planetId);
  if (state.phase !== 'play') return { ok: false, reason: 'The voyage is not under way.' };
  if (!planet) return { ok: false, reason: 'No such world here.' };
  if (!system.scanned) return { ok: false, reason: 'Scan the system before surveying its worlds.' };
  if (!planet.landable) return { ok: false, reason: `${planet.name} is a gas giant: scoop its winds, do not land in them.` };
  if (planet.surveyed) return { ok: false, reason: `${planet.name} is already surveyed.` };
  const fuelCost = hasUpgrade(state, 'rig') ? 0 : CONFIG.actions.surveyFuel;
  if (state.ship.fuel < fuelCost) return { ok: false, reason: `A landing needs ${fuelCost} fuel for descent and ascent.` };
  state.ship.fuel -= fuelCost;
  state.cycle += CONFIG.actions.surveyCycles;
  planet.surveyed = true;
  state.stats.surveys++;
  const yieldScale = hasUpgrade(state, 'rig') ? 1.5 : 1;
  const data = Math.round(planet.yieldData * yieldScale);
  const samples = planet.yieldSamples;
  gainData(state, data);
  if (samples) gainSamples(state, samples);
  pushLog(state, `Surveyed ${planet.name} (${planet.type}): ${planet.flavour} +${data} data${samples ? `, +${samples} samples` : ''}.`, 'found');
  if (state.rng.chance(planet.hazard)) {
    const dmg = damageHull(state, state.rng.int(3, 9));
    pushLog(state, `The surface of ${planet.name} argues back: ${dmg} hull damage on the ascent.`, 'danger');
    if (checkEndStates(state)) return { ok: true };
  }
  if (planet.hasVault) {
    state.ship.vaults.push(planet.id);
    planet.hasVault = false;
    planet.anomaly = null;
    pushLog(state, `THE ECHO VAULT OF ${planet.name.toUpperCase()} IS ABOARD. That is ${state.ship.vaults.length} of ${CONFIG.sector.vaultCount}. ${state.ship.vaults.length >= CONFIG.sector.vaultCount ? 'All of them — bring them home to Home Beacon.' : 'The Hush keeps the rest, for now.'}`, 'vault');
    return { ok: true, vault: true };
  }
  if (planet.anomaly === 'cache') {
    planet.anomaly = null;
    const cacheData = state.rng.int(8, 16);
    gainData(state, cacheData);
    pushLog(state, `A pre-Hush supply cache under the regolith: +${cacheData} data of charts and star tables.`, 'found');
  } else if (planet.anomaly === 'signal' || planet.anomaly === 'ruin') {
    const kind = planet.anomaly;
    planet.anomaly = null;
    fireSurveyEvent(state, kind, system, planet);
  }
  checkEndStates(state);
  return { ok: true };
}

export function scoopFuel(state, planetId) {
  const system = currentSystem(state);
  const planet = system.planets.find((p) => p.id === planetId);
  if (state.phase !== 'play') return { ok: false, reason: 'The voyage is not under way.' };
  if (!planet || planet.type !== 'gasgiant') return { ok: false, reason: 'Only a gas giant can be scooped.' };
  if (planet.scooped) return { ok: false, reason: `${planet.name}'s lanes are skimmed for this visit.` };
  planet.scooped = true;
  state.cycle += CONFIG.actions.scoopCycles;
  state.stats.scoops++;
  if (state.rng.chance(0.26)) {
    fireEvent(state, 'comet-scoop', system, planet);
    return { ok: true, event: true };
  }
  const gained = gainFuel(state, state.rng.int(CONFIG.actions.scoopFuel[0], CONFIG.actions.scoopFuel[1]));
  pushLog(state, `Scooped the winds of ${planet.name}: +${gained} fuel.`, 'info');
  if (state.rng.chance(CONFIG.actions.scoopRisk)) {
    const dmg = damageHull(state, state.rng.int(CONFIG.actions.scoopDamage[0], CONFIG.actions.scoopDamage[1]));
    pushLog(state, `The scoop run tears at the hull in the giant's weather: ${dmg} damage.`, 'danger');
  }
  checkEndStates(state);
  return { ok: true, gained };
}

// --- ports ---------------------------------------------------------------

export function atPort(state) {
  return currentSystem(state).hasPort;
}

export function buyFuel(state, units) {
  if (!atPort(state)) return { ok: false, reason: 'Fuel is sold at starports.' };
  const room = state.ship.fuelMax - state.ship.fuel;
  const amount = Math.max(0, Math.min(units, room));
  if (amount <= 0) return { ok: false, reason: 'The tanks are already full.' };
  const cost = Math.ceil(amount * CONFIG.ports.fuelPerData);
  if (state.ship.data < cost) return { ok: false, reason: `That much fuel costs ${cost} data; you hold ${state.ship.data}.` };
  state.ship.data -= cost;
  state.ship.fuel += amount;
  pushLog(state, `Port services: +${amount} fuel for ${cost} data.`, 'info');
  return { ok: true, amount, cost };
}

export function repairHull(state, points) {
  if (!atPort(state)) return { ok: false, reason: 'Hull work needs a starport dock.' };
  const room = state.ship.hullMax - state.ship.hull;
  const amount = Math.max(0, Math.min(points, room));
  if (amount <= 0) return { ok: false, reason: 'The hull is already whole.' };
  const cost = Math.ceil(amount * CONFIG.ports.repairPerData);
  if (state.ship.data < cost) return { ok: false, reason: `That much repair costs ${cost} data; you hold ${state.ship.data}.` };
  state.ship.data -= cost;
  state.ship.hull += amount;
  pushLog(state, `Port dock: +${amount} hull patched for ${cost} data.`, 'info');
  return { ok: true, amount, cost };
}

export function buyUpgrade(state, upgradeId) {
  const up = CONFIG.upgrades.find((u) => u.id === upgradeId);
  if (!up) return { ok: false, reason: 'No such refit.' };
  if (!atPort(state)) return { ok: false, reason: 'Refits are fitted at starports.' };
  if (hasUpgrade(state, upgradeId)) return { ok: false, reason: 'Already fitted.' };
  if (state.ship.data < up.cost) return { ok: false, reason: `${up.name} costs ${up.cost} data; you hold ${state.ship.data}.` };
  state.ship.data -= up.cost;
  state.ship.upgrades.push(upgradeId);
  if (upgradeId === 'tanks') state.ship.fuelMax += 45;
  if (upgradeId === 'plating') state.ship.hullMax += 30;
  pushLog(state, `Refit fitted at the port: ${up.name}. ${up.blurb}`, 'found');
  return { ok: true };
}

export function emergencyBurn(state) {
  if (state.phase !== 'play') return { ok: false, reason: 'The voyage is not under way.' };
  if (state.ship.hull <= CONFIG.ship.burnHullCost) return { ok: false, reason: 'The hull cannot spare the plating an emergency burn eats.' };
  state.ship.hull -= CONFIG.ship.burnHullCost;
  const gained = gainFuel(state, CONFIG.ship.burnFuelGain);
  pushLog(state, `Emergency burn: hull plating fed to the converters, -${CONFIG.ship.burnHullCost} hull for +${gained} fuel. The crew does not discuss it.`, 'danger');
  checkEndStates(state);
  return { ok: true, gained };
}

// --- events ---------------------------------------------------------------

function fireEvent(state, eventId, system, planet) {
  const def = EVENTS.find((e) => e.id === eventId);
  if (!def) return false;
  state.phase = 'event';
  state.firedEvents.add(eventId);
  state.stats.events++;
  state.pendingEvent = {
    eventId,
    title: def.title,
    text: def.text({ system, planet }),
    options: def.options.map((o) => ({ label: o.label, hint: o.hint })),
    systemId: system.id,
    planetId: planet ? planet.id : null,
  };
  return true;
}

function maybeJumpEvent(state, target) {
  const chance = CONFIG.travelEventChance + target.depth * 0.1 + (target.inNebula ? 0.05 : 0);
  if (!state.rng.chance(chance)) return;
  const pool = eventsFor('jump', target.depth).filter((e) => !ONCE_EVENTS.has(e.id) || !state.firedEvents.has(e.id));
  if (!pool.length) return;
  const def = pool[state.rng.int(0, pool.length - 1)];
  fireEvent(state, def.id, target, null);
}

function fireSurveyEvent(state, kind, system, planet) {
  let pool;
  if (kind === 'signal') {
    pool = system.depth >= 0.55 && state.rng.chance(0.45) ? ['bell'] : ['choir-signal'];
  } else {
    pool = ['battlefield', 'derelict'];
  }
  const id = pool[state.rng.int(0, pool.length - 1)];
  if (ONCE_EVENTS.has(id) && state.firedEvents.has(id)) return;
  fireEvent(state, id, system, planet);
}

export function chooseEventOption(state, index) {
  if (state.phase !== 'event' || !state.pendingEvent) return { ok: false, reason: 'No event is waiting.' };
  const pending = state.pendingEvent;
  const def = EVENTS.find((e) => e.id === pending.eventId);
  const option = def.options[index];
  if (!option) return { ok: false, reason: 'No such choice.' };
  const system = systemById(state.sector, pending.systemId);
  const planet = pending.planetId ? system.planets.find((p) => p.id === pending.planetId) : null;
  const outcome = option.apply(state, state.rng, makeHelpers(state), { system, planet });
  pushLog(state, `${def.title} — ${option.label}. ${outcome}`, 'event');
  state.pendingEvent = null;
  state.phase = 'play';
  checkEndStates(state);
  if (state.phase === 'play' && system.isHome && state.ship.vaults.length >= CONFIG.sector.vaultCount) {
    state.phase = 'won';
    pushLog(state, 'Home Beacon takes the five Echo Vaults into its vault of vaults. The chart is complete.', 'story');
  }
  return { ok: true, outcome };
}

// --- shared effect helpers (also handed to the event deck) ----------------

export function makeHelpers(state) {
  return {
    gainData: (n) => String(gainData(state, n)),
    gainSamples: (n) => String(gainSamples(state, n)),
    gainFuel: (n) => String(gainFuel(state, n)),
    damageHull: (n) => String(damageHull(state, n)),
    repairHull: (n) => {
      const before = state.ship.hull;
      state.ship.hull = Math.min(state.ship.hullMax, state.ship.hull + Math.max(0, n));
      return String(state.ship.hull - before);
    },
    burnFuel: (n) => {
      const used = Math.min(state.ship.fuel, Math.max(0, n));
      state.ship.fuel -= used;
      return `${used} fuel burned`;
    },
    vaultHint: () => vaultHint(state),
  };
}

export function gainData(state, n) {
  if (n > 0) state.stats.dataEarned += n;
  state.ship.data = Math.max(0, state.ship.data + n);
  return n;
}

export function gainSamples(state, n) {
  const before = state.ship.samples;
  state.ship.samples = Math.max(0, state.ship.samples + n);
  const delta = state.ship.samples - before;
  if (delta > 0) state.stats.samplesEarned += delta;
  return delta;
}

export function gainFuel(state, n) {
  const before = state.ship.fuel;
  state.ship.fuel = Math.max(0, Math.min(state.ship.fuelMax, state.ship.fuel + n));
  return state.ship.fuel - before;
}

export function damageHull(state, n) {
  let dmg = Math.max(0, n);
  if (hasUpgrade(state, 'plating')) dmg = Math.floor(dmg / 2);
  state.ship.hull -= dmg;
  return dmg;
}

export function vaultHint(state) {
  const unrecovered = state.sector.systems.filter((s) => state.sector.vaultSystems.includes(s.id)
    && s.planets.some((p) => p.hasVault));
  if (!unrecovered.length) {
    gainData(state, 10);
    return 'every vault is already aboard; the Office pays 10 data for the confirmation.';
  }
  const here = currentSystem(state);
  const fresh = unrecovered.filter((s) => !state.hinted.has(s.id) && !s.visited);
  const pool = fresh.length ? fresh : unrecovered;
  pool.sort((a, b) => distance(here, a) - distance(here, b));
  const target = pool[0];
  state.hinted.add(target.id);
  return `the bearing resolves on ${target.name}, ${Math.round(distance(here, target))} units out — it is pinned on your chart now, vault signature and all.`;
}

// --- endings and score ------------------------------------------------------

export function checkEndStates(state) {
  if (state.phase === 'won' || state.phase === 'lost') return true;
  if (state.ship.hull <= 0) {
    state.ship.hull = 0;
    state.phase = 'lost';
    state.loseReason = 'The Second Lantern came apart under the strain. The chart she made drifts on without her, beautifully annotated.';
    pushLog(state, state.loseReason, 'story');
    return true;
  }
  if (state.ship.fuel <= 0) {
    const here = currentSystem(state);
    const canScoop = here.planets.some((p) => p.type === 'gasgiant' && !p.scooped);
    const canBurn = state.ship.hull > CONFIG.ship.burnHullCost;
    if (!here.hasPort && !canScoop && !canBurn) {
      state.phase = 'lost';
      state.loseReason = 'Out of fuel in the deep dark, with nothing left to burn. The Lantern becomes a very well-documented derelict.';
      pushLog(state, state.loseReason, 'story');
      return true;
    }
  }
  return false;
}

export function chartedCount(state) {
  return state.sector.systems.filter((s) => s.visited).length;
}

export function scoreBreakdown(state) {
  const s = CONFIG.score;
  const parts = [
    { label: 'Survey data earned', points: state.stats.dataEarned * s.perData },
    { label: 'Samples in the hold', points: state.ship.samples * s.perSample },
    { label: 'Echo Vaults recovered', points: state.ship.vaults.length * s.perVault },
    { label: 'Systems charted', points: chartedCount(state) * s.perCharted },
  ];
  if (state.phase === 'won') {
    parts.push({ label: 'The completed chart', points: s.winBase });
    parts.push({ label: 'Fuel brought home', points: state.ship.fuel * s.winPerFuel });
    parts.push({ label: 'Hull brought home', points: state.ship.hull * s.winPerHull });
    parts.push({ label: 'Cycles taken', points: state.cycle * s.winPerCycle });
  }
  return parts;
}

export function score(state) {
  return Math.max(0, scoreBreakdown(state).reduce((sum, p) => sum + p.points, 0));
}
