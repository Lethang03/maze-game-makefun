// Lanterndeep hand-in program (Node 22+, standard library only).
//
// The game itself is the static site under game/ — plain HTML, CSS and ES modules
// that a desktop browser plays offline with no network request. This program is the
// courier: it copies game/ and screenshots/ beside this file into the output folder
// (/output in the grader, MAKEFUN_OUTPUT_DIR elsewhere) and writes dossier.json there
// with buildDossier from the kit's vendored library, unchanged.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play locally: node serve.ts   then open the printed localhost address.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps for this competition, mirrored so a local run refuses exactly
// what the gate would refuse: at most 4 screenshots of 256 KiB, a game/ tree of at
// most 993 entries and 48 MiB, paths under 1000 bytes, and a 160 KiB dossier text.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyEntry(): void {
  mkdirSync(out, { recursive: true });
  cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  if (existsSync(join(here, 'screenshots'))) {
    cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  }
}

function writeDossier(): void {
  try {
    writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
    console.log(`Lanterndeep: game/, screenshots/ and dossier.json written to ${out}`);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`Lanterndeep: no dossier.json written — buildDossier refused this entry: ${err.message}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

copyEntry();
writeDossier();
