// Persistence: player profiles (cash, garage, stats) and the per-seed Blackout campaign.
// Uses Node's built-in SQLite when available; falls back to a JSON file.
import fs from 'node:fs';
import path from 'node:path';

const TOKEN_RE = /^[a-f0-9]{24,64}$/;
export const validToken = t => typeof t === 'string' && TOKEN_RE.test(t);

export async function openStore(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch { /* reported below */ }
  try {
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(path.join(dir, 'port-meridian.sqlite'));
    db.exec(`PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS profiles(token TEXT PRIMARY KEY, name TEXT, cash INTEGER, garage TEXT, stats TEXT, updated INTEGER);
      CREATE TABLE IF NOT EXISTS campaigns(seed TEXT PRIMARY KEY, state TEXT NOT NULL, updated INTEGER);`);   // (the old scores and ghosts tables, if present, are simply no longer read)
    const getP = db.prepare('SELECT name, cash, garage, stats FROM profiles WHERE token = ?');
    const putP = db.prepare(`INSERT INTO profiles(token, name, cash, garage, stats, updated) VALUES(?,?,?,?,?,?)
      ON CONFLICT(token) DO UPDATE SET name=excluded.name, cash=excluded.cash, garage=excluded.garage, stats=excluded.stats, updated=excluded.updated`);
    const getC = db.prepare('SELECT state FROM campaigns WHERE seed = ?');
    const putC = db.prepare('INSERT INTO campaigns(seed, state, updated) VALUES(?,?,?) ON CONFLICT(seed) DO UPDATE SET state=excluded.state, updated=excluded.updated');
    return {
      kind: 'sqlite',
      getProfile(token) {
        const r = getP.get(token); if (!r) return null;
        return { name: r.name, cash: r.cash | 0, garage: JSON.parse(r.garage || '[]'), stats: JSON.parse(r.stats || '{}') };
      },
      saveProfile(token, p) { putP.run(token, p.name, Math.max(0, p.cash | 0), JSON.stringify(p.garage || []), JSON.stringify(p.stats || {}), Date.now()); },
      getCampaign(seed) { const r = getC.get(seed); try { return r ? JSON.parse(r.state) : null; } catch { return null; } },
      saveCampaign(seed, state) { putC.run(seed, JSON.stringify(state), Date.now()); },
      close() { try { db.close(); } catch { /* ignore */ } }
    };
  } catch (error) {
    console.warn(`[store] SQLite unavailable (${error.message}); using JSON file storage.`);
  }
  const file = path.join(dir, 'port-meridian.json');
  let data = { profiles: {}, campaigns: {} };
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* new file */ }
  data.campaigns ||= {};
  let timer = null;
  const flush = () => { timer = null; try { fs.writeFileSync(file + '.tmp', JSON.stringify(data)); fs.renameSync(file + '.tmp', file); } catch (e) { console.warn('[store] write failed', e.message); } };
  const later = () => { if (!timer) timer = setTimeout(flush, 2000); };
  return {
    kind: 'json',
    getProfile(token) { return data.profiles[token] ? structuredClone(data.profiles[token]) : null; },
    saveProfile(token, p) { data.profiles[token] = { name: p.name, cash: p.cash | 0, garage: p.garage || [], stats: p.stats || {} }; later(); },
    getCampaign(seed) { return data.campaigns[seed] ? structuredClone(data.campaigns[seed]) : null; },
    saveCampaign(seed, state) { data.campaigns[seed] = structuredClone(state); later(); },
    close() { if (timer) { clearTimeout(timer); flush(); } }
  };
}
