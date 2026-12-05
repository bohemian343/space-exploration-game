// test-logic.mjs — headless tests for Far Chart's rules (node test-logic.mjs).
// Covers sector generation (determinism, reachability, vault placement),
// the jump/scan/survey economy, events, and — the real proof — a simple
// autopilot captain that plays whole voyages through the public rules and
// brings all five Echo Vaults home.

import { CONFIG } from './game/src/config.js';
import { makeRng } from './game/src/random.js';
import { generateSector, systemById, distance } from './game/src/world.js';
import {
  createGame, currentSystem, canJump, doJump, scanSystem, surveyPlanet,
  scoopFuel, buyFuel, repairHull, buyUpgrade, emergencyBurn,
  chooseEventOption, score, scoreBreakdown,
} from './game/src/game.js';

let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; }
  else { failed++; console.log(`FAIL: ${name} ${extra}`); }
}
function section(name) { console.log(`— ${name}`); }

// --- sector generation -------------------------------------------------------

section('sector generation');
{
  const a = generateSector(makeRng(7));
  const b = generateSector(makeRng(7));
  check('same seed, same sector', JSON.stringify(a) === JSON.stringify(b));
  const c = generateSector(makeRng(8));
  check('different seed, different sector', JSON.stringify(a) !== JSON.stringify(c));
}
for (const seed of [1, 2, 3, 5, 7, 11, 21, 42, 99, 1234]) {
  const sector = generateSector(makeRng(seed));
  check(`seed ${seed}: five vault systems`, sector.vaultSystems.length === CONFIG.sector.vaultCount, `got ${sector.vaultSystems.length}`);
  check(`seed ${seed}: home plus starports`, sector.systems.filter((s) => s.hasPort).length >= 3);
  check(`seed ${seed}: gas giants exist`, sector.systems.some((s) => s.planets.some((p) => p.type === 'gasgiant')));
  // Every system reachable from home in link-range hops.
  const seen = new Set([sector.homeId]);
  const queue = [systemById(sector, sector.homeId)];
  while (queue.length) {
    const cur = queue.pop();
    for (const s of sector.systems) {
      if (!seen.has(s.id) && distance(cur, s) <= CONFIG.sector.linkRange) { seen.add(s.id); queue.push(s); }
    }
  }
  check(`seed ${seed}: whole sector reachable`, seen.size === sector.systems.length, `${seen.size}/${sector.systems.length}`);
  for (const id of sector.vaultSystems) {
    const host = systemById(sector, id);
    check(`seed ${seed}: vault host is landable, deep, portless`, host.planets.some((p) => p.hasVault && p.landable) && !host.hasPort && host.depth >= 0.2);
  }
}

// --- jump rules ----------------------------------------------------------------

section('jump rules');
{
  const g = createGame(7);
  const home = currentSystem(g);
  check('start at Home Beacon', home.isHome);
  check('cannot jump to current system', !canJump(g, home.id).ok);
  const far = g.sector.systems.reduce((a, b) => (distance(home, a) > distance(home, b) ? a : b));
  check('cannot jump out of range', !canJump(g, far.id).ok);
  const near = g.sector.systems.filter((s) => s.id !== home.id && canJump(g, s.id).ok)
    .sort((a, b) => distance(home, a) - distance(home, b))[0];
  const fuelBefore = g.ship.fuel;
  const res = doJump(g, near.id);
  check('jump succeeds in range', res.ok);
  check('jump charges the quoted cost', g.ship.fuel === fuelBefore - canJumpCost(g, home, near));
  check('arrival marks the system visited', currentSystem(g).visited);
  check('cycle advances', g.cycle > 1);
}
function canJumpCost(state, from, to) {
  const probe = { ...state, ship: { ...state.ship, systemId: from.id } };
  return canJump(probe, to.id).cost ?? Infinity;
}

// --- scan / survey economy -------------------------------------------------------

