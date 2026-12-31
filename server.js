/* Serveur de Tisombre : comptes par e-mail, contacts, messages et catalogue de jeux.
   Aucun mot de passe : on se connecte avec un code à 6 chiffres reçu par e-mail.
   Les codes et les sessions ne sont enregistrés que sous forme d'empreintes. */
'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { Pool } = require('pg');

const { PORT = 8787, DATABASE_URL, BREVO_API_KEY, MAIL_FROM, ADMIN_ID = '' } = process.env;
const BREVO_URL = process.env.BREVO_URL || 'https://api.brevo.com/v3/smtp/email';
const CONTACT = process.env.CONTACT_EMAIL || MAIL_FROM;
const absent = Object.entries({ DATABASE_URL, BREVO_API_KEY, MAIL_FROM }).filter(([, v]) => !v).map(([k]) => k);
if (absent.length) { console.error('Réglages manquants dans l’hébergeur : ' + absent.join(', ')); process.exit(1); }
const ADMINS = new Set(ADMIN_ID.toLowerCase().split(/[\s,;]+/).filter((x) => /^[0-9a-f]{32}$/.test(x)));
if (ADMIN_ID && !ADMINS.size) console.error('ADMIN_ID n’est pas valide : copie l’identifiant complet depuis les réglages de Tisombre.');

const db = new Pool({ connectionString: DATABASE_URL, max: 5, idleTimeoutMillis: 20000, connectionTimeoutMillis: 15000 });
db.on('error', (e) => console.error('Base de données :', e.message));
const q = async (sql, ...args) => (await db.query(sql, args)).rows;
const one = async (sql, ...args) => (await q(sql, ...args))[0];

