import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore } from '../src/store.js';

test('campaign state persists independently by world seed', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'port-meridian-campaign-'));
  const store = await openStore(dir);
  try {
    const first = { campaign: { seed: 'one', step: 'trace-regional-feeder' }, power: { revision: 1 } };
    const second = { campaign: { seed: 'two', step: 'restore-civic-relay' }, power: { revision: 0 } };
    store.saveCampaign('one', first);
    store.saveCampaign('two', second);
    assert.deepEqual(store.getCampaign('one'), first);
    assert.deepEqual(store.getCampaign('two'), second);
    assert.equal(store.getCampaign('missing'), null);
  } finally {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
