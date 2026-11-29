// Rooftop Rumble — entry program (Node 22, standard library only).
// Copies game/ and screenshots/ from beside this file to /output and writes
// /output/dossier.json, a summary of the game for the judge.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

function walk(dir: string, base: string): { path: string; bytes: number; sha256: string }[] {
  const found: { path: string; bytes: number; sha256: string }[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = join(dir, e.name);
    const rel = base ? base + '/' + e.name : e.name;
    if (e.isDirectory()) found.push(...walk(p, rel));
    else if (e.isFile()) {
      const data = readFileSync(p);
      found.push({ path: rel, bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') });
    }
  }
  return found;
}

const gameFiles = walk(join(here, 'game'), 'game');
const shots = existsSync(join(here, 'screenshots'))
  ? readdirSync(join(here, 'screenshots')).filter((n) => !n.startsWith('.')).sort()
  : [];
const shotFiles = shots.map((n) => {
  const p = join(here, 'screenshots', n);
  const data = readFileSync(p);
  return { path: 'screenshots/' + n, bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') };
});

const dossier = {
  schema: 'rooftop-rumble/dossier/v1',
  title: 'Rooftop Rumble',
  kind: 'two-player fighting game',
  description:
    'An original 2-player fighting game: Volt (cyan) vs Ember (orange) duel on a city rooftop at dusk. ' +
    'Best of 3 rounds, 60-second timer, health bars, meter bars, round pips. Moves with different ranges: ' +
    'punch (short, fast), kick (longer, slower), and a long-range energy-blast special that costs 30 meter. ' +
    'Blocking, jumping, knockback, hit-stop, particles, damage numbers, K.O. and TIME UP round ends, and a ' +
    'match-winner screen with rematch. All art is drawn in code and all sound is synthesised with WebAudio; ' +
    'no network requests and no external files.',
  controls: {
    player1: 'A/D move, W jump, S block, F punch, G kick, H special',
    player2: 'Arrow keys move/jump/block, comma punch, period kick, slash special',
  },
  howToPlay:
    'Open game/index.html in a desktop browser (or serve game/ with any static server). Press Enter or click to start. ' +
    'First fighter to win 2 rounds wins the match. Press R or Enter after a match for a rematch. ' +
    '?demo=1 runs both fighters on AI (attract mode).',
  files: { game: gameFiles, screenshots: shotFiles },
  totals: {
    gameFiles: gameFiles.length,
    gameBytes: gameFiles.reduce((s, f) => s + f.bytes, 0),
    screenshots: shotFiles.length,
  },
};
writeFileSync(join(out, 'dossier.json'), JSON.stringify(dossier, null, 2) + '\n');
console.log(`wrote ${join(out, 'dossier.json')}: ${gameFiles.length} game files, ${shotFiles.length} screenshots`);
