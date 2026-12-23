// Every place the release checklist (CLAUDE.md) keeps the game's version, and a bump of all of them (v22.11):
//   node scripts/bump-version.mjs 22.12        (or: npm run bump -- 22.12)
// It changes GAME_VERSION, VERSION, both package.json files and their lockfiles (0.X.Y), the Docker image tags, the
// version test, and README's title and image-tag row. The prose stays yours: the CHANGELOG entry, README's top
// paragraph and upgrade note, and CLAUDE.md's notes. GENERATOR_VERSION is bumped by hand, when the world changes.
// apps/client/tests/versions.test.mjs fails when any two places disagree.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
const tag = /port-meridian-client:v(\d+\.\d+)/g;
// each place: a file, and the pattern whose first group is the version (every match must agree); `json` for lockfiles
export const PLACES = [
  { file: 'packages/engine/src/index.js', re: /export const GAME_VERSION = '(\d+\.\d+)'/g },
  { file: 'VERSION', re: /^(\d+\.\d+)\s*$/g },
  { file: 'package.json', re: /^ {2}"version": "0\.(\d+\.\d+)"/gm },
  { file: 'apps/client/package.json', re: /^ {2}"version": "0\.(\d+\.\d+)"/gm },
  { file: 'package-lock.json', json: true },
  { file: 'apps/client/package-lock.json', json: true },
  { file: '.env.docker.example', re: tag },
  { file: 'scripts/build-docker.sh', re: tag },
  { file: 'scripts/run-docker.sh', re: tag },
  { file: 'apps/client/tests/world-scale.test.mjs', re: /assert\.equal\(GAME_VERSION, '(\d+\.\d+)'\)/g },
  { file: 'README.md', re: /^# Port Meridian v(\d+\.\d+)$/gm },
  { file: 'README.md', re: /`port-meridian-client:v(\d+\.\d+)`/g }
];
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const lockVersions = d => [d.version, d.packages && d.packages[''] && d.packages[''].version].map(v => /^0\.(\d+\.\d+)$/.exec(v || '')?.[1] ?? null);

// what each place says now: [{ file, versions: [...] }] (a place with no match says [null])
export function readVersions(root = ROOT) {
  return PLACES.map(P => {
    const text = fs.readFileSync(path.join(root, P.file), 'utf8');
    const versions = P.json ? lockVersions(JSON.parse(text)) : [...text.matchAll(P.re)].map(m => m[1]);
    return { file: P.file, versions: versions.length ? versions : [null] };
  });
}

export function bump(v, root = ROOT) {
  if (!/^\d+\.\d+$/.test(v)) throw new Error(`a version is X.Y (got "${v}")`);
  for (const P of PLACES) {
    const f = path.join(root, P.file);
    let text = fs.readFileSync(f, 'utf8');
    if (P.json) {
      const d = JSON.parse(text); d.version = '0.' + v; if (d.packages && d.packages['']) d.packages[''].version = '0.' + v;
      text = JSON.stringify(d, null, 2) + '\n';
    } else {
      let n = 0;
      text = text.replace(P.re, (m, old) => { n++; return m.replace(old, v); });
      if (!n) throw new Error(`${P.file}: the version wasn't found (${P.re})`);
    }
    fs.writeFileSync(f, text);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const v = process.argv[2];
  if (!v) { console.log(readVersions().map(r => `${r.versions.join(', ').padEnd(12)} ${r.file}`).join('\n')); process.exit(0); }
  bump(v);
  console.log(`Version ${v} written to ${new Set(PLACES.map(P => P.file)).size} files. Still yours: the CHANGELOG entry, README's top paragraph and upgrade note, CLAUDE.md's notes.`);
}
