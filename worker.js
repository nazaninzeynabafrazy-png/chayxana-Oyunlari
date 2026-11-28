// Cayxana money server — Cloudflare Worker + D1. Amounts are whole Tomans.
const DAY_OFFSET = 12600; // Tehran = UTC+3:30
const dayOf = (ms = Date.now()) => Math.floor((ms / 1000 + DAY_OFFSET) / 86400);
const J = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', ...h } });
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async t => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
async function pbk(pw, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 100000, hash: 'SHA-256' }, k, 256));
}
const rnd = n => hex(crypto.getRandomValues(new Uint8Array(n)));
async function cfg(env) {
  const r = await env.DB.prepare('SELECT key,value FROM settings').all();
  const c = {}; for (const x of r.results) c[x.key] = x.value; return c;
}
const num = (c, k) => Number(c[k]);
function cors(env, req) {
  const o = req.headers.get('origin') || '';
  const allow = (env.ALLOWED_ORIGINS || '*').split(',').map(s => s.trim());
  const ok = allow.includes('*') || allow.includes(o);
  return { 'access-control-allow-origin': ok ? (allow.includes('*') ? '*' : o) : 'null',
    'access-control-allow-headers': 'content-type,authorization,x-admin-key',
    'access-control-allow-methods': 'GET,POST,OPTIONS' };
}
async function addEntry(env, uid, amount, kind, note, day) {
  await env.DB.batch([
    env.DB.prepare('INSERT INTO wallet_entries(user_id,amount,kind,note,day,ts) VALUES(?,?,?,?,?,?)').bind(uid, amount, kind, note || '', day, Date.now()),
    env.DB.prepare('UPDATE users SET balance=balance+?, lifetime=lifetime+? WHERE id=?').bind(amount, amount > 0 && kind !== 'refund' ? amount : 0, uid)]);
}
const notice = (env, uid, kind, text, day) =>
  env.DB.prepare('INSERT INTO notices(user_id,kind,text,day) VALUES(?,?,?,?)').bind(uid, kind, text, day);

async function authUser(env, req) {
  const t = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!t) return null;
  return await env.DB.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?').bind(await sha(t)).first();
}
async function newSession(env, uid) {
  const t = rnd(32);
  await env.DB.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await sha(t), uid, Date.now()).run();
  return t;
}
const pub = u => ({ id: u.id, name: u.name, balance: u.balance, lifetime: u.lifetime, clan_id: u.clan_id, last_play_day: u.last_play_day });

