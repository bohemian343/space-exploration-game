// events.js — the Far Chart event deck: encounters that interrupt a jump, a
// survey or a scoop, each with two or three captain's choices. An event only
// describes itself and what its choices do; game.js decides when one fires
// and supplies the helpers (H) that change the ship, so the deck stays pure
// data plus small functions and can be tested on its own.
//
// H = { gainData, gainSamples, gainFuel, damageHull, repairHull, burnFuel, vaultHint }
// Each helper applies its change and returns the amount as a string, ready to
// sit inside a sentence ("${H.gainData(9)} data banked").
// Every apply() returns the sentence the log will carry.

export const EVENTS = [
  {
    id: 'derelict',
    title: 'The Derelict',
    where: ['jump', 'survey'],
    minDepth: 0.15,
    text: (c) => `A freighter hangs dead in the dark near ${c.system.name}, her beacon still politely blinking. No crew signals. Her hold doors are shut, not sealed.`,
    options: [
      { label: 'Board her and strip the hold', hint: 'Samples, maybe. Teeth, maybe.',
        apply: (s, rng, H) => rng.chance(0.68)
          ? `The hold gives up ${H.gainSamples(rng.int(2, 4))} samples of pre-Hush cargo, untouched and faintly warm.`
          : `Something in the hold objected to salvage. The hull takes ${H.damageHull(rng.int(5, 11))} damage before the crew seals the door.` },
      { label: 'Copy her charts and logs', hint: 'Safe data.',
        apply: (s, rng, H) => `Her charts cover systems the Office never admitted existed: ${H.gainData(rng.int(10, 18))} data banked.` },
      { label: 'Leave her to her blinking', hint: 'Nothing ventured.',
        apply: () => 'The crew watches her light shrink astern. Some silences are cargo too.' },
    ],
  },
  {
    id: 'choir-signal',
    title: 'A Signal in the Hush',
    where: ['survey'],
    minDepth: 0.3,
    text: () => 'The anomaly resolves into a signal: a slow chord, repeating every ninety seconds, in a key no instrument aboard can name. It is not getting louder. It is getting nearer.',
    options: [
      { label: 'Answer it in kind', hint: 'The brave, possibly foolish, option.',
        apply: (s, rng, H) => rng.chance(0.5)
          ? `The chord resolves into coordinates and gratitude: ${H.vaultHint()}`
          : `The chord stops mid-note. Every loose object aboard hums for an hour. ${H.gainData(8)} data from the recordings, and a new respect for silence.` },
      { label: 'Record it, thoroughly', hint: 'Data, and no reply.',
        apply: (s, rng, H) => `Ninety seconds at a time, the choir is transcribed: ${H.gainData(rng.int(12, 20))} data for the Office's puzzlers.` },
      { label: 'Cut the receiver', hint: 'Some songs are hooks.',
        apply: () => 'The receiver dies mid-chord. The bridge is very quiet for the rest of the watch, and nobody minds.' },
    ],
  },
  {
    id: 'flare',
    title: 'Solar Flare Front',
    where: ['jump'],
    minDepth: 0.25,
    text: (c) => `${c.system.name}'s star throws a flare across the jump lane — a wall of charged weather with your name filed under "traffic".`,
    options: [
      { label: 'Ride it out behind the shields', hint: 'Hull takes the argument.',
        apply: (s, rng, H) => `The ship rides the front like a bad road: ${H.damageHull(rng.int(6, 13))} hull damage, and every compass aboard now points at the cook.` },
      { label: 'Burn wide around it', hint: 'Costs 8 extra fuel.',
        apply: (s, rng, H) => s.ship.fuel >= 8
          ? `A long, thirsty detour: ${H.burnFuel(8)}. The flare passes behind you, applauding in static.`
          : 'There is not the fuel to go around. The shields take it instead, and hold — barely.' },
      { label: 'Surf the front', hint: 'Arrive early, if you arrive.',
        apply: (s, rng, H) => rng.chance(0.55)
          ? `The Second Lantern rides the flare like a sail. The jump lands a cycle early and ${H.gainData(6)} data of storm telemetry is pure profit.`
          : `The surf breaks. ${H.damageHull(rng.int(8, 15))} hull damage, and the ship arrives smelling of ozone and regret.` },
    ],
  },
  {
    id: 'leviathan',
    title: 'The Long Swimmer',
    where: ['jump'],
    minDepth: 0.35,
    text: () => 'It crosses the lane at a distance the sensors refuse to commit to: a creature longer than the ship, swimming the vacuum in slow, certain strokes, trailing a wake of cold light.',
    options: [
      { label: 'Match its course a while', hint: 'It may be going somewhere.',
        apply: (s, rng, H) => rng.chance(0.6)
          ? `It ignores you the way weather ignores a house — and its course, followed an hour, bends toward something old: ${H.vaultHint()}`
          : `It swims on, unhurried, into the dark it owns. The crew works quietly for a day. ${H.gainData(rng.int(6, 12))} data from the sensor tapes.` },
      { label: 'Observe from a respectful distance', hint: 'Data, safely.',
        apply: (s, rng, H) => `An hour of telescopes and held breath: ${H.gainData(rng.int(9, 16))} data, and a drawing in the log nobody will sign.` },
      { label: 'Give it the whole lane', hint: 'Costs 5 fuel to detour.',
        apply: (s, rng, H) => `You detour wide — ${H.burnFuel(5)}. Whatever it is, it has the right of way by mass and by manners.` },
    ],
  },
  {
    id: 'trader',
    title: 'The Pedlar of Lamps',
    where: ['jump', 'survey'],
    minDepth: 0,
    maxDepth: 0.75,
    text: () => 'A gilded barge matches speed and opens a channel. Its captain sells lamp oil, star maps, and "fuel, darling, at a price you will describe as fair by Thursday."',
    options: [
      { label: 'Sell samples (3) for data', hint: 'Needs 3 samples aboard.',
        apply: (s, rng, H) => {
          if (s.ship.samples < 3) return 'Your hold cannot cover the trade. She waves a manicured hand and wishes you "inventory".';
          H.gainSamples(-3);
          return `She pays over the odds for pre-Hush cargo: ${H.gainData(26)} data, and the samples leave with a little bow.`;
        } },
      { label: 'Buy fuel: 10 data for 22 fuel', hint: 'Needs 10 data.',
        apply: (s, rng, H) => {
          if (s.ship.data < 10) return 'Your data account is too thin. She tuts in three languages and closes the channel.';
          H.gainData(-10);
          return `Her tenders measure it to the drop: ${H.gainFuel(22)} fuel in the tanks. "Fair," she says. "By Thursday."`;
        } },
      { label: 'Trade stories instead', hint: 'Costs nothing. Worth something.',
        apply: (s, rng, H) => `An hour of stories across the channel. Hers are better, but yours are true: ${H.gainData(rng.int(5, 9))} data of pedlar's geography.` },
    ],
  },
  {
    id: 'battlefield',
    title: 'The Quiet Battlefield',
    where: ['survey'],
    minDepth: 0.4,
    text: (c) => `Above ${c.planet.name}, two fleets that finished their argument long ago still hold their formations. The wreckage is rich, cold, and — the gunnery officer notes — not all of it is off.`,
    options: [
      { label: 'Salvage the wrecks', hint: 'Rich samples; live risks.',
        apply: (s, rng, H) => rng.chance(0.6)
          ? `Careful work among the dead fleets: ${H.gainSamples(rng.int(3, 5))} samples of alloy and memory cores.`
          : `A defence grid wakes up annoyed. ${H.damageHull(rng.int(7, 14))} hull damage before the crew talks it back to sleep.` },
      { label: 'Record the field for the Office', hint: 'Data, and a clean conscience.',
        apply: (s, rng, H) => `A full survey of the silent fleets: ${H.gainData(rng.int(13, 21))} data. The Office will name a reading room after somebody.` },
    ],
  },
  {
    id: 'fever-bloom',
    title: 'The Fever Bloom',
    where: ['survey'],
    minDepth: 0.1,
    text: (c) => `The survey team on ${c.planet.name} finds a meadow of flowers that open as they approach and close as they pass, keeping time with their heartbeats. The samples are already glowing faintly.`,
    options: [
      { label: 'Take cuttings, carefully', hint: 'Samples; a chance of fever.',
        apply: (s, rng, H) => rng.chance(0.62)
          ? `Cuttings banked in cold storage: ${H.gainSamples(rng.int(2, 4))} samples, already worth a paper each.`
          : `The fever gets into the air cyclers. Two days of shivering and strange dreams: the ship's systems take ${H.damageHull(rng.int(4, 8))} damage in knocked-about repairs.` },
      { label: 'Photograph and withdraw', hint: 'Data, no touching.',
        apply: (s, rng, H) => `The meadow performs for the cameras as the skiff lifts: ${H.gainData(rng.int(8, 14))} data, and one perfect plate for the cover of the report.` },
    ],
  },
  {
    id: 'monolith',
    title: 'The Mirror Monolith',
    where: ['survey'],
    minDepth: 0.45,
    text: (c) => `On ${c.planet.name} stands a slab of black mirror, warm to the touch, showing the survey team their own faces a half-second out of step.`,
    options: [
      { label: 'Press a palm to the mirror', hint: 'It has been waiting.',
        apply: (s, rng, H) => rng.chance(0.5)
          ? `For one second the mirror shows a chart of the whole sector, vaults and all: ${H.vaultHint()}`
          : `The mirror shows the ship, older, with a different name, burning politely. The team withdraws at a run. ${H.gainData(10)} data, once their hands stop shaking.` },
      { label: 'Survey it from a tripod\'s distance', hint: 'Data, safely.',
        apply: (s, rng, H) => `Measurements, spectra, and one photograph nobody can develop twice the same: ${H.gainData(rng.int(11, 17))} data.` },
      { label: 'Leave it a wide berth', hint: 'Wisdom, probably.',
        apply: () => 'The monolith keeps its own counsel. So, this once, do you.' },
    ],
  },
  {
    id: 'stowaway',
    title: 'The Passenger',
    where: ['jump'],
    minDepth: 0.2,
    text: () => 'Engineering reports a machine in the aft crawlway that nobody loaded: a brass beetle the size of a dog, folding and unfolding a map of somewhere. It has been riding with you for days, improving the plumbing.',
    options: [
      { label: 'Let it stay', hint: 'It pays rent in repairs.',
        apply: (s, rng, H) => {
          if (rng.chance(0.6)) return `The beetle adopts the ship. Pipes stop knocking, valves seal themselves: ${H.repairHull(rng.int(4, 9))} points of hull quietly patched.`;
          H.gainSamples(-2);
          return 'The beetle adopts the ship — and rearranges it. Two sample crates are folded into origami, and there is now a door where no door was.';
        } },
      { label: 'Ask it about the map', hint: 'It unfolds the map wider.',
        apply: (s, rng, H) => `The map is of the sector, annotated in a hand like frost: ${H.vaultHint()}` },
      { label: 'Vent it at the next dark stretch', hint: 'Lose nothing but a mystery.',
        apply: () => 'It rides the venting out on a cushion of air, unfolds wings you had not seen, and files a complaint with the dark in perfect formation flying.' },
    ],
  },
  {
    id: 'gravity-ghost',
    title: 'The Gravity Ghost',
    where: ['jump'],
    minDepth: 0.5,
    text: () => 'Halfway down the lane the ship falls a little sideways into a gravity well that no chart admits to. Something down there is heavy, patient, and not on any manifest.',
    options: [
      { label: 'Sound it with the gravimeter', hint: 'Data from the edge.',
        apply: (s, rng, H) => `An hour of careful sounding at the well's lip: ${H.gainData(rng.int(12, 19))} data, and a new blank space on the chart labelled, in pencil, NO.` },
      { label: 'Full burn out of the well', hint: 'Costs 9 fuel.',
        apply: (s, rng, H) => `The engines complain in harmony: ${H.burnFuel(9)} and the well lets go like a hand deciding not to wave.` },
      { label: 'Let it swing you around', hint: 'Free speed, real strain.',
        apply: (s, rng, H) => rng.chance(0.5)
          ? 'The slingshot lands perfectly: the jump completes on the ghost\'s generosity and the tanks stay shut.'
          : `The swing is rougher than the brochure: ${H.damageHull(rng.int(6, 12))} hull damage in strained frames and loosened rivets.` },
    ],
  },
  {
    id: 'comet-scoop',
    title: 'The Comet Swarm',
    where: ['scoop'],
    minDepth: 0,
    text: (c) => `A train of comets crosses the scoop lane at ${c.planet.name}, tails streaming volatiles — a river of fuel, running fast and full of gravel.`,
    options: [
      { label: 'Scoop from the heart of the swarm', hint: 'Double yield; the gravel is real.',
        apply: (s, rng, H) => rng.chance(0.55)
          ? `The scoops drink deep: ${H.gainFuel(rng.int(14, 22))} extra fuel beyond the giant's own.`
          : `Gravel, as advertised. ${H.damageHull(rng.int(5, 10))} hull damage, though the tanks still come up ${H.gainFuel(8)} fuel heavier.` },
      { label: 'Skim the tail only', hint: 'A modest, safe top-up.',
        apply: (s, rng, H) => `A cautious pass along the tail: ${H.gainFuel(rng.int(5, 10))} extra fuel and not a scratch worth logging.` },
    ],
  },
  {
    id: 'bell',
    title: 'The Quiet Bell',
    where: ['survey'],
    minDepth: 0.55,
    text: (c) => `Buried under ${c.planet.name}'s regolith, the survey drills strike something hollow that answers with a single low note, like a bell under the sea. It is not a vault. It is the vaults' little sibling: a marker.`,
    options: [
      { label: 'Triangulate the marker', hint: 'It points at its family.',
        apply: (s, rng, H) => `The note, measured twice, is a direction: ${H.vaultHint()}` },
      { label: 'Excavate and record it whole', hint: 'Data, and a souvenir.',
        apply: (s, rng, H) => `The marker comes up singing faintly in its crate: ${H.gainData(rng.int(14, 22))} data, and the crew take turns listening at the lid.` },
    ],
  },
];

export function eventsFor(where, depth) {
  return EVENTS.filter((e) => e.where.includes(where)
    && depth >= (e.minDepth ?? 0)
    && depth <= (e.maxDepth ?? 1));
}
