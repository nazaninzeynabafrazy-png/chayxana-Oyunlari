// Çayxana Oyunları - online league server.
// 4 leagues (weekly, monthly, seasonal, yearly), groups of 20 players.
// Duel games: win 3, draw 1, loss 0. Score games: rank points (1st = 20 ... 20th = 1).
// Total = all points added. Players have a nickname only (no password, no email).

const TYPES = ['weekly', 'monthly', 'seasonal', 'yearly'];
const GROUP_SIZE = 20;
const MAX_DUELS = 200; // per player per period (anti-spam)
let ready = false;

function isoWeek(d) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const w = Math.ceil(((t - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return y + '-W' + String(w).padStart(2, '0');
}
function periodKey(type, d) {
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
  if (type === 'weekly') return isoWeek(d);
  if (type === 'monthly') return y + '-' + String(m).padStart(2, '0');
  if (type === 'seasonal') return y + '-Q' + Math.ceil(m / 3);
  return String(y);
}

async function init(env) {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS players (pid TEXT PRIMARY KEY, nick TEXT NOT NULL UNIQUE COLLATE NOCASE, created INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS members (type TEXT, period TEXT, grp INTEGER, pid TEXT, PRIMARY KEY (type, period, pid))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS duel (type TEXT, period TEXT, pid TEXT, pts INTEGER DEFAULT 0, played INTEGER DEFAULT 0, PRIMARY KEY (type, period, pid))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS best (type TEXT, period TEXT, pid TEXT, game TEXT, val REAL, PRIMARY KEY (type, period, pid, game))')
  ]);
  ready = true;
}

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store'
    }
  });
}

const okPid = s => typeof s === 'string' && /^[A-Za-z0-9]{16,64}$/.test(s);
const okNick = s => typeof s === 'string' && /^[\p{L}\p{N}_ -]{3,16}$/u.test(s.trim());
const okGame = s => typeof s === 'string' && /^[a-z0-9_-]{1,24}$/i.test(s);

async function ensureMember(env, type, period, pid) {
  const have = await env.DB.prepare('SELECT grp FROM members WHERE type=? AND period=? AND pid=?').bind(type, period, pid).first();
  if (have) return have.grp;
  const free = await env.DB.prepare(
    'SELECT grp, COUNT(*) c FROM members WHERE type=? AND period=? GROUP BY grp HAVING c < ? ORDER BY grp LIMIT 1'
  ).bind(type, period, GROUP_SIZE).first();
  let grp;
  if (free) grp = free.grp;
  else {
    const mx = await env.DB.prepare('SELECT MAX(grp) m FROM members WHERE type=? AND period=?').bind(type, period).first();
    grp = ((mx && mx.m) || 0) + 1;
  }
  await env.DB.prepare('INSERT OR IGNORE INTO members (type, period, grp, pid) VALUES (?,?,?,?)').bind(type, period, grp, pid).run();
  const again = await env.DB.prepare('SELECT grp FROM members WHERE type=? AND period=? AND pid=?').bind(type, period, pid).first();
  return again.grp;
}