section('scan and survey');
{
  const g = createGame(21);
  // Home starts charted and scanned; fly somewhere new for a clean test.
  const home = currentSystem(g);
  const dest = g.sector.systems.filter((s) => s.id !== home.id && canJump(g, s.id).ok && s.planets.some((p) => p.landable))
    .sort((a, b) => distance(home, a) - distance(home, b))[0];
  doJump(g, dest.id);
  if (g.phase === 'event') chooseEventOption(g, 0);
  const here = currentSystem(g);
  const world = here.planets.find((p) => p.landable);
  check('survey refused before scan', !surveyPlanet(g, world.id).ok);
  check('scan succeeds', scanSystem(g).ok);
  check('second scan refused', !scanSystem(g).ok);
  const dataBefore = g.stats.dataEarned;
  const res = surveyPlanet(g, world.id);
  check('survey succeeds after scan', res.ok);
  check('survey pays data', g.stats.dataEarned > dataBefore);
  check('double survey refused', !surveyPlanet(g, world.id).ok);
  const giant = here.planets.find((p) => p.type === 'gasgiant');
  if (giant) check('landing on a gas giant refused', !surveyPlanet(g, giant.id).ok);
}

// --- ports, upgrades, emergency burn ----------------------------------------------

section('ports and refits');
{
  const g = createGame(3);
  g.ship.fuel = 40;
  const r = buyFuel(g, 10);
  check('buy fuel at home port', r.ok && g.ship.fuel === 50);
  g.ship.data = 500;
  const up = buyUpgrade(g, 'tanks');
  check('buy Deepwell Tanks', up.ok && g.ship.fuelMax === CONFIG.ship.fuelMax + 45);
  check('double refit refused', !buyUpgrade(g, 'tanks').ok);
  g.ship.hull = 50;
  const rep = repairHull(g, 10);
  check('repair at port', rep.ok && g.ship.hull === 60);
  const hullBefore = g.ship.hull, fuelBefore = g.ship.fuel;
  const burn = emergencyBurn(g);
  check('emergency burn trades hull for fuel', burn.ok && g.ship.hull === hullBefore - CONFIG.ship.burnHullCost && g.ship.fuel > fuelBefore);
}

// --- events -------------------------------------------------------------------------

section('events');
{
  let fired = null;
  for (let seed = 1; seed <= 60 && !fired; seed++) {
    const g = createGame(seed);
    // Roam: jump, scan, survey everything until an event interrupts.
    for (let step = 0; step < 300 && g.phase === 'play'; step++) {
      const here = currentSystem(g);
      if (!here.scanned) { scanSystem(g); continue; }
      const world = here.planets.find((p) => p.landable && !p.surveyed);
      if (world) { surveyPlanet(g, world.id); continue; }
      const giant = here.planets.find((p) => p.type === 'gasgiant' && !p.scooped);
      if (giant && g.ship.fuel < 50) { scoopFuel(g, giant.id); continue; }
      const next = g.sector.systems.filter((s) => !s.visited && canJump(g, s.id).ok)
        .sort((a, b) => distance(here, a) - distance(here, b))[0];
      if (!next) break;
      doJump(g, next.id);
    }
    if (g.phase === 'event') fired = g;
  }
  check('an event fires during roaming play', !!fired);
  if (fired) {
    const logBefore = fired.log.length;
    const res = chooseEventOption(fired, 0);
    check('choosing an option resolves the event', res.ok && fired.phase !== 'event');
    check('the outcome reaches the log', fired.log.length > logBefore);
  }
}

// --- play determinism -----------------------------------------------------------------

