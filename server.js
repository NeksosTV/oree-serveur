/* Serveur des contacts d'Orée : amis, présence et messages.
   L'identité d'un joueur est calculée à partir de sa clé secrète, donc personne ne peut
   prendre celle d'un autre, et les amitiés se reconstruisent même si le serveur perd ses données. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8787;
const FILE = process.env.DATA_FILE || path.join(__dirname, 'donnees.json');
let users = {}; // uid -> { name, friends:[], requests:[], inbox:[] }
try { users = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { /* premier démarrage */ }

/* Administrateurs : identifiants complets, séparés par des virgules, dans la variable ADMIN_ID. */
const ADMINS = new Set(String(process.env.ADMIN_ID || '').toLowerCase().split(/[\s,;]+/).filter((x) => /^[0-9a-f]{32}$/.test(x)));
if (process.env.ADMIN_ID && !ADMINS.size) console.error('ADMIN_ID n’est pas valide : copie l’identifiant complet depuis les réglages d’Orée.');
const CAT_FILE = path.join(path.dirname(FILE), 'catalogue.json'), IMG_DIR = path.join(path.dirname(FILE), 'images');
let catalogue = { rev: 0, games: [], news: [] };
try { catalogue = JSON.parse(fs.readFileSync(CAT_FILE, 'utf8')); } catch { /* pas encore publié */ }
const IMG = /^[0-9a-f-]{36}\.jpg$/, ID = /^[\w-]{1,40}$/;
const str = (v, n) => String(v ?? '').slice(0, n);
const httpsOnly = (v) => { try { const u = new URL(v); return u.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(u.hostname) ? u.toString() : ''; } catch { return ''; } };
const cleanGame = (g) => ({ id: g.id, name: str(g.name, 60), desc: str(g.desc, 260), genre: str(g.genre, 30), status: str(g.status, 20), scene: str(g.scene, 20), image: IMG.test(g.image) ? g.image : '', url: httpsOnly(g.url), version: str(g.version, 20), args: str(g.args, 300) });
const cleanNews = (n) => ({ id: n.id, gameId: str(n.gameId, 40), title: str(n.title, 80), text: str(n.text, 4000), at: Number(n.at) || Date.now() });
const missingImages = () => [...new Set(catalogue.games.map((g) => g.image).filter(Boolean))].filter((i) => !fs.existsSync(path.join(IMG_DIR, i)));
function sendAll(msg) { for (const uid of live.keys()) send(uid, msg); }

let timer = null;
function save() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    fs.writeFile(FILE + '.tmp', JSON.stringify(users), (e) => {
      if (e) return console.error('Sauvegarde impossible :', e.message);
      fs.rename(FILE + '.tmp', FILE, () => {});
    });
  }, 800);
}

