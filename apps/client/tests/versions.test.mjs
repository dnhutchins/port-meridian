import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PLACES, ROOT, readVersions, bump } from '../../../scripts/bump-version.mjs';

// v22.11: the release checklist's version places (scripts/bump-version.mjs) all say the same version
test('versions: every place in the checklist says the same version', () => {
  const all = readVersions(), seen = new Set(all.flatMap(r => r.versions));
  for (const r of all) assert.ok(!r.versions.includes(null), `${r.file}: no version found`);
  assert.equal(seen.size, 1, all.map(r => `${r.file}: ${r.versions.join(', ')}`).join('\n'));
});

test('versions: the bump script changes every place, and only the version', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-bump-'));
  try {
    for (const f of new Set(PLACES.map(P => P.file))) { fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true }); fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f)); }
    const before = Object.fromEntries([...new Set(PLACES.map(P => P.file))].map(f => [f, fs.readFileSync(path.join(tmp, f), 'utf8')]));
    const old = readVersions(tmp)[0].versions[0];
    bump('99.123', tmp);
    for (const r of readVersions(tmp)) assert.deepEqual([...new Set(r.versions)], ['99.123'], r.file);
    bump(old, tmp);
    for (const [f, text] of Object.entries(before)) assert.equal(fs.readFileSync(path.join(tmp, f), 'utf8'), text, `${f} back as it was`);
    assert.throws(() => bump('22', tmp), /X\.Y/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