section('play determinism');
{
  const script = (g) => {
    const home = currentSystem(g);
    const near = g.sector.systems.filter((s) => s.id !== home.id && canJump(g, s.id).ok)
      .sort((a, b) => distance(home, a) - distance(home, b))[0];
    doJump(g, near.id);
    if (g.phase === 'event') chooseEventOption(g, 0);
    scanSystem(g);
    const w = currentSystem(g).planets.find((p) => p.landable);
    if (w) surveyPlanet(g, w.id);
    if (g.phase === 'event') chooseEventOption(g, 1 % g.pendingEvent?.options.length || 0);
    return g;
  };
  const a = script(createGame(42));
  const b = script(createGame(42));
  check('same seed + same orders = same voyage',
    JSON.stringify(a.ship) === JSON.stringify(b.ship) && JSON.stringify(a.log) === JSON.stringify(b.log));
}

// --- the autopilot captain: full voyages ----------------------------------------------

section('autopilot voyages');

function pathTo(state, targetId) {
  // Breadth-first over jump-range hops; returns the list of systems to jump
  // through (excluding the current one), or null when no route exists.
  const start = currentSystem(state);
  if (start.id === targetId) return [];
  const prev = new Map([[start.id, null]]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift();
    for (const s of state.sector.systems) {
      if (prev.has(s.id)) continue;
      if (distance(cur, s) > jumpRangeOf(state)) continue; // range only: fuel is the caller's discipline
      prev.set(s.id, cur.id);
      if (s.id === targetId) {
        const path = [];
        let at = targetId;
        while (at && at !== start.id) { path.unshift(systemById(state.sector, at)); at = prev.get(at); }
        return path;
      }
      queue.push(s);
    }
  }
  return null;
}
function jumpRangeOf(state) {
  return CONFIG.ship.jumpRange * (state.ship.upgrades.includes('engine') ? 1.3 : 1);
}
function pathFuel(state, path) {
  let total = 0;
  let from = currentSystem(state);
  for (const step of path) { total += canJumpCost(state, from, step); from = step; }
  return total;
}
function nearestPortPath(state, fromSystem) {
  const ports = state.sector.systems.filter((s) => s.hasPort);
  let best = null;
  for (const p of ports) {
    const probe = { ...state, ship: { ...state.ship, systemId: fromSystem.id } };
    const path = pathTo(probe, p.id);
    if (path && (!best || pathFuel(probe, path) < best.cost)) best = { path, cost: pathFuel(probe, path), port: p };
  }
  return best;
}

// What it really costs to get from a system back to a port: the route's fuel,
// less what the system's own gas giant will give you on the way out. Deep
// vault systems almost always keep a giant for exactly this reason.
function escapeCost(state, fromSystem) {
  if (fromSystem.hasPort) return 0;
  const route = nearestPortPath(state, fromSystem);
  if (!route) return Infinity;
  const scoopCredit = fromSystem.planets.some((p) => p.type === 'gasgiant' && !p.scooped)
    ? CONFIG.actions.scoopFuel[0] : 0;
  return Math.max(0, route.cost - scoopCredit);
}

