// Far Chart — the hand-in program (Node 22, standard library only).
//
// The game itself is the static site under game/: no build step, no network,
// it opens in a browser as it stands. This program's whole job is to hand it
// in: copy game/ and screenshots/ beside this file into the output directory
// (/output in the grader, $MAKEFUN_OUTPUT_DIR anywhere else) and write the
// dossier the judge reads, using the kit's vendored library — unchanged, so
// the dossier it writes here is byte for byte the one the gate rebuilds.
//
// Run it locally before submitting:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// A refusal (a screenshot too heavy, a tree too big) exits 1 and says why.

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The gate's caps for this bounty, mirrored so a refusal here names the same
// numbers the scorer would: game/ within 993 entries and 48 MiB, screenshots
// at most 4 files of 256 KiB, dossier text capped at 160 KiB.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`main.ts: dossier written to ${join(out, 'dossier.json')}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: the dossier was refused: ${err.message}`);
  for (const line of localRefusals(out)) console.error(`  - ${line}`);
  process.exitCode = 1;
}

// A short local mirror of the gate's file rules, so a refusal is explained in
// full here rather than one cap at a time: it walks game/ counting entries
// and bytes, and checks each screenshot's size and signature. buildDossier
// remains the authority; this only explains.
function localRefusals(root: string): string[] {
  const found: string[] = [];
  const gameDir = join(root, 'game');
  let entries = 0;
  let bytes = 0;
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      entries++;
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) bytes += lstatSync(p).size;
      else found.push(`game/${e.name} is not a plain file or directory`);
    }
  };
  if (existsSync(gameDir)) walk(gameDir);
  else found.push('game/ is missing');
  if (entries > (caps.game_max_files ?? 993)) found.push(`game/ holds ${entries} entries (cap ${caps.game_max_files})`);
  if (bytes > (caps.game_max_bytes ?? 50331648)) found.push(`game/ totals ${bytes} bytes (cap ${caps.game_max_bytes})`);
  if (!existsSync(join(gameDir, 'index.html'))) found.push('game/index.html is missing');

  const shotsDir = join(root, 'screenshots');
  if (!existsSync(shotsDir)) {
    found.push('screenshots/ is missing');
  } else {
    const shots = readdirSync(shotsDir).filter((n) => !n.startsWith('.'));
    if (shots.length < 3 || shots.length > 4) found.push(`screenshots/ holds ${shots.length} images (3 to 4 wanted)`);
    for (const name of shots) {
      const size = lstatSync(join(shotsDir, name)).size;
      if (size > 262144) found.push(`screenshots/${name} is ${size} bytes (cap 262144)`);
    }
  }
  return found;
}