async function handle(req, env) {
  const url = new URL(req.url), p = url.pathname, m = req.method;
  const H = cors(env, req);
  if (m === 'OPTIONS') return new Response(null, { status: 204, headers: H });
  const out = (o, s = 200) => J(o, s, H);
  const body = async () => { try { return await req.json(); } catch { return {}; } };
  const today = dayOf();

  if (p === '/' ) return out({ ok: true, service: 'cayxana-money' });
  if (p === '/admin' && m === 'GET') return new Response(ADMIN_HTML, { headers: { 'content-type': 'text/html;charset=utf-8' } });

  // ---------- ad-network server callback (the ONLY way money is credited) ----------
  if (p === '/api/postback') {
    if (!env.POSTBACK_SECRET || url.searchParams.get('secret') !== env.POSTBACK_SECRET) return out({ error: 'forbidden' }, 403);
    const uid = parseInt(url.searchParams.get('user')), adId = url.searchParams.get('ad');
    const income = Math.round(Number(url.searchParams.get('income')));
    if (!uid || !adId || !(income >= 0) || income > 100000) return out({ error: 'bad_params' }, 400);
    const u = await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(uid).first();
    if (!u) return out({ error: 'no_user' }, 404);
    const c = await cfg(env);
    const cnt = await env.DB.prepare('SELECT COUNT(*) n FROM ad_events WHERE user_id=? AND day=?').bind(uid, today).first();
    const over = cnt.n >= num(c, 'max_ads_per_day');
    const credit = (over || u.flagged) ? 0 : Math.floor(income * num(c, 'user_share'));
    try {
      await env.DB.prepare('INSERT INTO ad_events(ad_id,user_id,income,credited,day,ts) VALUES(?,?,?,?,?,?)').bind(adId, uid, income, credit, today, Date.now()).run();
    } catch { return out({ ok: true, duplicate: true }); }
    if (over && !u.flagged) await env.DB.prepare('UPDATE users SET flagged=1 WHERE id=?').bind(uid).run();
    if (credit > 0) await addEntry(env, uid, credit, 'ad', adId, today);
    return out({ ok: true, credited: credit });
  }

  // ---------- accounts ----------
  if (p === '/api/register' && m === 'POST') {
    const b = await body();
    const name = String(b.name || '').trim(), pw = String(b.password || '');
    if (!/^[\p{L}\p{N}_.-]{3,24}$/u.test(name) || pw.length < 6) return out({ error: 'bad_input' }, 400);
    const dev = String(b.device_id || '').slice(0, 64);
    if (dev) {
      const d = await env.DB.prepare('SELECT COUNT(*) n FROM users WHERE device_id=?').bind(dev).first();
      if (d.n >= 3) return out({ error: 'too_many_accounts_on_device' }, 429);
    }
    const salt = rnd(16);
    try {
      const r = await env.DB.prepare('INSERT INTO users(name,salt,pass_hash,created_day,last_play_day,device_id) VALUES(?,?,?,?,?,?)')
        .bind(name, salt, await pbk(pw, salt), today, today, dev).run();
      const id = r.meta.last_row_id;
      return out({ token: await newSession(env, id), user: { id, name } });
    } catch { return out({ error: 'name_taken' }, 409); }
  }
  if (p === '/api/login' && m === 'POST') {
    const b = await body();
    const u = await env.DB.prepare('SELECT * FROM users WHERE name=?').bind(String(b.name || '')).first();
    if (!u || (await pbk(String(b.password || ''), u.salt)) !== u.pass_hash) return out({ error: 'bad_login' }, 401);
    return out({ token: await newSession(env, u.id), user: pub(u) });
  }

  // ---------- everything below needs a login ----------
  if (p.startsWith('/api/')) {
    const u = await authUser(env, req);
    if (!u) return out({ error: 'login_required' }, 401);
    const c = await cfg(env);

    if (p === '/api/ping' && m === 'POST') {
      await env.DB.batch([
        env.DB.prepare('INSERT OR IGNORE INTO daily_activity VALUES(?,?)').bind(today, u.id),
        env.DB.prepare('UPDATE users SET last_play_day=?, warned_inactive=0 WHERE id=?').bind(today, u.id)]);
      return out({ ok: true, day: today });
    }
    if (p === '/api/wallet') {
      const e = await env.DB.prepare('SELECT amount,kind,note,day FROM wallet_entries WHERE user_id=? ORDER BY id DESC LIMIT 30').bind(u.id).all();
      const n = await env.DB.prepare('SELECT id,kind,text,day,read FROM notices WHERE user_id=? ORDER BY id DESC LIMIT 20').bind(u.id).all();
      const po = await env.DB.prepare('SELECT id,amount,status,created_day FROM payouts WHERE user_id=? ORDER BY id DESC LIMIT 10').bind(u.id).all();
      const idle = today - u.last_play_day;
      return out({ user: pub(u), money_on: c.money_on === '1', min_withdraw: num(c, 'min_withdraw'),
        days_until_forfeit: Math.max(0, num(c, 'inactive_days') - idle),
        entries: e.results, notices: n.results, payouts: po.results });
    }
    if (p === '/api/notices/read' && m === 'POST') {
      await env.DB.prepare('UPDATE notices SET read=1 WHERE user_id=?').bind(u.id).run();
      return out({ ok: true });
    }

    // clans
    if (p === '/api/clan/create' && m === 'POST') {
      const b = await body(), name = String(b.name || '').trim();
      if (u.clan_id) return out({ error: 'already_in_clan' }, 400);
      if (!/^[\p{L}\p{N}_ .-]{3,30}$/u.test(name)) return out({ error: 'bad_input' }, 400);
      try {
        const r = await env.DB.prepare('INSERT INTO clans(name,leader_id,created_day) VALUES(?,?,?)').bind(name, u.id, today).run();
        await env.DB.prepare('UPDATE users SET clan_id=? WHERE id=?').bind(r.meta.last_row_id, u.id).run();
        return out({ ok: true, clan_id: r.meta.last_row_id });
      } catch { return out({ error: 'name_taken' }, 409); }
    }
    if (p === '/api/clan/join' && m === 'POST') {
      const b = await body();
      if (u.clan_id) return out({ error: 'already_in_clan' }, 400);
      const cl = await env.DB.prepare('SELECT id FROM clans WHERE id=?').bind(parseInt(b.clan_id) || 0).first();
      if (!cl) return out({ error: 'no_clan' }, 404);
      await env.DB.prepare('UPDATE users SET clan_id=? WHERE id=?').bind(cl.id, u.id).run();
      return out({ ok: true });
    }
    if (p === '/api/clan/leave' && m === 'POST') {
      const cl = u.clan_id && await env.DB.prepare('SELECT leader_id FROM clans WHERE id=?').bind(u.clan_id).first();
      if (cl && cl.leader_id === u.id) return out({ error: 'leader_cannot_leave' }, 400);
      await env.DB.prepare('UPDATE users SET clan_id=NULL WHERE id=?').bind(u.id).run();
      return out({ ok: true });
    }
    if (p === '/api/clan') {
      if (!u.clan_id) return out({ clan: null });
      const cl = await env.DB.prepare('SELECT * FROM clans WHERE id=?').bind(u.clan_id).first();
      const mem = await env.DB.prepare('SELECT COUNT(*) n FROM users WHERE clan_id=?').bind(u.clan_id).first();
      const act = await env.DB.prepare('SELECT COUNT(*) n FROM daily_activity d JOIN users x ON x.id=d.user_id WHERE d.day=? AND x.clan_id=?').bind(today, u.clan_id).first();
      return out({ clan: { id: cl.id, name: cl.name, is_leader: cl.leader_id === u.id, members: mem.n, active_today: act.n, active_needed: num(c, 'active_clan_min') } });
    }

    // payout request (manual payout first)
    if (p === '/api/payout/request' && m === 'POST') {
      const b = await body(), info = String(b.pay_info || '').trim().slice(0, 200);
      if (c.money_on !== '1') return out({ error: 'payouts_not_open_yet' }, 403);
      if (!info) return out({ error: 'pay_info_required' }, 400);
      if (u.flagged) return out({ error: 'account_under_review' }, 403);
      if (u.balance < num(c, 'min_withdraw')) return out({ error: 'below_minimum', min: num(c, 'min_withdraw') }, 400);
      const pend = await env.DB.prepare("SELECT id FROM payouts WHERE user_id=? AND status='pending'").bind(u.id).first();
      if (pend) return out({ error: 'already_pending' }, 400);
      const amt = u.balance;
      await env.DB.batch([
        env.DB.prepare('INSERT INTO payouts(user_id,amount,pay_info,created_day,created_ts) VALUES(?,?,?,?,?)').bind(u.id, amt, info, today, Date.now()),
        env.DB.prepare('INSERT INTO wallet_entries(user_id,amount,kind,note,day,ts) VALUES(?,?,?,?,?,?)').bind(u.id, -amt, 'payout_hold', '', today, Date.now()),
        env.DB.prepare('UPDATE users SET balance=0 WHERE id=?').bind(u.id)]);
      return out({ ok: true, amount: amt });
    }
    return out({ error: 'not_found' }, 404);
  }

  // ---------- admin (owner only) ----------
  if (p.startsWith('/admin/')) {
    if (!env.ADMIN_KEY || req.headers.get('x-admin-key') !== env.ADMIN_KEY) return out({ error: 'forbidden' }, 403);
    if (p === '/admin/stats') {
      const q = async s => (await env.DB.prepare(s).first()).n;
      const c = await cfg(env);
      return out({ users: await q('SELECT COUNT(*) n FROM users'), flagged: await q('SELECT COUNT(*) n FROM users WHERE flagged=1'),
        pending_payouts: await q("SELECT COUNT(*) n FROM payouts WHERE status='pending'"),
        owed_balance: await q('SELECT COALESCE(SUM(balance),0) n FROM users'), clans: await q('SELECT COUNT(*) n FROM clans'),
        money_on: c.money_on, settings: c });
    }
    if (p === '/admin/payouts') {
      const st = url.searchParams.get('status') || 'pending';
      const r = await env.DB.prepare('SELECT p.*, u.name FROM payouts p JOIN users u ON u.id=p.user_id WHERE p.status=? ORDER BY p.id').bind(st).all();
      return out({ payouts: r.results });
    }
    if (p === '/admin/payout' && m === 'POST') {
      const b = await body();
      const po = await env.DB.prepare('SELECT * FROM payouts WHERE id=?').bind(parseInt(b.id) || 0).first();
      if (!po || po.status !== 'pending') return out({ error: 'not_pending' }, 400);
      if (b.action === 'paid') {
        await env.DB.prepare("UPDATE payouts SET status='paid',decided_ts=?,admin_note=? WHERE id=?").bind(Date.now(), String(b.note || ''), po.id).run();
        await env.DB.prepare('INSERT INTO notices(user_id,kind,text,day) VALUES(?,?,?,?)').bind(po.user_id, 'paid', `Your payout of ${po.amount} Tomans was paid.`, today).run();
      } else if (b.action === 'reject') {
        await env.DB.prepare("UPDATE payouts SET status='rejected',decided_ts=?,admin_note=? WHERE id=?").bind(Date.now(), String(b.note || ''), po.id).run();
        await addEntry(env, po.user_id, po.amount, 'refund', 'payout rejected', today);
        const t = `Your payout was not approved. ${po.amount} Tomans returned to your wallet.`;
        await env.DB.prepare('INSERT INTO notices(user_id,kind,text,day) VALUES(?,?,?,?)').bind(po.user_id, 'rejected', t, today).run();
      } else return out({ error: 'bad_action' }, 400);
      return out({ ok: true });
    }
    if (p === '/admin/setting' && m === 'POST') {
      const b = await body();
      const c = await cfg(env);
      if (!(b.key in c)) return out({ error: 'unknown_key' }, 400);
      await env.DB.prepare('UPDATE settings SET value=? WHERE key=?').bind(String(b.value), b.key).run();
      return out({ ok: true });
    }
    if (p === '/admin/flag' && m === 'POST') {
      const b = await body();
      await env.DB.prepare('UPDATE users SET flagged=? WHERE id=?').bind(b.flag ? 1 : 0, parseInt(b.user_id) || 0).run();
      return out({ ok: true });
    }
    if (p === '/admin/run-daily' && m === 'POST') { const b = await body(); return out(await dailyJob(env, b.day ? parseInt(b.day) : today)); }
    return out({ error: 'not_found' }, 404);
  }
  return out({ error: 'not_found' }, 404);
}

