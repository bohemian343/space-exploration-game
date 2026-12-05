// world.js — grows the Hush Sector from a seed: star systems scattered with
// room between them, nebulae, planets with yields and hazards, the starports,
// and the five Echo Vaults hidden deep. Generation is pure and deterministic:
// the same seed always grows the same sector, and a relay chain guarantees
// every system can be reached from Home Beacon in jump-range hops.

import { CONFIG } from './config.js';
import { systemName, planetName, PLANET_FLAVOUR, STAR_CLASSES } from './names.js';

const PLANET_TYPES = [
  { type: 'barren', w: 20, landable: true },
  { type: 'desert', w: 15, landable: true },
  { type: 'ice', w: 13, landable: true },
  { type: 'ocean', w: 12, landable: true },
  { type: 'jungle', w: 11, landable: true },
  { type: 'volcanic', w: 9, landable: true },
  { type: 'crystal', w: 7, landable: true },
  { type: 'shattered', w: 5, landable: true },
  { type: 'gasgiant', w: 14, landable: false },
];

export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function scatterSystems(rng, cfg) {
  const pts = [];
  let guard = 0;
  while (pts.length < cfg.systemCount && guard++ < 4000) {
    const p = { x: rng.range(90, cfg.width - 90), y: rng.range(90, cfg.height - 90) };
    if (pts.every((q) => Math.hypot(p.x - q.x, p.y - q.y) >= cfg.minSeparation)) pts.push(p);
  }
  return pts;
}

// While the sector is more than one island (hops of linkRange), bridge the two
// closest islands with a relay system at their midpoint, so no captain is
// ever stranded by geography alone.
function bridgeIslands(rng, cfg, pts) {
  const out = [...pts];
  for (let rounds = 0; rounds < 24; rounds++) {
    const parent = out.map((_, i) => i);
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    out.forEach((p, i) => out.forEach((q, j) => {
      if (distance(p, q) <= cfg.linkRange) parent[find(i)] = find(j);
    }));
    const islands = new Map();
    out.forEach((p, i) => {
      const root = find(i);
      if (!islands.has(root)) islands.set(root, []);
      islands.get(root).push(i);
    });
    if (islands.size <= 1) break;
    const groups = [...islands.values()];
    let best = null;
    for (let a = 0; a < groups.length; a++) for (let b = a + 1; b < groups.length; b++) {
      for (const i of groups[a]) for (const j of groups[b]) {
        const d = distance(out[i], out[j]);
        if (!best || d < best.d) best = { d, i, j };
      }
    }
    const mid = {
      x: (out[best.i].x + out[best.j].x) / 2 + rng.range(-26, 26),
      y: (out[best.i].y + out[best.j].y) / 2 + rng.range(-26, 26),
    };
    out.push(mid);
  }
  return out;
}

function makePlanet(rng, system, index, depth) {
  const kind = rng.weighted(PLANET_TYPES);
  const rich = 0.7 + depth * 0.9; // deeper systems pay better and bite harder
  const planet = {
    id: system.id + '.' + index,
    name: planetName(system.name, index),
    type: kind.type,
    landable: kind.landable,
    size: rng.range(0.7, 1.5),
    seed: rng.int(1, 1e9),
    flavour: '',
    yieldData: 0,
    yieldSamples: 0,
    hazard: 0,
    hasVault: false,
    anomaly: null, // null | 'vault' | 'signal' | 'ruin' | 'cache'
    scanned: false,
    surveyed: false,
    scooped: false,
  };
  planet.flavour = PLANET_FLAVOUR[kind.type][rng.int(0, PLANET_FLAVOUR[kind.type].length - 1)];
  if (kind.landable) {
    planet.yieldData = Math.round(rng.range(6, 15) * rich);
    planet.yieldSamples = rng.int(0, 3) + (rng.chance(0.3 * rich) ? 1 : 0);
    planet.hazard = Math.min(0.62, rng.range(0.04, 0.3) + depth * 0.22);
    const roll = rng.next();
    if (roll < 0.13) planet.anomaly = 'signal';
    else if (roll < 0.23) planet.anomaly = 'ruin';
    else if (roll < 0.3) planet.anomaly = 'cache';
  }
  return planet;
}