async function buildTable(env, type, period, grp, me) {
  const mem = await env.DB.prepare(
    'SELECT m.pid, p.nick, COALESCE(d.pts,0) dpts FROM members m JOIN players p ON p.pid=m.pid ' +
    'LEFT JOIN duel d ON d.type=m.type AND d.period=m.period AND d.pid=m.pid ' +
    'WHERE m.type=? AND m.period=? AND m.grp=?'
  ).bind(type, period, grp).all();
  const rows = {};
  for (const r of mem.results) rows[r.pid] = { nick: r.nick, duel: r.dpts, rank: 0, total: 0, me: r.pid === me };
  const best = await env.DB.prepare(
    'SELECT b.pid, b.game, b.val FROM best b JOIN members m ON m.type=b.type AND m.period=b.period AND m.pid=b.pid ' +
    'WHERE b.type=? AND b.period=? AND m.grp=?'
  ).bind(type, period, grp).all();
  const byGame = {};
  for (const b of best.results) (byGame[b.game] = byGame[b.game] || []).push(b);
  for (const g of Object.keys(byGame)) {
    const list = byGame[g].sort((a, b) => b.val - a.val);
    let rank = 0, prev = null;
    list.forEach((b, i) => {
      if (b.val !== prev) { rank = i + 1; prev = b.val; }
      if (rows[b.pid]) rows[b.pid].rank += Math.max(1, GROUP_SIZE + 1 - rank);
    });
  }
  const out = Object.values(rows).map(r => ({ nick: r.nick, duel: r.duel, rank: r.rank, total: r.duel + r.rank, me: r.me }));
  out.sort((a, b) => b.total - a.total || a.nick.localeCompare(b.nick));
  out.forEach((r, i) => (r.pos = i + 1));
  return out;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return json({});
    if (!env.DB) return json({ error: 'database not connected' }, 500);
    await init(env);
    const url = new URL(request.url);
    const now = new Date();
    try {
      // POST /join {pid, nick}
      if (url.pathname === '/join' && request.method === 'POST') {
        const b = await request.json();
        if (!okPid(b.pid) || !okNick(b.nick)) return json({ error: 'bad nickname or id' }, 400);
        const nick = b.nick.trim();
        const mine = await env.DB.prepare('SELECT nick FROM players WHERE pid=?').bind(b.pid).first();
        if (mine) {
          if (mine.nick.toLowerCase() !== nick.toLowerCase()) {
            try { await env.DB.prepare('UPDATE players SET nick=? WHERE pid=?').bind(nick, b.pid).run(); }
            catch (e) { return json({ error: 'nickname taken' }, 409); }
          }
        } else {
          try { await env.DB.prepare('INSERT INTO players (pid, nick, created) VALUES (?,?,?)').bind(b.pid, nick, Date.now()).run(); }
          catch (e) { return json({ error: 'nickname taken' }, 409); }
        }
        const groups = {};
        for (const t of TYPES) groups[t] = await ensureMember(env, t, periodKey(t, now), b.pid);
        return json({ ok: true, nick, groups });
      }

      // POST /result {pid, game, kind:'duel', result:'win|draw|loss'}
      //           or {pid, game, kind:'score', score:123, lower:false}
      if (url.pathname === '/result' && request.method === 'POST') {
        const b = await request.json();
        if (!okPid(b.pid) || !okGame(b.game)) return json({ error: 'bad request' }, 400);
        const me = await env.DB.prepare('SELECT pid FROM players WHERE pid=?').bind(b.pid).first();
        if (!me) return json({ error: 'join first' }, 404);
        if (b.kind === 'duel') {
          const one = { win: 3, draw: 1, loss: 0 }[b.result];
          if (one === undefined) return json({ error: 'bad result' }, 400);
          const cnt = Math.max(1, Math.min(50, parseInt(b.count, 10) || 1));
          const pts = one * cnt;
          for (const t of TYPES) {
            const per = periodKey(t, now);
            await ensureMember(env, t, per, b.pid);
            const d = await env.DB.prepare('SELECT played FROM duel WHERE type=? AND period=? AND pid=?').bind(t, per, b.pid).first();
            const room = MAX_DUELS - (d ? d.played : 0);
            if (room <= 0) continue;
            const use = Math.min(cnt, room);
            await env.DB.prepare(
              'INSERT INTO duel (type, period, pid, pts, played) VALUES (?,?,?,?,?) ' +
              'ON CONFLICT(type, period, pid) DO UPDATE SET pts = pts + excluded.pts, played = played + excluded.played'
            ).bind(t, per, b.pid, one * use, use).run();
          }
          return json({ ok: true });
        }
        if (b.kind === 'score') {
          const s = Number(b.score);
          if (!isFinite(s) || Math.abs(s) > 1e12) return json({ error: 'bad score' }, 400);
          const val = b.lower ? -s : s; // higher val is always better
          for (const t of TYPES) {
            const per = periodKey(t, now);
            await ensureMember(env, t, per, b.pid);
            await env.DB.prepare(
              'INSERT INTO best (type, period, pid, game, val) VALUES (?,?,?,?,?) ' +
              'ON CONFLICT(type, period, pid, game) DO UPDATE SET val = MAX(val, excluded.val)'
            ).bind(t, per, b.pid, b.game, val).run();
          }
          return json({ ok: true });
        }
        return json({ error: 'bad kind' }, 400);
      }

      // GET /table?type=weekly&pid=...
      if (url.pathname === '/table') {
        const type = url.searchParams.get('type');
        const pid = url.searchParams.get('pid');
        if (!TYPES.includes(type) || !okPid(pid)) return json({ error: 'bad request' }, 400);
        const per = periodKey(type, now);
        const mem = await env.DB.prepare('SELECT grp FROM members WHERE type=? AND period=? AND pid=?').bind(type, per, pid).first();
        if (!mem) return json({ error: 'join first' }, 404);
        const table = await buildTable(env, type, per, mem.grp, pid);
        return json({ type, period: per, group: mem.grp, players: table });
      }

      return new Response('Chayxana league server', { status: 200 });
    } catch (e) {
      return json({ error: 'server error' }, 500);
    }
  }
};