function autopilot(seed) {
  const g = createGame(seed);
  const blockedPlanets = new Set(); // surveys refused here (e.g. tanks too dry to land)
  const safeOption = () => {
    const opts = g.pendingEvent.options;
    const i = opts.findIndex((o) => /safe|nothing|leave|withdraw|berth|respectful/i.test(o.hint + o.label));
    return i === -1 ? opts.length - 1 : i;
  };
  for (let step = 0; step < 9000; step++) {
    if (g.phase === 'won') return { won: true, g };
    if (g.phase === 'lost') return { won: false, g, why: g.loseReason };
    if (g.phase === 'event') { chooseEventOption(g, safeOption()); continue; }
    const here = currentSystem(g);

    if (here.hasPort) {
      // Refit early — the engine pays for itself in saved fuel — while
      // keeping a working reserve of data for fuel and repairs.
      for (const id of ['engine', 'tanks', 'plating', 'scanner', 'rig']) {
        const up = CONFIG.upgrades.find((u) => u.id === id);
        if (!g.ship.upgrades.includes(id) && g.ship.data - up.cost > 55) buyUpgrade(g, id);
      }
      if (g.ship.hull < g.ship.hullMax - 12 && g.ship.data > 30) repairHull(g, g.ship.hullMax);
      if (g.ship.fuel < g.ship.fuelMax && g.ship.data > 12) buyFuel(g, g.ship.fuelMax);
    }
    if (!here.scanned) { scanSystem(g); continue; }
    const world = here.planets.find((p) => p.landable && !p.surveyed && !blockedPlanets.has(p.id));
    if (world) {
      const r = surveyPlanet(g, world.id);
      if (!r.ok) blockedPlanets.add(world.id);
      continue;
    }
    const giant = here.planets.find((p) => p.type === 'gasgiant' && !p.scooped);
    if (giant && g.ship.fuel < g.ship.fuelMax - 24) { scoopFuel(g, giant.id); continue; }

    // Choose the goal: home when the vaults are all aboard, else the
    // cheapest unrecovered vault system by route fuel.
    let goal = null;
    if (g.ship.vaults.length >= CONFIG.sector.vaultCount) {
      goal = systemById(g.sector, g.sector.homeId);
    } else {
      const open = g.sector.vaultSystems
        .map((id) => systemById(g.sector, id))
        .filter((s) => s.planets.some((p) => p.hasVault));
      let bestCost = Infinity;
      for (const s of open) {
        const path = pathTo(g, s.id);
        if (path) { const c = pathFuel(g, path); if (c < bestCost) { bestCost = c; goal = s; } }
      }
      if (!goal) { // fall back to the nearest unvisited system to grow the chart
        goal = g.sector.systems.filter((s) => !s.visited && pathTo(g, s.id))
          .sort((a, b) => distance(here, a) - distance(here, b))[0] ?? null;
      }
    }
    if (!goal) return { won: false, g, why: 'no route to any goal' };
    if (goal.id === here.id) {
      if (g.ship.vaults.length >= CONFIG.sector.vaultCount) return { won: g.phase === 'won', g, why: 'home with vaults but not won' };
      return { won: false, g, why: 'at goal but vault not recovered' };
    }
    const path = pathTo(g, goal.id);
    if (!path || !path.length) return { won: false, g, why: 'empty path' };
    const next = path[0];
    // Fuel discipline: never jump somewhere you cannot escape from.
    const hopCost = canJumpCost(g, here, next);
    if (g.ship.fuel < hopCost + escapeCost(g, next)) {
      if (here.hasPort) {
        if (g.ship.data > 12) { buyFuel(g, g.ship.fuelMax); continue; }
        if (giant) { scoopFuel(g, giant.id); continue; }
        return { won: false, g, why: 'at port, too poor to refuel' };
      }
      const toPort = nearestPortPath(g, here);
      if (toPort && toPort.path.length) {
        const hop = toPort.path[0];
        if (canJump(g, hop.id).ok) { doJump(g, hop.id); continue; }
      }
      if (giant) { scoopFuel(g, giant.id); continue; }
      if (g.ship.hull > CONFIG.ship.burnHullCost + 12) { emergencyBurn(g); continue; }
      return { won: false, g, why: `stranded discipline at ${here.name}: fuel ${g.ship.fuel}` };
    }
    const res = doJump(g, next.id);
    if (!res.ok) return { won: false, g, why: 'jump refused: ' + res.reason };
  }
  return { won: false, g, why: 'step cap reached' };
}

for (const seed of [7, 21, 42]) {
  const { won, g, why } = autopilot(seed);
  check(`autopilot wins seed ${seed}`, won, why ?? `vaults ${g.ship.vaults.length}, phase ${g.phase}, cycle ${g.cycle}`);
  if (won) {
    const parts = scoreBreakdown(g);
    check(`seed ${seed}: score is the sum of its parts`, parts.reduce((a, p) => a + p.points, 0) === score(g) || score(g) === 0);
    console.log(`  seed ${seed}: won on cycle ${g.cycle} with score ${score(g)} (hull ${g.ship.hull}, fuel ${g.ship.fuel})`);
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