// ---------- daily job: runs just after Tehran midnight ----------
export async function dailyJob(env, today) {
  const c = await cfg(env), y = today - 1, res = { day: y };
  // 1. money switch (500,000 users)
  const total = (await env.DB.prepare('SELECT COUNT(*) n FROM users').first()).n;
  const on = c.force_money_on === '1' || total >= num(c, 'money_start_users');
  await env.DB.prepare("UPDATE settings SET value=? WHERE key='money_on'").bind(on ? '1' : '0').run();
  res.money_on = on;
  // 2. clan leader share for yesterday
  res.clans = 0;
  if (on) {
    const cl = await env.DB.prepare('SELECT id,leader_id FROM clans').all();
    for (const k of cl.results) {
      const act = (await env.DB.prepare('SELECT COUNT(*) n FROM daily_activity d JOIN users u ON u.id=d.user_id WHERE d.day=? AND u.clan_id=?').bind(y, k.id).first()).n;
      const inc = (await env.DB.prepare('SELECT COALESCE(SUM(a.income),0) n FROM ad_events a JOIN users u ON u.id=a.user_id WHERE a.day=? AND u.clan_id=?').bind(y, k.id).first()).n;
      let credit = 0;
      if (act >= num(c, 'active_clan_min') && inc > 0) {
        credit = Math.floor(inc * num(c, 'leader_share'));
        const ld = await env.DB.prepare('SELECT flagged FROM users WHERE id=?').bind(k.leader_id).first();
        if (credit > 0 && ld && !ld.flagged) { await addEntry(env, k.leader_id, credit, 'clan_share', `clan ${k.id} day ${y}`, today); res.clans++; } else credit = 0;
      }
      await env.DB.prepare('INSERT OR REPLACE INTO clan_daily VALUES(?,?,?,?,?)').bind(y, k.id, act, inc, credit).run();
    }
  }
  // 3. notices + 31-day rule
  const users = (await env.DB.prepare('SELECT * FROM users WHERE balance>0').all()).results;
  res.notified = 0; res.forfeited = 0;
  const inact = num(c, 'inactive_days');
  for (const u of users) {
    const idle = today - u.last_play_day, age = today - u.created_day;
    if (u.balance >= num(c, 'notice_amount') && !u.notified_7500) {
      await env.DB.batch([notice(env, u.id, 'progress', `You have ${u.balance} Tomans. Keep playing to reach ${num(c, 'min_withdraw')}!`, today),
        env.DB.prepare('UPDATE users SET notified_7500=1 WHERE id=?').bind(u.id)]); res.notified++;
    }
    if (age >= num(c, 'reminder_from_day') && today - u.last_reminder_day >= 7) {
      await env.DB.batch([notice(env, u.id, 'reminder', `Reminder: your wallet has ${u.balance} Tomans. Check your balance.`, today),
        env.DB.prepare('UPDATE users SET last_reminder_day=? WHERE id=?').bind(today, u.id)]); res.notified++;
    }
    if (on && idle >= inact - 7 && idle < inact && !u.warned_inactive) {
      await env.DB.batch([notice(env, u.id, 'inactive_warning', `Play within ${inact - idle} days or your ${u.balance} Tomans will be lost.`, today),
        env.DB.prepare('UPDATE users SET warned_inactive=1 WHERE id=?').bind(u.id)]); res.notified++;
    }
    if (on && idle >= inact) {
      await env.DB.batch([
        env.DB.prepare('INSERT INTO wallet_entries(user_id,amount,kind,note,day,ts) VALUES(?,?,?,?,?,?)').bind(u.id, -u.balance, 'forfeit', `${idle} days not playing`, today, Date.now()),
        env.DB.prepare('UPDATE users SET balance=0, notified_7500=0 WHERE id=?').bind(u.id),
        notice(env, u.id, 'forfeit', `Your wallet was reset after ${inact} days without playing.`, today)]); res.forfeited++;
    }
  }
  // 4. cleanup old sessions (90 days) and old activity (60 days)
  await env.DB.prepare('DELETE FROM sessions WHERE created<?').bind(Date.now() - 90 * 864e5).run();
  await env.DB.prepare('DELETE FROM daily_activity WHERE day<?').bind(today - 60).run();
  return res;
}