export function generateSector(rng) {
  const cfg = CONFIG.sector;
  const usedNames = new Set(['Home Beacon']);
  let pts = scatterSystems(rng, cfg);
  pts = bridgeIslands(rng, cfg, pts);

  // Home Beacon sits at the western edge; depth is distance from it.
  pts.sort((a, b) => a.x - b.x);
  const homePoint = pts[0];
  const maxDepth = Math.max(...pts.map((p) => Math.hypot(p.x - homePoint.x, p.y - homePoint.y)));

  const systems = pts.map((p, i) => {
    const depth = Math.hypot(p.x - homePoint.x, p.y - homePoint.y) / maxDepth;
    const system = {
      id: 'sys' + i,
      name: i === 0 ? 'Home Beacon' : systemName(rng, usedNames),
      x: Math.round(p.x),
      y: Math.round(p.y),
      depth: Math.round(depth * 100) / 100,
      star: STAR_CLASSES[rng.int(0, STAR_CLASSES.length - 1)],
      isHome: i === 0,
      hasPort: i === 0,
      inNebula: false,
      visited: i === 0,
      scanned: i === 0,
      planets: [],
    };
    const count = system.isHome ? 2 : rng.int(0, 4) + (rng.chance(0.3) ? 1 : 0);
    for (let k = 0; k < count; k++) system.planets.push(makePlanet(rng, system, k, depth));
    if (!system.isHome && rng.chance(0.34) && !system.planets.some((pl) => pl.type === 'gasgiant')) {
      system.planets.push(makePlanet(rng, { id: system.id, name: system.name }, system.planets.length, depth));
      const giant = system.planets[system.planets.length - 1];
      giant.type = 'gasgiant'; giant.landable = false;
      giant.flavour = PLANET_FLAVOUR.gasgiant[rng.int(0, PLANET_FLAVOUR.gasgiant.length - 1)];
      giant.yieldData = 0; giant.yieldSamples = 0; giant.hazard = 0; giant.anomaly = null;
    }
    return system;
  });

  // Nebulae: soft ellipses; a system whose star sits inside one is "in the hush".
  const nebulae = [];
  for (let i = 0; i < cfg.nebulaCount; i++) {
    nebulae.push({
      x: rng.range(300, cfg.width - 300),
      y: rng.range(220, cfg.height - 220),
      rx: rng.range(240, 430),
      ry: rng.range(150, 280),
      hue: rng.pick(['#5b4b9e', '#2e6f8e', '#8e2e5a', '#2e8e6f', '#6f5a2e']),
    });
  }
  for (const s of systems) {
    s.inNebula = nebulae.some((n) => ((s.x - n.x) ** 2) / (n.rx ** 2) + ((s.y - n.y) ** 2) / (n.ry ** 2) <= 1);
  }

  // Starports: the systems nearest to a third and two thirds of the depth range.
  const byDepth = [...systems].filter((s) => !s.isHome).sort((a, b) => a.depth - b.depth);
  const portPicks = [0.3, 0.55, 0.8].map((f) => byDepth[Math.floor(f * (byDepth.length - 1))]);
  for (const s of new Set(portPicks)) s.hasPort = true;

  // Echo Vaults: one per deep system, on a landable world, never at a port.
  // If a seed grows too few deep systems, the floor relaxes until five hosts
  // exist — a sector that cannot be won is a bug, not a challenge.
  let deep = [];
  for (const floor of [cfg.vaultMinDepth, 0.44, 0.36, 0.28, 0.2]) {
    deep = rng.shuffle(systems.filter((s) => !s.isHome && !s.hasPort && s.depth >= floor && s.planets.some((p) => p.landable)));
    if (deep.length >= cfg.vaultCount) break;
  }
  const vaultSystems = [];
  for (const s of deep.slice(0, cfg.vaultCount)) {
    const host = rng.pick(s.planets.filter((p) => p.landable));
    host.hasVault = true;
    host.anomaly = 'vault';
    vaultSystems.push(s.id);
  }

  return { systems, nebulae, homeId: systems[0].id, vaultSystems };
}

export function systemById(sector, id) {
  return sector.systems.find((s) => s.id === id);
}
