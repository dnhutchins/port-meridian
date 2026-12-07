import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore } from '../src/store.js';

test('profiles survive close/reopen in the active SQLite store and forced JSON fallback', async () => {
  for (const forceJson of [false, true]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-profile-'));
    try {
      let store = await openStore(dir, { forceJson });
      const token = forceJson ? 'd'.repeat(32) : 'e'.repeat(32);
      store.saveProfile(token, {
        name: 'Persisted Driver', cash: 4321,
        garage: [{ id: 'car-1', type: 'sport' }], stats: { races: 3, jobs: 7 }
      });
      store.close();
      store = await openStore(dir, { forceJson });
      const profile = store.getProfile(token);
      assert.equal(profile.name, 'Persisted Driver');
      assert.equal(profile.cash, 4321);
      assert.deepEqual(profile.garage, [{ id: 'car-1', type: 'sport' }]);
      assert.deepEqual(profile.stats, { races: 3, jobs: 7 });
      store.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});
