// random.js — a small seeded random number generator (mulberry32) plus the
// helpers the rest of the game builds on. Everything in Far Chart is seeded:
// the same seed always grows the same sector, and the same seed plus the same
// captain's orders always plays out the same voyage.

export function makeRng(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  const next = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    /** float in [min, max) */
    range(min, max) { return min + next() * (max - min); },
    /** integer in [min, max] inclusive */
    int(min, max) { return min + Math.floor(next() * (max - min + 1)); },
    /** true with probability p */
    chance(p) { return next() < p; },
    pick(list) { return list[Math.floor(next() * list.length)]; },
    /** weighted pick from [{ w, ... }] entries */
    weighted(list) {
      let total = 0;
      for (const e of list) total += e.w;
      let roll = next() * total;
      for (const e of list) { roll -= e.w; if (roll <= 0) return e; }
      return list[list.length - 1];
    },
    shuffle(list) {
      const out = [...list];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}

/** A stable string hash (FNV-1a) so a text seed can drive the numeric rng. */
export function hashSeed(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
