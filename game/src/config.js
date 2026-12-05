// config.js — every tuning number of Far Chart in one place: the sector's
// size, the ship's stores, what actions cost, what the ports charge and how
// the final score is reckoned. The rules in game.js read these and nothing
// else, so balancing the voyage means editing this file alone.

export const CONFIG = {
  sector: {
    width: 2600,
    height: 1800,
    systemCount: 46,
    minSeparation: 130,
    linkRange: 345,        // systems closer than this can always be jumped between
    nebulaCount: 5,
    portCount: 3,          // starports besides Home Beacon
    vaultCount: 5,         // Echo Vaults to recover for the win
    vaultMinDepth: 0.52,   // vaults only hide this deep or deeper
  },
  ship: {
    fuelStart: 92,
    fuelMax: 110,
    hullStart: 100,
    hullMax: 100,
    dataStart: 12,
    jumpRange: 330,        // base jump range in sector units
    sensorRange: 470,      // systems this close show as detected blips
    fuelPerUnit: 1 / 26,   // jump fuel cost per sector unit travelled
    burnHullCost: 10,      // emergency burn: hull traded for fuel
    burnFuelGain: 9,
  },
  actions: {
    scanCycles: 1,
    surveyFuel: 2,         // descent and ascent
    surveyCycles: 1,
    scoopCycles: 1,
    scoopFuel: [16, 26],   // gas-giant scoop yield range
    scoopRisk: 0.22,       // chance the scoop tears at the hull
    scoopDamage: [4, 10],
  },
  ports: {
    fuelPerData: 0.22,     // data charged per unit of fuel
    repairPerData: 0.55,   // data charged per point of hull
  },
  // One purchase each; bought with Data at any port. Effects live in game.js.
  upgrades: [
    { id: 'engine', name: 'Ionspike Engine', cost: 55, blurb: 'Jump range +30% and jumps burn a fifth less fuel.' },
    { id: 'tanks', name: 'Deepwell Tanks', cost: 45, blurb: 'Fuel capacity +45.' },
    { id: 'scanner', name: 'Long Choir Scanner', cost: 50, blurb: 'Sensor range +60%; orbit scans name a planet\'s anomaly outright.' },
    { id: 'plating', name: 'Aegis Plating', cost: 50, blurb: 'Hull capacity +30 and all damage taken is halved, rounded down.' },
    { id: 'rig', name: 'Survey Rig', cost: 40, blurb: 'Surveys cost no fuel and yield half again as much.' },
  ],
  score: {
    perData: 1,
    perSample: 4,
    perVault: 150,
    perCharted: 6,
    winBase: 400,
    winPerFuel: 2,
    winPerHull: 2,
    winPerCycle: -3,
  },
  travelEventChance: 0.16, // base chance a jump is interrupted by an event
};