const SCHEMA = `
create table if not exists accounts (uid text primary key, email text unique not null, name text not null, created_at timestamptz not null default now(), seen_at timestamptz not null default now());
create table if not exists sessions (hash text primary key, uid text not null references accounts on delete cascade, used_at timestamptz not null default now());
create table if not exists codes (email text primary key, hash text not null, tries int not null default 0, expires_at timestamptz not null);
create table if not exists friends (a text not null references accounts on delete cascade, b text not null, primary key (a, b));
create index if not exists friends_b on friends (b);
create table if not exists requests (sender text not null references accounts on delete cascade, target text not null references accounts on delete cascade, primary key (sender, target));
create table if not exists blocks (uid text not null references accounts on delete cascade, blocked text not null references accounts on delete cascade, primary key (uid, blocked));
create table if not exists inbox (n bigserial primary key, target text not null references accounts on delete cascade, sender text not null references accounts on delete cascade, id text not null, text text not null, at timestamptz not null default now());
create index if not exists inbox_target on inbox (target);
create table if not exists catalogue (only_one boolean primary key default true check (only_one), rev bigint not null, body jsonb not null);
create table if not exists images (name text primary key, data bytea not null);
create table if not exists reports (id bigserial primary key, reporter text references accounts on delete set null, target text not null references accounts on delete cascade, reason text not null, details text not null, messages jsonb not null, at timestamptz not null default now(), closed_at timestamptz);
create table if not exists bans (email text primary key, uid text not null, name text not null, reason text not null, until timestamptz, at timestamptz not null default now());`;

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const codeHash = (email, code) => crypto.createHmac('sha256', BREVO_API_KEY).update(email + '|' + code).digest('hex');
const HEX32 = /^[0-9a-f]{32}$/, HEX64 = /^[0-9a-f]{64}$/, IMG = /^[0-9a-f-]{36}\.jpg$/, ID = /^[\w-]{1,40}$/;
const cleanName = (n) => String(n ?? '').replace(/[\p{C}#]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 20);
const cleanEmail = (e) => { const x = String(e ?? '').trim().toLowerCase(); return x.length <= 254 && /^[^\s@<>"',;:()[\]\\]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(x) ? x : null; };
const isUid = (u) => typeof u === 'string' && HEX32.test(u);
const codeOf = (u) => u.name + '#' + u.uid.slice(0, 8).toUpperCase();
const str = (v, n) => String(v ?? '').slice(0, n);

/* ---------- Limites ---------- */
const hits = new Map();
function allow(key, max, ms) {
  const now = Date.now(), l = (hits.get(key) || []).filter((t) => now - t < ms);
  const ok = l.length < max; if (ok) l.push(now);
  hits.set(key, l); return ok;
}
setInterval(() => { const now = Date.now(); for (const [k, l] of hits) if (!l.some((t) => now - t < 864e5)) hits.delete(k); }, 36e5).unref();

/* ---------- E-mail ---------- */
async function mailCode(email, code) {
  const show = code.slice(0, 3) + ' ' + code.slice(3);
  const r = await fetch(BREVO_URL, {
    method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'api-key': BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: 'Tisombre', email: MAIL_FROM }, to: [{ email }], subject: `${show} est ton code Tisombre`,
      textContent: `Ton code de connexion Tisombre : ${show}\n\nIl est valable 10 minutes. Ne le donne à personne.\nSi tu n'as rien demandé, ignore cet e-mail.`,
      htmlContent: `<!DOCTYPE html><html lang="fr"><body style="margin:0;background:#12302f;font-family:Segoe UI,Arial,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#12302f"><tr><td align="center" style="padding:44px 20px"><table role="presentation" width="100%" style="max-width:460px"><tr><td style="color:#f8f1e2;font-size:22px;font-weight:bold;padding-bottom:26px">Tisombre</td></tr><tr><td style="color:#f8f1e2;font-size:16px;line-height:1.5">Voici ton code de connexion. Tape-le dans le launcher.</td></tr><tr><td style="padding:24px 0"><span style="display:inline-block;background:#f4c47c;color:#2c1b04;font-size:34px;font-weight:bold;letter-spacing:4px;padding:14px 26px;border-radius:12px">${show}</span></td></tr><tr><td style="color:#c3cfc3;font-size:14px;line-height:1.5">Il est valable 10 minutes. Ne le donne à personne.<br>Si tu n’as rien demandé, ignore cet e-mail.</td></tr></table></td></tr></table></body></html>`
    })
  });
  if (!r.ok) throw new Error(`Brevo a répondu ${r.status} : ${(await r.text()).slice(0, 300)}`);
}

/* ---------- Présence et contacts ---------- */
const live = new Map(), guests = new Set(); // uid -> { socks, status, game }
const raw = (ws, m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
const send = (uid, m) => { for (const s of live.get(uid)?.socks || []) raw(s, m); };
function sendAll(m) { for (const u of live.keys()) send(u, m); for (const g of guests) raw(g, m); }
function presence(uid) {
  const l = live.get(uid);
  return !l || l.status === 'invisible' ? { status: 'offline', game: '' } : { status: l.status, game: l.game };
}
const mutual = async (a, b) => isUid(a) && isUid(b) && !!(await one('select 1 from friends x join friends y on y.a = x.b and y.b = x.a where x.a = $1 and x.b = $2', a, b));
const friendIds = async (uid) => (await q('select x.b from friends x join friends y on y.a = x.b and y.b = x.a where x.a = $1', uid)).map((r) => r.b);
async function roster(uid) {
  const [me, friends, waiting, requests, blocked] = await Promise.all([
    one('select * from accounts where uid = $1', uid),
    q('select c.uid, c.name from friends x join friends y on y.a = x.b and y.b = x.a join accounts c on c.uid = x.b where x.a = $1', uid),
    q('select b from friends where a = $1 and not exists (select 1 from accounts where uid = b)', uid),
    q('select c.uid, c.name from requests r join accounts c on c.uid = r.sender where r.target = $1', uid),
    q('select c.uid, c.name from blocks k join accounts c on c.uid = k.blocked where k.uid = $1', uid)
  ]);
  if (!me) return null;
  return {
    t: 'roster', uid, name: me.name, email: me.email, code: codeOf(me), admin: ADMINS.has(uid), adminSet: ADMINS.size > 0,
    friends: friends.map((f) => ({ ...f, code: codeOf(f), ...presence(f.uid) })), waiting: waiting.map((w) => w.b),
    requests: requests.map((r) => ({ ...r, code: codeOf(r) })), blocked
  };
}
const refresh = async (uid) => { if (live.has(uid)) { const r = await roster(uid); if (r) send(uid, r); } };
const refreshFriends = async (uid) => { for (const f of await friendIds(uid)) await refresh(f); };
async function unlink(a, b) {
  await q('delete from friends where (a = $1 and b = $2) or (a = $2 and b = $1)', a, b);
  await q('delete from requests where (sender = $1 and target = $2) or (sender = $2 and target = $1)', a, b);
}

/* ---------- Modération ---------- */
const REASONS = ['Insultes ou harcèlement', 'Menaces', 'Contenu choquant ou haineux', 'Arnaque ou spam', 'Pseudo inapproprié', 'Autre'];
const banOf = (email) => one('select reason, until from bans where email = $1 and (until is null or until > now())', email);
const banMsg = (b) => ({ t: 'banned', reason: b.reason, until: b.until ? +new Date(b.until) : null, contact: CONTACT });
async function moderation() {
  const [reports, bans] = await Promise.all([
    q(`select r.id::text, r.reason, r.details, r.messages, r.at, t.uid, t.name, p.name as reporter, (select count(*)::int from reports x where x.target = r.target) as total
       from reports r join accounts t on t.uid = r.target left join accounts p on p.uid = r.reporter where r.closed_at is null order by r.id desc limit 200`),
    q('select uid, name, reason, until, at from bans where until is null or until > now() order by at desc limit 200')
  ]);
  return { t: 'moderation', reports: reports.map((r) => ({ ...r, code: codeOf(r), at: +new Date(r.at) })), bans: bans.map((b) => ({ ...b, until: b.until ? +new Date(b.until) : null, at: +new Date(b.at) })) };
}
async function tellAdmins() { const on = [...ADMINS].filter((a) => live.has(a)); if (on.length) { const m = await moderation(); for (const a of on) send(a, m); } }

/* ---------- Catalogue ---------- */
let catalogue = { rev: 0, games: [], news: [] };
const httpsOnly = (v) => { try { const u = new URL(v); return u.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(u.hostname) ? u.toString() : ''; } catch { return ''; } };
const cleanGame = (g) => {
  // Un ancien launcher ne connaît ni la galerie ni la vidéo : on garde alors ce qui était publié.
  const was = catalogue.games.find((x) => x.id === g.id) || {}, list = (Array.isArray(g.images) ? g.images : g.image === was.image ? was.images || [] : []).filter((n) => IMG.test(n)).slice(0, 8);
  return { images: list, video: g.video === undefined ? was.video || '' : httpsOnly(g.video), ...baseGame(g) };
};
const baseGame = (g) => ({ id: g.id, name: str(g.name, 60), desc: str(g.desc, 260), genre: str(g.genre, 30), status: str(g.status, 20), scene: str(g.scene, 20), image: IMG.test(g.image) ? g.image : '', url: httpsOnly(g.url), version: str(g.version, 20), args: str(g.args, 300), platforms: ['pc', 'mobile', 'pc mobile'].includes(g.platforms) ? g.platforms : 'pc', apk: httpsOnly(g.apk), apkVersion: str(g.apkVersion, 20) });
const cleanNews = (n) => ({ id: n.id, gameId: str(n.gameId, 40), title: str(n.title, 80), text: str(n.text, 4000), at: Number(n.at) || Date.now() });
const usedImages = () => [...new Set(catalogue.games.flatMap((g) => [g.image, ...(g.images || [])]).filter(Boolean))];
async function missingImages() {
  const have = new Set((await q('select name from images')).map((r) => r.name));
  return usedImages().filter((i) => !have.has(i));
}

/* ---------- Connexion par code ---------- */
const auth = {
  async code(ws, m) {
    const email = cleanEmail(m.email);
    if (!email) return raw(ws, { t: 'authError', step: 'email', text: 'Cette adresse e-mail n’est pas valide.' });
    if (!allow('last|' + email, 1, 55e3)) return raw(ws, { t: 'authError', step: 'email', text: 'Un code vient d’être envoyé. Attends une minute avant d’en demander un autre.' });
    if (!allow('mail|' + email, 6, 36e5) || !allow('ip|' + ws.ip, 12, 36e5)) return raw(ws, { t: 'authError', step: 'email', text: 'Trop de codes demandés. Réessaie dans une heure.' });
    if (!allow('jour', 290, 864e5)) return raw(ws, { t: 'authError', step: 'email', text: 'Trop d’inscriptions aujourd’hui. Réessaie demain.' });
    const code = String(crypto.randomInt(1e6)).padStart(6, '0');
    await q(`insert into codes (email, hash, tries, expires_at) values ($1, $2, 0, now() + interval '10 minutes') on conflict (email) do update set hash = excluded.hash, tries = 0, expires_at = excluded.expires_at`, email, codeHash(email, code));
    try { await mailCode(email, code); } catch (e) {
      console.error('Envoi impossible :', e.message); hits.delete('last|' + email);
      return raw(ws, { t: 'authError', step: 'email', text: 'L’e-mail n’a pas pu partir. Réessaie dans quelques minutes.' });
    }
    raw(ws, { t: 'codeSent', email });
  },
  async verify(ws, m) {
    const email = cleanEmail(m.email), code = String(m.code ?? '').replace(/\D/g, '');
    const bad = (step, text) => raw(ws, { t: 'authError', step, text });
    if (!email || !allow('try|' + ws.ip, 40, 36e5)) return bad('code', 'Trop d’essais. Réessaie plus tard.');
    // Chaque essai est compté avant la comparaison : 6 au maximum par code.
    const row = await one('update codes set tries = tries + 1 where email = $1 and tries < 6 and expires_at > now() returning hash', email);
    if (!row) return bad('code', 'Ce code n’est plus valable. Demande-en un nouveau.');
    if (code.length !== 6 || !crypto.timingSafeEqual(Buffer.from(row.hash), Buffer.from(codeHash(email, code)))) return bad('code', 'Ce code n’est pas le bon. Vérifie l’e-mail le plus récent.');
    const ban = await banOf(email);
    if (ban) { await q('delete from codes where email = $1', email); return raw(ws, banMsg(ban)); }
    let acc = await one('select * from accounts where email = $1', email);
    if (!acc) {
      const name = cleanName(m.name);
      if (name.length < 2) return raw(ws, { t: 'needName' });
      // L'ancienne clé de ce PC garde le même identifiant : rôle d'administrateur et contacts compris.
      const old = typeof m.legacy === 'string' && HEX64.test(m.legacy) ? sha(m.legacy).slice(0, 32) : null;
      const uid = old && !(await one('select 1 from accounts where uid = $1', old)) ? old : crypto.randomBytes(16).toString('hex');
      acc = await one('insert into accounts (uid, email, name) values ($1, $2, $3) on conflict do nothing returning *', uid, email, name);
      if (!acc) return bad('code', 'Le compte n’a pas pu être créé. Réessaie.');
      if (uid === old) for (const f of (Array.isArray(m.friends) ? m.friends : []).filter((f) => isUid(f) && f !== uid).slice(0, 500)) await q('insert into friends values ($1, $2) on conflict do nothing', uid, f);
    }
    await q('delete from codes where email = $1', email);
    const session = crypto.randomBytes(32).toString('hex');
    await q('insert into sessions (hash, uid) values ($1, $2)', sha(session), acc.uid);
    raw(ws, { t: 'session', session, uid: acc.uid });
  }
};

/* ---------- Actions d'un compte connecté ---------- */
const actions = {
  async status(uid, m) {
    const l = live.get(uid); if (!l) return;
    if (['online', 'away', 'invisible'].includes(m.status)) l.status = m.status;
    l.game = str(m.game, 60);
    const n = cleanName(m.name);
    if (n.length >= 2) { const r = await one('update accounts set name = $2 where uid = $1 and name <> $2 returning uid', uid, n); if (r) await refresh(uid); }
    await refreshFriends(uid);
  },
  async add(uid, m, reply) {
    const no = (text) => reply({ t: 'error', text }), part = /^(.*)#([0-9a-f]{8})$/i.exec(str(m.code, 60).trim());
    if (!part) return no('Ce code est incomplet. Il ressemble à Pseudo#1A2B3C4D.');
    if (!allow('add|' + uid, 40, 36e5)) return no('Trop de demandes. Réessaie dans une heure.');
    const found = await q('select uid, name from accounts where uid like $1', part[2].toLowerCase() + '%');
    const o = found.length === 1 ? found[0] : found.find((f) => f.name.toLowerCase() === part[1].trim().toLowerCase());
    if (!o) return no('Aucun joueur avec ce code. Vérifie-le avec ton ami.');
    if (o.uid === uid) return no('C’est ton propre code. Envoie-le à un ami pour qu’il t’ajoute.');
    if (await mutual(uid, o.uid)) return no(`${o.name} est déjà dans tes contacts.`);
    if (await one('select 1 from blocks where uid = $1 and blocked = $2', uid, o.uid)) return no(`Tu as bloqué ${o.name}. Débloque ce joueur dans les réglages pour l’ajouter.`);
    if (await one('select 1 from requests where sender = $1 and target = $2', o.uid, uid)) return actions.accept(uid, { uid: o.uid });
    // Un joueur bloqué reçoit la même réponse, sans que la demande arrive.
    if (!(await one('select 1 from blocks where uid = $1 and blocked = $2', o.uid, uid))) { await q('insert into requests values ($1, $2) on conflict do nothing', uid, o.uid); await refresh(o.uid); }
    reply({ t: 'info', text: `Demande envoyée à ${o.name}.` });
  },
  async accept(uid, m) {
    if (!isUid(m.uid) || !(await one('delete from requests where sender = $1 and target = $2 returning 1 as ok', m.uid, uid))) return;
    await q('insert into friends values ($1, $2), ($2, $1) on conflict do nothing', uid, m.uid);
    await refresh(uid); await refresh(m.uid);
    send(m.uid, { t: 'info', text: `${(await one('select name from accounts where uid = $1', uid)).name} a accepté ta demande.` });
  },
  async decline(uid, m) { if (isUid(m.uid)) await q('delete from requests where sender = $1 and target = $2', m.uid, uid); await refresh(uid); },
  async remove(uid, m) { if (!isUid(m.uid)) return; await unlink(uid, m.uid); await refresh(uid); await refresh(m.uid); },
  async block(uid, m) {
    if (!isUid(m.uid) || m.uid === uid || !(await one('select 1 from accounts where uid = $1', m.uid))) return;
    await unlink(uid, m.uid); await q('delete from inbox where target = $1 and sender = $2', uid, m.uid);
    await q('insert into blocks values ($1, $2) on conflict do nothing', uid, m.uid); await refresh(uid); await refresh(m.uid);
  },
  async unblock(uid, m) { if (isUid(m.uid)) await q('delete from blocks where uid = $1 and blocked = $2', uid, m.uid); await refresh(uid); },
  async msg(uid, m, reply) {
    const text = str(m.text, 2000).trim(), id = str(m.id, 40); if (!text) return;
    if (!(await mutual(uid, m.to))) return reply({ t: 'failed', id, to: str(m.to, 32) });
    if (live.has(m.to)) send(m.to, { t: 'msg', from: uid, id, text, at: Date.now() });
    else {
      if (+(await one('select count(*) n from inbox where target = $1 and sender = $2', m.to, uid)).n >= 100) return reply({ t: 'failed', id, to: m.to });
      await q('insert into inbox (target, sender, id, text) values ($1, $2, $3, $4)', m.to, uid, id, text);
    }
    reply({ t: 'sent', id, to: m.to });
  },
  async report(uid, m, reply) {
    if (!isUid(m.uid) || m.uid === uid || !(await one('select 1 from accounts where uid = $1', m.uid))) return;
    if (!allow('report|' + uid, 10, 864e5)) return reply({ t: 'error', text: 'Tu as déjà envoyé beaucoup de signalements aujourd’hui. Réessaie demain.' });
    const messages = (Array.isArray(m.messages) ? m.messages : []).slice(-20).map((x) => ({ mine: !!x?.mine, text: str(x?.text, 2000), at: Number(x?.at) || 0 }));
    // Un seul signalement ouvert par joueur et par personne : le nouveau remplace l'ancien.
    await q('delete from reports where reporter = $1 and target = $2 and closed_at is null', uid, m.uid);
    await q('insert into reports (reporter, target, reason, details, messages) values ($1, $2, $3, $4, $5)', uid, m.uid, REASONS.includes(m.reason) ? m.reason : 'Autre', str(m.details, 1000).trim(), JSON.stringify(messages));
    reply({ t: 'info', text: 'Merci, ton signalement est envoyé. Le joueur n’en est pas informé.' }); await tellAdmins();
  },
  async closeReport(uid, m) {
    if (!ADMINS.has(uid) || !/^\d{1,15}$/.test(m.id)) return;
    await q('update reports set closed_at = now() where id = $1 and closed_at is null', m.id); await tellAdmins();
  },
  async ban(uid, m, reply) {
    if (!ADMINS.has(uid) || !isUid(m.uid)) return;
    if (ADMINS.has(m.uid)) return reply({ t: 'error', text: 'Un administrateur ne peut pas être banni.' });
    const a = await one('select * from accounts where uid = $1', m.uid), days = [1, 7, 30].includes(m.days) ? m.days : null, reason = str(m.reason, 300).trim();
    if (!a || !reason) return;
    await q(`insert into bans (email, uid, name, reason, until) values ($1, $2, $3, $4, now() + make_interval(days => $5::int)) on conflict (email) do update set uid = excluded.uid, name = excluded.name, reason = excluded.reason, until = excluded.until, at = now()`, a.email, a.uid, a.name, reason, days);
    await q('delete from sessions where uid = $1', a.uid); await q('delete from inbox where sender = $1', a.uid);
    await q('update reports set closed_at = now() where target = $1 and closed_at is null', a.uid);
    send(a.uid, banMsg(await banOf(a.email))); for (const s of [...(live.get(a.uid)?.socks || [])]) s.close();
    reply({ t: 'info', text: `${a.name} est banni.` }); await tellAdmins();
  },
  async unban(uid, m, reply) {
    if (!ADMINS.has(uid) || !isUid(m.uid)) return;
    const b = await one('delete from bans where uid = $1 returning name', m.uid); if (b) reply({ t: 'info', text: `${b.name} peut à nouveau se connecter.` }); await tellAdmins();
  },
  async logout(uid, m, reply, ws) { await q('delete from sessions where hash = $1', ws.session); reply({ t: 'bye' }); ws.close(); },
  async deleteAccount(uid) {
    const pals = await friendIds(uid);
    await q('delete from friends where b = $1', uid); await q('delete from accounts where uid = $1', uid);
    send(uid, { t: 'bye', deleted: true }); for (const s of [...(live.get(uid)?.socks || [])]) s.close();
    live.delete(uid); for (const p of pals) await refresh(p);
  },
  /* Réservé à l'administrateur : le droit est vérifié ici, et non dans le launcher. */
  async publish(uid, m, reply) {
    if (!ADMINS.has(uid)) return reply({ t: 'error', text: 'Seul l’administrateur peut publier des jeux.' });
    const ok = (l, n) => (Array.isArray(l) ? l.filter((x) => x && ID.test(x.id)).slice(0, n) : []), rev = Number(m.rev);
    if (!Number.isSafeInteger(rev) || rev <= catalogue.rev) return reply({ t: 'catalogue', ...catalogue });
    const next = { rev, games: ok(m.games, 200).map(cleanGame), news: ok(m.news, 300).map(cleanNews) };
    await q('insert into catalogue (rev, body) values ($1, $2) on conflict (only_one) do update set rev = excluded.rev, body = excluded.body', rev, JSON.stringify(next));
    catalogue = next;
    await q('delete from images where not (name = any($1))', usedImages());
    sendAll({ t: 'catalogue', ...catalogue }); reply({ t: 'published', need: await missingImages() });
  },
  async image(uid, m) {
    if (!ADMINS.has(uid) || !IMG.test(m.name) || !usedImages().includes(m.name)) return;
    const b = Buffer.from(String(m.data ?? ''), 'base64');
    if (b.length > 1.5e6 || b[0] !== 0xff || b[1] !== 0xd8) return;
    await q('insert into images values ($1, $2) on conflict do nothing', m.name, b); sendAll({ t: 'catalogue', ...catalogue });
  }
};

async function enter(ws, m) {
  const bye = (msg) => { ws.guest = true; guests.add(ws); raw(ws, msg); raw(ws, { t: 'catalogue', ...catalogue }); };
  if (typeof m.session !== 'string') return bye({ t: 'error', text: 'Une nouvelle version de Tisombre est disponible. Installe-la pour retrouver tes contacts.' });
  const hash = HEX64.test(m.session) ? sha(m.session) : '';
  const s = hash && await one('update sessions set used_at = now() where hash = $1 returning uid', hash);
  if (!s) return bye({ t: 'expired' });
  const ban = await one('select b.reason, b.until from bans b join accounts a on a.email = b.email where a.uid = $1 and (b.until is null or b.until > now())', s.uid);
  if (ban) return bye({ ...banMsg(ban) });
  if (ws.readyState !== 1) return;
  const uid = s.uid, l = live.get(uid) ?? { socks: new Set(), status: 'online', game: '' };
  guests.delete(ws); ws.guest = false; ws.uid = uid; ws.session = hash; l.socks.add(ws); live.set(uid, l);
  if (['online', 'away', 'invisible'].includes(m.status)) l.status = m.status;
  l.game = str(m.game, 60);
  await q('update accounts set seen_at = now() where uid = $1', uid);
  raw(ws, await roster(uid)); news(ws); raw(ws, { t: 'catalogue', ...catalogue });
  for (const x of await q('delete from inbox where target = $1 returning n, sender, id, text, at', uid).then((r) => r.sort((a, b) => a.n - b.n))) raw(ws, { t: 'msg', from: x.sender, id: x.id, text: x.text, at: +new Date(x.at) });
  if (ADMINS.has(uid)) { raw(ws, await moderation()); const need = await missingImages(); if (need.length) raw(ws, { t: 'published', need }); }
  await refreshFriends(uid);
}

/* ---------- Mises à jour du launcher : dossier « maj » du dépôt ---------- */
const MAJ = path.join(__dirname, 'maj');
let launcher = null;
try { launcher = JSON.parse(fs.readFileSync(path.join(MAJ, 'info.json'), 'utf8')); } catch { /* aucune mise à jour publiée */ }
let android = null; // rempli par GitHub, qui fabrique l'APK
try { android = JSON.parse(fs.readFileSync(path.join(MAJ, 'android.json'), 'utf8')); } catch { /* pas encore d'application Android */ }
const news = (ws) => { if (launcher || android) raw(ws, { t: 'launcher', version: launcher?.version, android: android?.version }); };
const androidPage = () => `<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Tisombre pour Android</title><style>body{margin:0;min-height:100vh;background:radial-gradient(circle at 50% 0,#7a4a2e,#12302f 60%);color:#f8f1e2;font:17px/1.6 "Segoe UI",Roboto,sans-serif}main{max-width:560px;margin:auto;padding:64px 22px}h1{font-size:40px;line-height:1.1;margin:0 0 12px}a.b{display:block;margin:28px 0;padding:18px;border-radius:12px;background:#f4c47c;color:#2c1b04;font-size:20px;font-weight:700;text-align:center;text-decoration:none}li{margin:8px 0}p.s{color:#c3cfc3;font-size:15px}</style><main><h1>Tisombre pour Android</h1><p>Tes jeux mobiles, tes contacts et tes messages, avec le même compte que sur PC.</p>${android ? `<a class="b" href="/maj/${android.file}">Télécharger l’application</a><ol><li>Ouvre le fichier une fois téléchargé.</li><li>Si Android le demande, autorise ton navigateur à installer des applications.</li><li>Appuie sur Installer, puis ouvre Tisombre.</li></ol><p class="s">Version ${android.version}, pour Android 8 et plus récent.</p>` : '<p>L’application arrive bientôt.</p>'}</main></html>`;

/* ---------- Pages ---------- */
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const privacy = `<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Confidentialité de Tisombre</title><style>body{margin:0;background:#12302f;color:#f8f1e2;font:17px/1.6 "Segoe UI",sans-serif}main{max-width:680px;margin:auto;padding:56px 22px}h1{font-size:38px;line-height:1.1}h2{font-size:21px;margin:34px 0 6px}a{color:#f4c47c}</style><main><h1>Confidentialité</h1>
<p>Cette page explique ce que Tisombre garde sur toi, pourquoi, et comment tout effacer.</p>
<h2>Ce qui est enregistré</h2><p>Ton adresse e-mail, ton pseudo, la date de création de ton compte et de ta dernière connexion, ta liste de contacts, tes demandes d’ami et les joueurs que tu as bloqués. Ton adresse IP est utilisée en mémoire, pendant une journée au plus, pour empêcher les abus.</p>
<h2>À quoi ça sert</h2><p>Uniquement à faire fonctionner ton compte et tes contacts, et à protéger les joueurs. Il n’y a ni publicité, ni revente, ni lettre d’information. Ton e-mail n’est jamais montré aux autres joueurs ; ton pseudo, ton état et le jeu en cours le sont à tes contacts.</p>
<h2>Tes messages</h2><p>Un message est gardé sur le serveur seulement si ton contact est hors ligne : il est effacé dès qu’il est remis, ou après 30 jours. Les conversations restent sur vos ordinateurs. Les messages sont chiffrés pendant le transport, mais pas de bout en bout.</p>
<h2>Signalements et bannissements</h2><p>Si un joueur te signale, l’éditeur reçoit le motif, ton pseudo et, si la personne le choisit, les derniers messages de votre conversation. Un signalement traité est effacé après 180 jours. En cas de bannissement, ton e-mail, ton pseudo et la raison sont gardés pendant toute sa durée, même si le compte est supprimé. Tu peux le contester en écrivant à l’adresse ci-dessous.</p>
<h2>Combien de temps</h2><p>Tant que ton compte existe. Un compte inutilisé pendant deux ans est supprimé.</p>
<h2>Qui y a accès</h2><p>L’éditeur de Tisombre et ses prestataires techniques : Render (serveur), Neon (base de données) et Brevo (envoi des codes).</p>
<h2>Tes droits</h2><p>Tu peux supprimer ton compte à tout moment dans Tisombre : Réglages, puis Supprimer mon compte. L’effacement est immédiat. Pour consulter, corriger ou récupérer tes données, écris à <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a>. Tu peux aussi t’adresser à l’Autorité de protection des données de ton pays.</p>
<h2>Âge</h2><p>Il faut avoir au moins 13 ans pour créer un compte, ou l’accord d’un parent si la loi de ton pays demande un âge plus élevé.</p></main></html>`;

const server = http.createServer(async (req, res) => {
  try {
    if (req.url === '/confidentialite') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" }); return res.end(privacy); }
    if (req.url === '/android') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" }); return res.end(androidPage()); }
    if (req.url.startsWith('/maj/')) {
      const name = req.url.slice(5);
      if (launcher && name === 'info.json') { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); return res.end(JSON.stringify(launcher)); }
      if (android && name === 'android.json') { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); return res.end(JSON.stringify(android)); }
      if (android && name === android.file) { const b = await fs.promises.readFile(path.join(MAJ, path.basename(android.file))); res.writeHead(200, { 'content-type': 'application/vnd.android.package-archive', 'content-disposition': 'attachment; filename="Tisombre.apk"', 'content-length': b.length, 'cache-control': 'no-cache' }); return res.end(b); }
      if (launcher && name === launcher.file) { const b = await fs.promises.readFile(path.join(MAJ, path.basename(launcher.file))); res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': b.length, 'cache-control': 'no-cache' }); return res.end(b); }
      res.writeHead(404); return res.end();
    }
    if (req.url.startsWith('/image/')) {
      const name = req.url.slice(7), r = IMG.test(name) && await one('select data from images where name = $1', name);
      if (!r) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=31536000, immutable' }); return res.end(r.data);
    }
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Le serveur Tisombre est en ligne.');
  } catch (e) { console.error(e.message); res.writeHead(500); res.end(); }
});

const wss = new WebSocketServer({ server, maxPayload: 2.2 * 1024 * 1024 });
wss.on('connection', (ws, req) => {
  ws.ip = String(req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress).slice(0, 60);
  ws.alive = true;
  let budget = 30, chain = Promise.resolve();
  const refill = setInterval(() => { budget = Math.min(30, budget + 5); }, 1000);
  const idle = setTimeout(() => { if (!ws.uid && !ws.guest) ws.close(); }, 15000);
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  const handle = async (m) => {
    const reply = (x) => raw(ws, x);
    if (m.t === 'hello' && !ws.uid) return enter(ws, m);
    if (m.t === 'guest' && !ws.uid) { ws.guest = true; guests.add(ws); reply({ t: 'guest', adminSet: ADMINS.size > 0 }); news(ws); return reply({ t: 'catalogue', ...catalogue }); }
    if (!ws.uid && Object.hasOwn(auth, m.t)) return auth[m.t](ws, m);
    if (ws.uid && Object.hasOwn(actions, m.t)) return actions[m.t](ws.uid, m, reply, ws);
  };
  ws.on('message', (data) => {
    if (--budget < 0) return ws.close(1008, 'Trop de messages');
    if (data.length > 32 * 1024 && !(ws.uid && ADMINS.has(ws.uid))) return ws.close(1009, 'Message trop long');
    let m; try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== 'object') return;
    chain = chain.then(() => handle(m)).catch((e) => { console.error(m.t, e.message); raw(ws, { t: 'error', text: 'Le serveur a eu un problème. Réessaie dans un instant.' }); });
  });
  ws.on('close', () => {
    clearInterval(refill); clearTimeout(idle);
    chain.then(async () => {
      guests.delete(ws); const l = ws.uid && live.get(ws.uid);
      if (!l || !l.socks.delete(ws) || l.socks.size) return;
      live.delete(ws.uid); await refreshFriends(ws.uid);
    }).catch((e) => console.error(e.message));
  });
});
setInterval(() => { for (const s of wss.clients) { if (!s.alive) { s.terminate(); continue; } s.alive = false; s.ping(); } }, 30000);

async function clean() {
  await q("delete from codes where expires_at < now()"); await q("delete from inbox where at < now() - interval '30 days'");
  await q("delete from sessions where used_at < now() - interval '180 days'");
  await q("delete from reports where closed_at < now() - interval '180 days'"); await q('delete from bans where until < now()');
  await q("with gone as (delete from accounts where seen_at < now() - interval '2 years' and not (uid = any($1)) returning uid) delete from friends where b in (select uid from gone)", [...ADMINS]);
}
(async () => {
  for (let i = 1; ; i++) {
    try { await db.query(SCHEMA); break; } catch (e) { console.error('Base de données injoignable :', e.message); if (i === 8) process.exit(1); await new Promise((r) => setTimeout(r, 3000)); }
  }
  const c = await one('select body from catalogue'); if (c) catalogue = c.body;
  await clean(); setInterval(() => clean().catch((e) => console.error(e.message)), 864e5);
  server.listen(PORT, () => console.log(`Serveur Tisombre prêt sur le port ${PORT}`));
})();
