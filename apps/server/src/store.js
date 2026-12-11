// Persistence: player profiles (cash, garage, stats) and per-seed leaderboards.
// Uses Node's built-in SQLite when available; falls back to a JSON file.
import fs from 'node:fs';
import path from 'node:path';

const TOKEN_RE = /^[a-f0-9]{24,64}$/;
export const validToken = t => typeof t === 'string' && TOKEN_RE.test(t);

function rankRows(rows, limit) {
  const boards = {};
  for (const r of rows) (boards[r.board] ||= []).push(r);
  const out = {};
  for (const [board, list] of Object.entries(boards)) {
    list.sort((a, b) => a.better === 'max' ? b.value - a.value : a.value - b.value);
    out[board] = list.slice(0, limit).map(r => ({ name: r.name, value: r.value, better: r.better }));
  }
  return out;
}

export async function openStore(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch { /* reported below */ }
  try {
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(path.join(dir, 'port-meridian.sqlite'));
    db.exec(`PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS profiles(token TEXT PRIMARY KEY, name TEXT, cash INTEGER, garage TEXT, stats TEXT, updated INTEGER);
      CREATE TABLE IF NOT EXISTS scores(seed TEXT, board TEXT, token TEXT, name TEXT, value REAL, better TEXT, ts INTEGER, PRIMARY KEY(seed, board, token));
      CREATE TABLE IF NOT EXISTS ghosts(seed TEXT, race INTEGER, name TEXT, time REAL, data TEXT, ts INTEGER, PRIMARY KEY(seed, race));
      CREATE TABLE IF NOT EXISTS campaigns(seed TEXT PRIMARY KEY, state TEXT NOT NULL, updated INTEGER);`);
    const getP = db.prepare('SELECT name, cash, garage, stats FROM profiles WHERE token = ?');
    const putP = db.prepare(`INSERT INTO profiles(token, name, cash, garage, stats, updated) VALUES(?,?,?,?,?,?)
      ON CONFLICT(token) DO UPDATE SET name=excluded.name, cash=excluded.cash, garage=excluded.garage, stats=excluded.stats, updated=excluded.updated`);
    const putS = db.prepare(`INSERT INTO scores(seed, board, token, name, value, better, ts) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(seed, board, token) DO UPDATE SET name=excluded.name, ts=excluded.ts,
      value=CASE WHEN (excluded.better='max' AND excluded.value>scores.value) OR (excluded.better='min' AND excluded.value<scores.value) THEN excluded.value ELSE scores.value END`);
    const allS = db.prepare('SELECT board, name, value, better FROM scores WHERE seed = ?');
    const getG = db.prepare('SELECT name, time, data FROM ghosts WHERE seed = ? AND race = ?');
    const getC = db.prepare('SELECT state FROM campaigns WHERE seed = ?');
    const putC = db.prepare('INSERT INTO campaigns(seed, state, updated) VALUES(?,?,?) ON CONFLICT(seed) DO UPDATE SET state=excluded.state, updated=excluded.updated');
    const putG = db.prepare(`INSERT INTO ghosts(seed, race, name, time, data, ts) VALUES(?,?,?,?,?,?)
      ON CONFLICT(seed, race) DO UPDATE SET name=excluded.name, time=excluded.time, data=excluded.data, ts=excluded.ts WHERE excluded.time < ghosts.time`);
    return {
      kind: 'sqlite',
      getProfile(token) {
        const r = getP.get(token); if (!r) return null;
        return { name: r.name, cash: r.cash | 0, garage: JSON.parse(r.garage || '[]'), stats: JSON.parse(r.stats || '{}') };
      },
      saveProfile(token, p) { putP.run(token, p.name, Math.max(0, p.cash | 0), JSON.stringify(p.garage || []), JSON.stringify(p.stats || {}), Date.now()); },
      submitScore(seed, board, token, name, value, better) { putS.run(seed, board, token, name, value, better, Date.now()); },
      topScores(seed, limit = 5) { return rankRows(allS.all(seed), limit); },
      saveGhost(seed, race, name, time, data) { putG.run(seed, race, name, time, JSON.stringify(data), Date.now()); },
      getGhost(seed, race) { const r = getG.get(seed, race); return r ? { name: r.name, time: r.time, data: JSON.parse(r.data) } : null; },
      getCampaign(seed) { const r = getC.get(seed); return r ? JSON.parse(r.state) : null; },
      saveCampaign(seed, state) { putC.run(seed, JSON.stringify(state), Date.now()); },
      close() { try { db.close(); } catch { /* ignore */ } }
    };
  } catch (error) {
    console.warn(`[store] SQLite unavailable (${error.message}); using JSON file storage.`);
  }
  const file = path.join(dir, 'port-meridian.json');
  let data = { profiles: {}, scores: [], ghosts: {}, campaigns: {} };
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* new file */ }
  data.campaigns ||= {};
  let timer = null;
  const flush = () => { timer = null; try { fs.writeFileSync(file + '.tmp', JSON.stringify(data)); fs.renameSync(file + '.tmp', file); } catch (e) { console.warn('[store] write failed', e.message); } };
  const later = () => { if (!timer) timer = setTimeout(flush, 2000); };
  return {
    kind: 'json',
    getProfile(token) { return data.profiles[token] ? structuredClone(data.profiles[token]) : null; },
    saveProfile(token, p) { data.profiles[token] = { name: p.name, cash: p.cash | 0, garage: p.garage || [], stats: p.stats || {} }; later(); },
    submitScore(seed, board, token, name, value, better) {
      const old = data.scores.find(s => s.seed === seed && s.board === board && s.token === token);
      if (!old) data.scores.push({ seed, board, token, name, value, better });
      else { old.name = name; if (better === 'max' ? value > old.value : value < old.value) old.value = value; }
      later();
    },
    topScores(seed, limit = 5) { return rankRows(data.scores.filter(s => s.seed === seed), limit); },
    saveGhost(seed, race, name, time, d) { data.ghosts ||= {}; const k = `${seed}|${race}`, old = data.ghosts[k]; if (!old || time < old.time) { data.ghosts[k] = { name, time, data: d }; later(); } },
    getGhost(seed, race) { return data.ghosts?.[`${seed}|${race}`] || null; },
    getCampaign(seed) { return data.campaigns[seed] ? structuredClone(data.campaigns[seed]) : null; },
    saveCampaign(seed, state) { data.campaigns[seed] = structuredClone(state); later(); },
    close() { if (timer) { clearTimeout(timer); flush(); } }
  };
}