const live = new Map(); // uid -> { socks:Set, status, game }
const UID = /^[0-9a-f]{32}$/;
const known = (u) => typeof u === 'string' && UID.test(u) && Object.hasOwn(users, u);
const cleanName = (n) => String(n ?? '').replace(/[\p{C}#]/gu, '').trim().slice(0, 20);
const codeOf = (uid) => users[uid].name + '#' + uid.slice(0, 8).toUpperCase();
const mutual = (a, b) => known(a) && known(b) && users[a].friends.includes(b) && users[b].friends.includes(a);
const pull = (arr, v) => { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); };
const put = (arr, v) => { if (!arr.includes(v)) arr.push(v); };

function presence(uid) {
  const l = live.get(uid);
  if (!l || l.status === 'invisible') return { status: 'offline', game: '' };
  return { status: l.status, game: l.game };
}
function send(uid, msg) {
  const l = live.get(uid);
  if (l) for (const s of l.socks) if (s.readyState === 1) s.send(JSON.stringify(msg));
}
function roster(uid) {
  const me = users[uid];
  return {
    t: 'roster', uid, code: codeOf(uid), admin: ADMINS.has(uid), adminSet: ADMINS.size > 0,
    friends: me.friends.filter((f) => mutual(uid, f)).map((f) => ({ uid: f, name: users[f].name, code: codeOf(f), ...presence(f) })),
    // Amis que le serveur n'a pas encore revus depuis un redémarrage
    waiting: me.friends.filter((f) => !known(f)),
    requests: me.requests.filter(known).map((r) => ({ uid: r, name: users[r].name, code: codeOf(r) }))
  };
}
function refresh(uid) { if (live.has(uid)) send(uid, roster(uid)); }
function refreshFriends(uid) { for (const f of users[uid].friends) if (mutual(uid, f)) refresh(f); }

const actions = {
  /* Réservé à l'administrateur : c'est ici, et non dans le launcher, que le droit est vérifié. */
  publish(uid, m, reply) {
    if (!ADMINS.has(uid)) return reply({ t: 'error', text: 'Seul l’administrateur peut publier des jeux.' });
    const ok = (l, n) => (Array.isArray(l) ? l.filter((x) => x && ID.test(x.id)).slice(0, n) : []);
    const rev = Number(m.rev);
    if (!Number.isSafeInteger(rev) || rev <= catalogue.rev) return reply({ t: 'catalogue', ...catalogue });
    catalogue = { rev, games: ok(m.games, 200).map(cleanGame), news: ok(m.news, 300).map(cleanNews) };
    fs.writeFileSync(CAT_FILE + '.tmp', JSON.stringify(catalogue)); fs.renameSync(CAT_FILE + '.tmp', CAT_FILE);
    const used = new Set(catalogue.games.map((g) => g.image));
    try { for (const f of fs.readdirSync(IMG_DIR)) if (!used.has(f)) fs.rmSync(path.join(IMG_DIR, f)); } catch { /* aucune image */ }
    sendAll({ t: 'catalogue', ...catalogue });
    reply({ t: 'published', need: missingImages() });
  },
  image(uid, m) {
    if (!ADMINS.has(uid) || !IMG.test(m.name) || !missingImages().includes(m.name)) return;
    const b = Buffer.from(String(m.data ?? ''), 'base64');
    if (b.length > 1.5e6 || b[0] !== 0xff || b[1] !== 0xd8) return;
    fs.mkdirSync(IMG_DIR, { recursive: true }); fs.writeFileSync(path.join(IMG_DIR, m.name), b);
    sendAll({ t: 'catalogue', ...catalogue });
  },
  status(uid, m) {
    const l = live.get(uid);
    if (['online', 'away', 'invisible'].includes(m.status)) l.status = m.status;
    l.game = String(m.game ?? '').slice(0, 60);
    const n = cleanName(m.name);
    if (n.length >= 2 && n !== users[uid].name) { users[uid].name = n; save(); refresh(uid); }
    refreshFriends(uid);
  },
  add(uid, m, reply) {
    const part = /#([0-9a-f]{8})$/i.exec(String(m.code ?? '').trim());
    if (!part) return reply({ t: 'error', text: 'Ce code est incomplet. Il ressemble à Pseudo#1A2B3C4D.' });
    const found = Object.keys(users).filter((u) => u.startsWith(part[1].toLowerCase()));
    if (found.length !== 1) return reply({ t: 'error', text: 'Aucun joueur avec ce code. Demande-lui d’ouvrir son launcher une fois, puis réessaie.' });
    const other = found[0];
    if (other === uid) return reply({ t: 'error', text: 'C’est ton propre code. Envoie-le à un ami pour qu’il t’ajoute.' });
    if (mutual(uid, other)) return reply({ t: 'error', text: `${users[other].name} est déjà dans tes contacts.` });
    if (users[uid].requests.includes(other)) return actions.accept(uid, { uid: other });
    if (users[other].requests.length < 200) put(users[other].requests, uid);
    save(); refresh(other);
    reply({ t: 'info', text: `Demande envoyée à ${users[other].name}.` });
  },
  accept(uid, m) {
    if (!known(m.uid) || !users[uid].requests.includes(m.uid)) return;
    pull(users[uid].requests, m.uid); pull(users[m.uid].requests, uid);
    put(users[uid].friends, m.uid); put(users[m.uid].friends, uid);
    save(); refresh(uid); refresh(m.uid);
    send(m.uid, { t: 'info', text: `${users[uid].name} a accepté ta demande.` });
  },
  decline(uid, m) { pull(users[uid].requests, m.uid); save(); refresh(uid); },
  remove(uid, m) {
    pull(users[uid].friends, m.uid);
    if (known(m.uid)) { pull(users[m.uid].friends, uid); refresh(m.uid); }
    save(); refresh(uid);
  },
  msg(uid, m, reply) {
    const text = String(m.text ?? '').trim().slice(0, 2000), id = String(m.id ?? '').slice(0, 40);
    if (!text) return;
    if (!mutual(uid, m.to)) return reply({ t: 'failed', id, to: String(m.to ?? '') });
    const out = { t: 'msg', from: uid, id, text, at: Date.now() };
    if (live.has(m.to)) send(m.to, out);
    else { const box = users[m.to].inbox; box.push(out); if (box.length > 200) box.shift(); save(); }
    reply({ t: 'sent', id, to: m.to });
  }
};

const server = http.createServer((req, res) => {
  const name = req.url.startsWith('/image/') ? req.url.slice(7) : '';
  if (name) return fs.readFile(IMG.test(name) ? path.join(IMG_DIR, name) : '', (e, b) => {
    if (e) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=31536000, immutable' }); res.end(b);
  });
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('Le serveur de contacts Orée est en ligne.');
});
const wss = new WebSocketServer({ server, maxPayload: 2.2 * 1024 * 1024 });

wss.on('connection', (ws) => {
  let uid = null, budget = 30;
  ws.alive = true;
  const reply = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
  const refill = setInterval(() => { budget = Math.min(30, budget + 5); }, 1000);
  const hello = setTimeout(() => { if (!uid) ws.close(); }, 10000);
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', (raw) => {
    if (--budget < 0) return ws.close(1008, 'Trop de messages');
    if (raw.length > 32 * 1024 && !(uid && ADMINS.has(uid))) return ws.close(1009, 'Message trop long');
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello' && !uid) {
      const name = cleanName(m.name);
      if (typeof m.token !== 'string' || !/^[0-9a-f]{64}$/.test(m.token) || name.length < 2) return ws.close(1008, 'Identité refusée');
      uid = crypto.createHash('sha256').update(m.token).digest('hex').slice(0, 32);
      const me = users[uid] ??= { name, friends: [], requests: [], inbox: [] };
      me.name = name;
      for (const f of (Array.isArray(m.friends) ? m.friends.slice(0, 500) : [])) if (typeof f === 'string' && UID.test(f) && f !== uid) put(me.friends, f);
      me.friends = me.friends.filter((f) => !known(f) || users[f].friends.includes(uid) || f === uid);
      const l = live.get(uid) ?? { socks: new Set(), status: 'online', game: '' };
      l.socks.add(ws); live.set(uid, l);
      if (['online', 'away', 'invisible'].includes(m.status)) l.status = m.status;
      l.game = String(m.game ?? '').slice(0, 60);
      reply(roster(uid));
      reply({ t: 'catalogue', ...catalogue });
      if (ADMINS.has(uid) && missingImages().length) reply({ t: 'published', need: missingImages() });
      for (const x of me.inbox) reply(x);
      me.inbox = [];
      save(); refreshFriends(uid);
      return;
    }
    if (uid && Object.hasOwn(actions, m.t)) actions[m.t](uid, m, reply);
  });
  ws.on('close', () => {
    clearInterval(refill); clearTimeout(hello);
    const l = uid && live.get(uid);
    if (!l) return;
    l.socks.delete(ws);
    if (!l.socks.size) { live.delete(uid); refreshFriends(uid); }
  });
});
setInterval(() => { for (const s of wss.clients) { if (!s.alive) { s.terminate(); continue; } s.alive = false; s.ping(); } }, 30000);
server.listen(PORT, () => console.log(`Serveur Orée prêt sur le port ${PORT}`));
