// names.js — procedural names for the Hush Sector: star systems built from
// syllable pairs with a catalogue suffix, planets named for their system,
// and flavour lines for each kind of world. All original to this game.

const ONSETS = ['Vesh', 'Tel', 'Kor', 'An', 'Mir', 'Os', 'Ru', 'Bel', 'Tha', 'En', 'Cal', 'Dor', 'Is', 'Nu', 'Per', 'Sha', 'Vel', 'Wo', 'Ya', 'Zem'];
const CORES = ['a', 'e', 'i', 'o', 'u', 'ae', 'ia'];
const ENDINGS = ['ra', 'mis', 'thor', 'len', 'ka', 'ndor', 'ssa', 'vik', 'mere', 'th', 'lom', 'ris', 'da', 'quen', 'sol'];
const SUFFIXES = ['Prime', 'Minor', 'Major', 'the Pale', 'the Quiet', 'Verge', 'Reach', 'Fall', 'Rest', 'Gate'];

export function systemName(rng, used) {
  for (let tries = 0; tries < 60; tries++) {
    let name = rng.pick(ONSETS) + rng.pick(CORES) + rng.pick(ENDINGS);
    if (rng.chance(0.34)) name += ' ' + rng.pick(SUFFIXES);
    if (!used.has(name)) { used.add(name); return name; }
  }
  const name = 'Catalogue ' + rng.int(100, 999);
  used.add(name);
  return name;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V'];
export function planetName(system, index) {
  return system + ' ' + ROMAN[index % ROMAN.length];
}

// One-line survey flavour per planet type, picked by the planet's own seed.
export const PLANET_FLAVOUR = {
  ocean: [
    'A world-ocean under a pearl sky; the survey skiff comes back dripping and grinning.',
    'Warm shallows for a thousand kilometres, and something big moving under them.',
  ],
  jungle: [
    'Canopy three hundred metres deep. The air tastes of copper and rain.',
    'Everything here photosynthesises, including, briefly, the landing lights.',
  ],
  desert: [
    'Glass dunes that sing a half-tone lower when the wind crosses them.',
    'A dry sea of red sand, with stone sails of old wrecks standing in it.',
  ],
  ice: [
    'Blue ice to the horizon, creaking like a ship at anchor.',
    'The glaciers keep perfect fossils and imperfect secrets.',
  ],
  volcanic: [
    'New land being born in fire, an archipelago a week old.',
    'Ash falls upward near the caldera. Nobody aboard can explain it twice the same way.',
  ],
  crystal: [
    'Forests of resonant crystal; the whole valley hums when the star rises.',
    'The crystals grow in chords. The survey team hums back without meaning to.',
  ],
  barren: [
    'Honest rock, thin air, and a view worth the landing all by itself.',
    'Nothing lives here, which the crew finds restful for exactly one day.',
  ],
  shattered: [
    'A world that came apart politely, its pieces still holding formation.',
    'Canyons you could drop a station into, and a silence to match.',
  ],
  gasgiant: [
    'A banded giant with storms older than the Chart Office itself.',
    'Its upper winds run at four hundred kilometres an hour and smell of almonds.',
  ],
};

export const STAR_CLASSES = [
  { id: 'amber', label: 'amber dwarf', colour: '#f5b95f' },
  { id: 'white', label: 'white mainline', colour: '#eef2ff' },
  { id: 'blue', label: 'blue giant', colour: '#8fc3ff' },
  { id: 'red', label: 'red ember', colour: '#ff8a6b' },
  { id: 'violet', label: 'violet strange', colour: '#c9a2ff' },
];