const ADMIN_HTML = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Cayxana Admin</title>
<style>body{font:16px sans-serif;margin:12px;max-width:640px}button{padding:10px;margin:3px}input{padding:8px;width:100%;box-sizing:border-box;margin:4px 0}pre{background:#eee;padding:8px;overflow:auto}.c{border:1px solid #bbb;padding:8px;margin:8px 0}</style>
<h2>Cayxana Admin</h2><input id=k type=password placeholder="Admin key"><button onclick=stats()>Stats</button><button onclick=pend()>Pending payouts</button><button onclick=daily()>Run daily job</button>
<div id=o></div>
<script>
const o=document.getElementById('o'),K=()=>document.getElementById('k').value;
async function api(p,b){const r=await fetch(p,{method:b?'POST':'GET',headers:{'x-admin-key':K(),'content-type':'application/json'},body:b?JSON.stringify(b):undefined});return r.json()}
async function stats(){const s=await api('/admin/stats');o.innerHTML='<pre>'+JSON.stringify(s,null,1)+'</pre><h3>Change setting</h3><input id=sk placeholder="key e.g. force_money_on"><input id=sv placeholder="value"><button onclick=setS()>Save</button>'}
async function setS(){o.insertAdjacentHTML('beforeend','<pre>'+JSON.stringify(await api('/admin/setting',{key:sk.value,value:sv.value}))+'</pre>')}
async function pend(){const r=await api('/admin/payouts');o.innerHTML=(r.payouts||[]).map(p=>'<div class=c><b>#'+p.id+' '+p.name+'</b> — '+p.amount+' Tomans<br>'+p.pay_info.replace(/</g,'&lt;')+'<br><button onclick=dec('+p.id+',\\'paid\\')>Mark PAID</button><button onclick=dec('+p.id+',\\'reject\\')>Reject</button></div>').join('')||'No pending payouts.'}
async function dec(id,a){if(!confirm(a+' #'+id+'?'))return;await api('/admin/payout',{id,action:a});pend()}
async function daily(){o.innerHTML='<pre>'+JSON.stringify(await api('/admin/run-daily',{}),null,1)+'</pre>'}
</script>`;

export default {
  fetch: (req, env) => handle(req, env).catch(e => J({ error: 'server_error', detail: String(e.message || e) }, 500)),
  scheduled: (ev, env, ctx) => ctx.waitUntil(dailyJob(env, dayOf())),
};
