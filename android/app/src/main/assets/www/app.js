/* Tisombre : l'interface. Dans l'application Windows, window.oree donne accès au système ;
   dans un navigateur, il est absent et la page devient un aperçu avec des contacts d'exemple. */
'use strict';
{
const sys = window.oree || null;
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 16);
const ICON = {
  pause: '<path d="M8 5v14M16 5v14"/>', play: '<path d="M7 4.5v15l12-7.5z"/>', plus: '<path d="M12 5v14M5 12h14"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-4 3-6 6.500-6s5.900 2 6.500 6M16 4.800a3.500 3.500 0 0 1 0 6.400M18 14.500c2 .8 3.200 2.600 3.500 5.500"/>',
  games: '<path d="M7 8h10a5 5 0 0 1 4.800 6.400l-.6 2.200a2.400 2.400 0 0 1-4.200.9L15.500 15.500h-7L7 17.500a2.400 2.400 0 0 1-4.200-.9l-.6-2.200A5 5 0 0 1 7 8zM8 10.500v3M6.500 12h3M16 11v.01M17.500 13v.01"/>', grid: '<path d="M4 4h6.500v6.500H4zM13.500 4H20v6.500h-6.500zM4 13.500h6.500V20H4zM13.500 13.500H20V20h-6.500z"/>', trash: '<path d="M4 7h16M9.500 7V4h5v3M6.500 7l1 13h9l1-13M10 11v5.500M14 11v5.500"/>', shield: '<path d="M12 3l7.500 3v5.500c0 4.700-3.100 8-7.500 9.500-4.400-1.500-7.500-4.800-7.500-9.500V6z"/>',
  gear: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.700"/><circle cx="8" cy="17" r="2.700"/>',
  down: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>', back: '<path d="M15 5l-7 7 7 7"/>', send: '<path d="M4 12h15M13 6l6 6-6 6"/>', more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  min: '<path d="M4 12h16"/>', max: '<rect x="5" y="5" width="14" height="14"/>', x: '<path d="M5 5l14 14M19 5L5 19"/>', folder: '<path d="M3 6h6l2 2h10v11H3z"/>', book: '<path d="M5 4h14v16H5zM9 9h6M9 13h6"/>'
};
const ico = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const mobile = !!sys?.mobile; // vrai dans l'application Android
const STATUS = ['En création', 'En test', 'Disponible'];

/* ---------- État ---------- */
const blank = () => ({ v: 1, games: [], journal: [], profile: { name: '', status: 'online' }, friends: [], chats: {}, unread: {}, settings: { server: '', tray: false, login: false, installDir: '', panel: true }, selected: null, role: '', catRev: 0, catSig: '' });
let S = blank(), token = '', session = '', myEmail = '', blocked = [], login = null, update = null, mod = { reports: [], bans: [] }, view = 'jeux', chatWith = null, search = '', filter = '', running = new Set(), progress = {}, requests = [], myCode = '', net = 'none', drafts = {}, installRoot = '', version = '', myUid = '', defaultServer = '';
/* role : 'admin' publie les jeux, 'joueur' les reçoit, 'libre' tant que le serveur n'a pas d'administrateur. */
const server = () => S.settings.server || defaultServer;
const isAdmin = () => !sys || (!!server() && S.role === 'admin');
const canAdd = () => isAdmin() || !server() || S.role === 'libre';
const canEdit = (x) => canAdd() || !x.cat;
const samples = () => [
  { name: 'Les Veilleurs du col', scene: 'vallee', genre: 'Aventure', status: 'En création', desc: 'Une poignée de gardiens tient la dernière route ouverte avant l’hiver.' },
  { name: 'Terres rousses', scene: 'dunes', genre: 'Exploration', status: 'En test', desc: 'Traverse un désert sans carte, sous une planète qui ne se couche jamais.' },
  { name: 'Quartier haut', scene: 'cite', genre: 'Enquête', status: 'En création', desc: 'Une nuit de pluie, un immeuble, et quarante voisins qui mentent tous un peu.' },
  { name: 'Sous la cloche', scene: 'abysses', genre: 'Survie', status: 'En création', desc: 'Répare ta station avant que l’air ne manque, à quatre mille mètres de fond.' },
  { name: 'Nuit polaire', scene: 'givre', genre: 'Gestion', status: 'En création', desc: 'Garde ton refuge allumé pendant cent jours sans soleil.' }
].map((g) => ({ id: uid(), args: '', exe: '', url: '', version: '', image: '', seconds: 0, lastPlayed: 0, sample: true, ...g }));

let saveTimer;
function saveNow() {
  clearTimeout(saveTimer); saveTimer = null;
  if (sys) sys.save(S); else try { localStorage.setItem('oree', JSON.stringify(S)); } catch { /* aperçu sans mémoire */ }
}
const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400); };
addEventListener('beforeunload', () => { if (saveTimer) saveNow(); });
const game = (id = S.selected) => S.games.find((g) => g.id === id);

/* ---------- Windows et Android ---------- */
/* Un jeu existe pour « pc », « mobile » ou les deux. Chaque appareil ne lit que son lien et sa version. */
const has = (g, p) => (g.platforms || 'pc').split(' ').includes(p);
const local = (g) => has(g, 'local'); // jeu personnel, jamais publié
const mine = (g) => (mobile ? has(g, 'mobile') : has(g, 'pc') || local(g));
const link = (g) => (mobile ? g.apk : g.url), ver = (g) => (mobile ? g.apkVersion : g.version);
/* La rangée du bas : les jeux de cet appareil. Sur PC, l'administrateur y garde aussi ses jeux Android. */
const shelf = () => S.games.filter((x) => mine(x) || x.id === S.selected || (!mobile && canAdd()));
const where = (g) => local(g) ? 'Sur ce PC' : [has(g, 'pc') && 'Windows', has(g, 'mobile') && 'Android'].filter(Boolean).join(' et ');

/* ---------- Images et vidéo ---------- */
/* pics : les images présentes ici ; wants : celles que le jeu devrait avoir, même pas encore téléchargées. */
const pics = (g) => (g.images?.length ? g.images : g.image ? [g.image] : []);
const wants = (g) => (g.wantImages?.length ? g.wantImages : pics(g).length ? pics(g) : g.wantImage ? [g.wantImage] : []);
function setPics(g, want, have) { g.wantImages = want; g.images = want.filter((n) => have.has(n)); g.image = g.images[0] || ''; delete g.wantImage; }

/* ---------- Catalogue ---------- */
const PUB = ['id', 'name', 'desc', 'genre', 'status', 'scene', 'image', 'url', 'version', 'args', 'platforms', 'apk', 'apkVersion'];
const buildCat = () => {
  const games = S.games.filter((g) => g.published && !local(g)).map((g) => ({ ...Object.fromEntries(PUB.map((k) => [k, g[k] || ''])), image: wants(g)[0] || '', images: wants(g), video: /^https?:/.test(g.video || '') ? g.video : '' }));
  const ids = new Set(games.map((g) => g.id));
  return { games, news: S.journal.filter((j) => j.published && ids.has(j.gameId)).map(({ id, gameId, title, text, at }) => ({ id, gameId, title, text, at })) };
};
const pushCat = () => say({ t: 'publish', rev: S.catRev, ...buildCat() });
/* Après chaque changement de l'administrateur : publie si ce que voient les joueurs a changé. */
function publish() {
  if (!sys || !isAdmin()) return;
  const sig = JSON.stringify(buildCat());
  if (sig === (S.catSig || '{"games":[],"news":[]}')) return;
  S.catSig = sig; S.catRev = Math.max(Date.now(), S.catRev + 1); save();
  if (net !== 'on' || !pushCat()) toast('Hors connexion : les joueurs verront ce changement à ta prochaine connexion.');
}
function mergeCat(m) {
  const admin = isAdmin(), seen = new Set(m.games.map((g) => g.id)), before = new Map(S.games.map((g) => [g.id, g])), fresh = [];
  const list = m.games.map((r) => {
    let g = before.get(r.id);
    if (!g) { g = { id: r.id, exe: '', image: '', seconds: 0, lastPlayed: 0 }; if (S.catRev && mine(r)) fresh.push(r.name); }
    const have = new Set(pics(g)), mine2 = /^local:/.test(g.video || '') && !r.video ? g.video : r.video || '';
    Object.assign(g, r, { video: mine2, published: true, cat: true }); setPics(g, r.images?.length ? r.images : r.image ? [r.image] : [], have);
    if (!SCENES[g.scene]) g.scene = 'vallee';
    return g;
  });
  for (const g of S.games) {
    if (seen.has(g.id)) continue;
    if (!g.cat || admin) { g.published = false; list.push(g); }
    else if (g.installed || running.has(g.id) || progress[g.id]) { g.url = ''; g.apk = ''; g.published = false; list.push(g); } // retiré du catalogue, mais encore sur ce PC
  }
  S.games = list;
  const notes = new Set(m.news.map((n) => n.id));
  S.journal = [...m.news.map((n) => ({ ...n, published: true, cat: true })), ...S.journal.filter((j) => !notes.has(j.id) && (!j.cat || admin)).map((j) => ({ ...j, published: false }))];
  S.catRev = m.rev; S.catSig = JSON.stringify(buildCat()); save();
  if (!admin && fresh.length) toast(fresh.length === 1 ? `Nouveau jeu : ${fresh[0]}` : `${fresh.length} nouveaux jeux dans ta bibliothèque.`);
  if (!dlg.open || !admin) draw();
}
async function getImages() {
  if (!server()) return;
  const base = serverUrl()?.replace(/^ws/, 'http'); let got = false;
  // D'abord l'image principale de chaque jeu, puis toutes celles du jeu ouvert.
  const todo = S.games.map((g) => [g, wants(g).slice(0, 1)]); if (game()) todo.push([game(), wants(game())]);
  for (const [g, list] of todo) {
    const have = new Set(pics(g)); let more = false;
    for (const name of list) if (!have.has(name) && await sys.fetchImage({ base, name })) { have.add(name); more = true; }
    if (more) { setPics(g, wants(g), new Set([...have, ...pics(g)])); got = true; } // un autre passage a pu en ajouter entre-temps
  }
  if (got) { save(); draw(); }
}

function toast(text) {
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = text; $('#toasts').append(d);
  while ($('#toasts').children.length > 3) $('#toasts').firstChild.remove();
  setTimeout(() => d.remove(), 5200);
}
const imgUrl = (name) => (mobile ? '/img/' : 'oree-img://img/') + encodeURIComponent(name);
const cover = (g, w, h) => `background-image:url('${g.image ? imgUrl(g.image) : sceneThumb(g.scene, g.id, w, h)}')`;
function played(s) { if (!s) return 'Jamais lancé'; if (s < 60) return 'Moins d’une minute'; const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`; }
const day = (t) => new Date(t).toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', year: 'numeric' });
const clock = (t) => new Date(t).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit' });
const size = (b) => (b > 1e9 ? (b / 1e9).toFixed(2).replace('.', ',') + ' Go' : Math.round(b / 1e6) + ' Mo');

/* ---------- Décor animé ---------- */
const stage = $('#stage'), canvas = $('#scene'), pen = canvas.getContext('2d');
let scene = null, sceneKey = '', px = 0, py = 0, tx = 0, ty = 0;
const calm = matchMedia('(prefers-reduced-motion:reduce)');
function setWorld(force) {
  if (mobile) sys.theme((SCENES[game()?.scene] || SCENES.vallee).deep);
  const g = game(), type = g ? g.scene : 'vallee', seed = g ? g.id : 'accueil', T = SCENES[type] || SCENES.vallee;
  for (const [k, v] of [['--deep', T.deep], ['--panel', T.panel], ['--ink', T.ink], ['--soft', T.soft], ['--accent', T.accent], ['--on', T.on]]) document.documentElement.style.setProperty(k, v);
  showMedia(g);
  const r = Math.min(devicePixelRatio || 1, 1.5), w = Math.round(innerWidth * r), h = Math.round(innerHeight * r), key = [type, seed, w, h, g && g.image].join();
  if (key === sceneKey) return;
  const changed = sceneKey && !force; sceneKey = key;
  canvas.width = w; canvas.height = h; scene = buildScene(type, w, h, seed); paintScene(pen, scene, performance.now() / 1000, px, py);
  if (changed) { stage.classList.remove('swap'); void stage.offsetWidth; stage.classList.add('swap'); }
}
let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden || calm.matches || !scene || view !== 'jeux' || running.size || now - last < 30 || media.shown) return;
  last = now; px += (tx - px) * .06; py += (ty - py) * .06;
  paintScene(pen, scene, now / 1000, px, py);
}
addEventListener('pointermove', (e) => { tx = e.clientX / innerWidth * 2 - 1; ty = e.clientY / innerHeight * 2 - 1; });
/* Les images du jeu défilent en fond ; s'il y a une vidéo, elle les remplace dès qu'elle est prête. */
const media = { key: null, list: [], i: 0, side: 0, shown: false, film: false, paused: false }, slides = [...document.querySelectorAll('.slide')], reel = $('#film');
function showMedia(g) {
  const list = g ? pics(g) : [], key = [g?.id, list.join(), g?.video || ''].join('|');
  if (key === media.key) return playMedia();
  const same = media.game === g?.id && !media.film; // de nouvelles images viennent d'arriver
  Object.assign(media, { key, list, game: g?.id, film: false, shown: list.length > 0 }); if (!same) { media.i = 0; media.paused = false; }
  reel.classList.remove('on'); reel.removeAttribute('src'); reel.load();
  if (list.length) slideTo(Math.min(media.i, list.length - 1)); else for (const s of slides) s.classList.remove('on', 'top');
  if (g?.video && !calm.matches) loadFilm(g.video, key);
}
async function slideTo(i) {
  const key = media.key, el = slides[media.side ^ 1]; media.i = i; media.at = performance.now(); drawSlides();
  el.style.setProperty('transition', 'none', 'important'); el.classList.remove('on', 'top'); void el.offsetWidth; el.style.transition = '';
  el.src = imgUrl(media.list[i]); try { await el.decode(); } catch { if (!el.naturalWidth) return; }
  if (key !== media.key || media.i !== i) return;
  // La nouvelle image apparaît par-dessus l'ancienne, qui ne part qu'une fois cachée.
  const old = slides[media.side]; old.classList.remove('top'); el.classList.add('on', 'top'); media.side ^= 1;
  setTimeout(() => { if (!old.classList.contains('top')) old.classList.remove('on'); }, 1300);
}
async function loadFilm(url, key) {
  let src = url;
  if (mobile) { if (await sys.metered()) return; } // pas de vidéo sur les données mobiles
  else if (sys) { const n = await sys.video(url); if (!n) return; src = 'oree-img://film/' + encodeURIComponent(n); }
  if (key !== media.key) return;
  reel.src = src;
}
reel.addEventListener('canplay', () => { if (!reel.getAttribute('src') || media.film) return; media.film = media.shown = true; reel.classList.add('on'); drawSlides(); playMedia(); });
reel.addEventListener('error', () => { if (!reel.getAttribute('src')) return; media.film = false; media.shown = media.list.length > 0; reel.classList.remove('on'); drawSlides(); });
const awake = () => !document.hidden && view === 'jeux' && !running.size && !media.paused;
function playMedia() { if (media.film && awake()) reel.play().catch(() => {}); else reel.pause(); }
document.addEventListener('visibilitychange', playMedia);
setInterval(() => { if (!media.film && media.list.length > 1 && awake() && !dlg.open && performance.now() - media.at > 6000) slideTo((media.i + 1) % media.list.length); }, 250); // même si les animations de Windows sont coupées : un fondu lent, avec un bouton pour l'arrêter
function drawSlides() {
  const box = $('#slides'); if (!box) return;
  const many = !media.film && media.list.length > 1; box.hidden = !many && !media.film; if (box.hidden) return;
  const label = media.film ? 'la vidéo' : 'le défilement';
  box.innerHTML = `<button class="stop" data-do="pause" aria-label="${media.paused ? 'Reprendre' : 'Arrêter'} ${label}" title="${media.paused ? 'Reprendre' : 'Arrêter'} ${label}">${ico(media.paused ? 'play' : 'pause')}</button>` + (many ? media.list.map((_, i) => `<button class="dot" data-do="slide" data-i="${i}" aria-label="Image ${i + 1} sur ${media.list.length}" ${i === media.i ? 'aria-current="true"' : ''}></button>`).join('') : '');
}
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => setWorld(true), 160); });

/* ---------- Barre ---------- */
const unreadTotal = () => (sys && server() && !session) ? 0 : Object.values(S.unread).reduce((a, b) => a + b, 0) + requests.length;
const narrow = () => innerWidth <= 1000;
let drawer = false;
function drawBar() {
  if (mobile) return drawTabs();
  $('#nav').innerHTML = [['jeux', 'Jeux'], ['biblio', 'Bibliothèque'], ['journal', 'Journal'], ...(sys && isAdmin() && session ? [['moderation', 'Modération']] : [])].map(([k, l]) => `<button data-do="go" data-v="${k}" ${view === k ? 'aria-current="page"' : ''}>${l}${k === 'moderation' && mod.reports.length ? `<b class="count">${mod.reports.length}</b>` : ''}</button>`).join('');
  const n = unreadTotal(), open = narrow() ? drawer : S.settings.panel;
  $('#tools').innerHTML = (sys ? '' : '<span class="note">Aperçu : jeux et contacts d’exemple</span>') +
    (update ? '<button class="btn main upd" data-do="update">Mettre à jour</button>' : '') +
    `<button class="tool" data-do="panel" aria-label="Contacts" title="Contacts" aria-pressed="${open}">${ico('people')}${n ? `<b>${n}</b>` : ''}</button>
     <button class="tool" data-do="settings" aria-label="Réglages" title="Réglages">${ico('gear')}</button>` +
    (sys ? `<div class="win"><button data-do="win" data-v="min" aria-label="Réduire">${ico('min')}</button><button data-do="win" data-v="max" aria-label="Agrandir">${ico('max')}</button><button data-do="win" data-v="close" aria-label="Fermer">${ico('x')}</button></div>` : '');
  $('#people').hidden = !open; document.body.classList.toggle('solo', !open);
}

/* Sur mobile : la navigation est en bas et les contacts prennent tout l'écran. */
function drawTabs() {
  const n = unreadTotal(), tab = (attrs, icon, label, on, count) => `<button ${attrs} ${on ? 'aria-current="page"' : ''}>${ico(icon)}<span>${label}</span>${count ? `<b>${count}</b>` : ''}</button>`;
  $('#nav').innerHTML = [['jeux', 'games', 'Jeux'], ['biblio', 'grid', 'Bibliothèque'], ['journal', 'book', 'Journal'], ...(isAdmin() && session ? [['moderation', 'shield', 'Modération', mod.reports.length]] : [])]
    .map(([k, i, l, c]) => tab(`data-do="go" data-v="${k}"`, i, l, view === k && !drawer, c)).join('') + tab('data-do="panel"', 'people', 'Contacts', drawer, n);
  $('#tools').innerHTML = (update ? '<button class="btn main upd" data-do="update">Mettre à jour</button>' : '') + `<button class="tool" data-do="settings" aria-label="Réglages">${ico('gear')}</button>`;
  $('#people').hidden = !drawer; document.body.classList.add('solo');
}
/* Bouton Retour d'Android : ferme ce qui est ouvert, puis revient aux jeux. */
window.tisombreBack = () => {
  if (dlg.open) { dlg.close(); return true; }
  if (drawer && chatWith) { chatWith = null; drawPeople(); return true; }
  if (drawer) { drawer = false; drawBar(); return true; }
  if (view !== 'jeux') { view = 'jeux'; draw(); return true; }
  return false;
};

/* ---------- Vues ---------- */
function mainAction(g) {
  const p = progress[g.id];
  if (p) {
    const pc = p.total ? Math.floor(p.got / p.total * 100) : 0;
    const label = p.step ? 'Installation des fichiers' : p.total ? `${size(p.got)} sur ${size(p.total)}` : size(p.got);
    const rate = p.step ? '' : p.speed ? `${(p.speed / 1e6).toFixed(1).replace('.', ',')} Mo/s` : 'Connexion';
    return `<div class="load"><p><span>${label}</span><span>${rate}</span></p><div class="track" role="progressbar" aria-valuenow="${pc}" aria-valuemin="0" aria-valuemax="100"><i style="width:${p.step ? 100 : pc}%"></i></div></div>${p.step ? '' : `<button class="btn" data-do="cancel">Annuler</button>`}`;
  }
  const b = (act, label, icon, off) => `<button class="btn main play" data-do="${act}" ${off ? 'disabled' : ''}>${icon ? ico(icon) : ''}${label}</button>`;
  if (running.has(g.id)) return b('play', 'En cours', '', true);
  if (!mine(g)) return b('link', `Jeu ${where(g)}`, '', true);
  if (link(g) && !g.installed && !g.exe) return b('install', 'Installer', 'down');
  if (link(g) && g.installed && ver(g) && g.installed.version !== ver(g)) return b('install', 'Mettre à jour', 'down') + `<button class="btn play" data-do="play" style="min-width:0">Jouer</button>`;
  if (g.exe) return b('play', 'Jouer', 'play');
  return canEdit(g) ? b('link', mobile ? 'Ajouter le lien' : 'Relier le jeu', 'folder') : b('link', g.status === 'Disponible' ? 'Pas encore en ligne' : g.status, '', true);
}
function heroHtml() {
  const g = game();
  if (!g && !canAdd()) return `<section class="hero"><div class="pitch"><h1>Les jeux arrivent bientôt</h1><p class="lead">${net === 'on' || net === 'guest' ? 'Aucun jeu n’est publié pour le moment. Ils apparaîtront ici tout seuls.' : 'Ta bibliothèque se remplira dès que le launcher sera connecté au serveur.'}</p></div></section>`;
  if (!g) return `<section class="hero"><div class="pitch"><h1>Ajoute ton premier monde</h1><p class="lead">Un jeu a sa place ici dès la première idée. Choisis son décor, tiens son journal, et relie le fichier du jeu quand il sera prêt.</p>
    <div class="act"><button class="btn main play" data-do="add">${ico('plus')}Ajouter un jeu</button></div></div></section>`;
  const note = S.journal.filter((j) => j.gameId === g.id).sort((a, b) => b.at - a.at)[0];
  return `<section class="hero"><div class="pitch"><h1>${esc(g.name)}</h1>${g.desc ? `<p class="lead">${esc(g.desc)}</p>` : ''}
    <div class="facts"><b>${local(g) ? 'Sur ce PC' : esc(g.status)}</b>${!local(g) && sys && isAdmin() ? `<span>${g.published ? 'Visible par les joueurs' : 'Brouillon, visible par toi seul'}</span>` : ''}${g.genre ? `<span>${esc(g.genre)}</span>` : ''}${ver(g) ? `<span>Version ${esc(ver(g))}</span>` : ''}${canAdd() && has(g, 'mobile') ? `<span>${where(g)}</span>` : ''}<span>${mobile || (g.lastPlayed && !g.seconds) ? (g.lastPlayed ? 'Lancé le ' + day(g.lastPlayed) : 'Jamais lancé') : (g.seconds ? 'Temps de jeu : ' : '') + played(g.seconds)}</span>${note ? `<span>Journal : ${esc(note.title)}</span>` : ''}</div>
    <div class="act" id="act">${mainAction(g)}${canEdit(g) ? `<button class="btn sq" data-do="edit" aria-label="Modifier ${esc(g.name)}" title="Modifier">${ico('edit')}</button><button class="btn sq" data-do="delete" data-id="${g.id}" aria-label="Supprimer ${esc(g.name)}" title="Supprimer">${ico('trash')}</button>` : g.installed ? `<button class="btn sq" data-do="files" aria-label="Fichiers de ${esc(g.name)}" title="Fichiers du jeu">${ico('folder')}</button>` : ''}${canAdd() && !local(g) ? `<button class="btn sq" data-do="note" aria-label="Écrire dans le journal" title="Écrire dans le journal">${ico('book')}</button>` : ''}</div><div class="slides" id="slides" hidden></div></div>
    <div class="dock" id="dock">${shelf().map((x) => `<button class="tile" data-do="select" data-id="${x.id}" ${x.id === g.id ? 'aria-current="true"' : ''}><span class="pic" style="${cover(x, 416, 234)}"></span><span>${esc(x.name)}</span></button>`).join('')}
    ${canAdd() ? `<button class="tile" data-do="add"><span class="pic plus">${ico('plus')}</span><span>Ajouter un jeu</span></button>` : ''}</div></section>`;
}
function gridHtml() {
  const q = search.toLowerCase(), l = S.games.filter((g) => (mine(g) || canAdd()) && (!filter || g.status === filter) && (g.name + ' ' + g.genre).toLowerCase().includes(q));
  if (l.length) return `<div class="grid">${l.map((g) => `<button class="cell" data-do="open" data-id="${g.id}"><span class="pic" style="${cover(g, 480, 360)}"></span><strong>${esc(g.name)}</strong><small>${local(g) ? 'Sur ce PC' : esc(g.status)}${g.genre ? ', ' + esc(g.genre.toLowerCase()) : ''}${canAdd() && has(g, 'mobile') ? ', ' + where(g) : ''}</small></button>`).join('')}</div>`;
  return `<div class="empty"><p>${S.games.length ? 'Aucun jeu ne correspond. Change le filtre ou la recherche.' : canAdd() ? 'Ta bibliothèque est vide. Ajoute ton premier jeu, même s’il n’est encore qu’une idée.' : 'Aucun jeu n’est publié pour le moment.'}</p></div>`;
}
const seen = (j) => canAdd() || !game(j.gameId) || mine(game(j.gameId));
const until = (t) => (t ? `jusqu’au ${day(t)}` : 'définitivement');
const pages = {
  moderation: () => `<section class="page"><div class="head"><h1>Modération</h1></div>
    ${mod.reports.length ? mod.reports.map((r) => `<article class="entry"><div class="when"><b>${esc(r.reason)}</b>${day(r.at)}</div><div><h2>${esc(r.name)}</h2>
      <p class="hint" style="margin:2px 0 0;font-size:14px">${esc(r.code)}. Signalé par ${esc(r.reporter || 'un compte supprimé')}${r.total > 1 ? `. ${r.total} signalements en tout` : ''}</p>${r.details ? `<p>${esc(r.details)}</p>` : ''}
      ${r.messages.length ? `<details class="proof"><summary>Voir la conversation (${r.messages.length})</summary><p class="hint">Copie envoyée par la personne qui signale : le serveur ne garde pas les messages et ne peut pas la vérifier.</p>${r.messages.map((x) => `<p><b>${esc(x.mine ? r.reporter || 'Compte supprimé' : r.name)}</b> ${esc(x.text)}</p>`).join('')}</details>` : ''}
      <div class="act" style="margin-top:16px"><button class="btn bad" data-do="ban" data-id="${esc(r.uid)}" data-name="${esc(r.name)}">Bannir</button><button class="btn" data-do="closeReport" data-id="${esc(r.id)}">Classer sans suite</button></div></div></article>`).join('') : '<div class="empty"><p>Aucun signalement à traiter. Tu seras prévenu ici quand un joueur en signalera un autre.</p></div>'}
    ${mod.bans.length ? `<h2 class="sub">Joueurs bannis</h2>${mod.bans.map((b) => `<article class="entry"><div class="when"><b>${esc(b.name)}</b>${day(b.at)}</div><div><p style="margin:0">${esc(b.reason)}</p><p class="hint" style="font-size:14px">Banni ${until(b.until)}</p></div><button class="btn" data-do="unban" data-id="${esc(b.uid)}">Lever le bannissement</button></article>`).join('')}` : ''}</section>`,
  jeux: heroHtml,
  biblio: () => `<section class="page"><div class="head"><h1>Bibliothèque</h1>
    <input id="search" type="search" placeholder="Chercher un jeu" aria-label="Chercher un jeu" value="${esc(search)}" style="width:210px">
    <select id="filter" aria-label="Filtrer par état" style="width:160px"><option value="">Tous les états</option>${STATUS.map((s) => `<option ${s === filter ? 'selected' : ''}>${s}</option>`).join('')}</select>
    ${canAdd() ? `<button class="btn main" data-do="add">${ico('plus')}Ajouter un jeu</button>` : ''}</div><div id="grid">${gridHtml()}</div></section>`,
  journal: () => `<section class="page"><div class="head"><h1>Journal</h1>${canAdd() ? `<button class="btn main" data-do="note" ${S.games.length ? '' : 'disabled'}>${ico('plus')}Écrire une note</button>` : ''}</div>
    ${S.journal.some(seen) ? S.journal.filter(seen).sort((a, b) => b.at - a.at).map((j) => `<article class="entry"><div class="when"><b>${esc(game(j.gameId)?.name || 'Jeu supprimé')}</b>${day(j.at)}${sys && isAdmin() && j.published ? '<br>Visible par les joueurs' : ''}</div><div><h2>${esc(j.title)}</h2><p>${esc(j.text)}</p></div>${canEdit(j) ? `<button class="tool" data-do="note" data-id="${j.id}" aria-label="Modifier la note" title="Modifier">${ico('edit')}</button>` : ''}</article>`).join('')
      : `<div class="empty"><p>${!canAdd() ? 'Les nouvelles des jeux apparaîtront ici.' : S.games.length ? 'Note ici ce qui avance : une idée, une version, un bug corrigé. Chaque note est rattachée à un jeu.' : 'Le journal suit l’avancée de tes jeux. Ajoute d’abord un jeu.'}</p></div>`}</section>`
};
function draw() {
  if (view === 'moderation' && !(isAdmin() && session)) view = 'jeux';
  if (!game() || !(mine(game()) || canAdd())) S.selected = (S.games.find(mine) || (canAdd() && S.games[0]) || { id: null }).id;
  const x = $('#dock')?.scrollLeft; setWorld(); document.body.classList.toggle('plain', view !== 'jeux');
  $('#view').innerHTML = pages[view](); drawSlides(); playMedia(); drawBar(); drawPeople();
  if (x != null && $('#dock')) $('#dock').scrollLeft = x;
}
const redrawAct = () => { const g = game(); if (view === 'jeux' && g && $('#act')) { const keep = [...$('#act').querySelectorAll('.sq')]; $('#act').innerHTML = mainAction(g); $('#act').append(...keep); } };

/* ---------- Contacts ---------- */
const HUES = ['#f2b28c', '#e8cf7a', '#a9d49a', '#8fd6cf', '#a3c3ee', '#d9b4e6', '#f0a9b4'];
const avatar = (n, k, cls) => `<span class="av ${cls}" style="background:${HUES[hashSeed(k) % 7]}" aria-hidden="true">${esc([...(n || '?')][0].toUpperCase())}</span>`;
const kind = (f) => (f.status === 'offline' ? '' : f.game ? 'ingame' : f.status);
const doing = (f) => (f.status === 'offline' ? 'Hors ligne' : f.game ? 'Joue à ' + f.game : f.status === 'away' ? 'Absent' : 'En ligne');
const NET = { none: 'Hors connexion', guest: 'Sans compte', wait: 'Connexion en cours', on: '' };
function drawPeople() {
  const box = $('#people'), out = sys && server() && !session, f = !out && chatWith && S.friends.find((x) => x.uid === chatWith);
  if (f) {
    const old = $('#say'), focus = document.activeElement === old; let prev = 0, rows = '';
    for (const m of S.chats[f.uid] || []) {
      if (m.at - prev > 18e5) rows += `<span class="stamp">${new Date(m.at).toDateString() === new Date().toDateString() ? '' : day(m.at) + ' à '}${clock(m.at)}</span>`;
      prev = m.at; rows += `<div class="msg ${m.mine ? 'mine' : ''} ${m.ko ? 'ko' : ''}">${esc(m.text)}</div>${m.ko ? '<span class="stamp r">Non envoyé</span>' : ''}`;
    }
    box.innerHTML = `<div class="me"><button class="tool" data-do="unchat" aria-label="Retour aux contacts" style="margin:0 -6px 0 -8px">${ico('back')}</button>${avatar(f.name, f.uid, kind(f))}<div class="who"><strong>${esc(f.name)}</strong><small>${esc(doing(f))}</small></div><button class="tool" data-do="pal" aria-label="Options pour ${esc(f.name)}" title="Options">${ico('more')}</button></div>
      <div class="chat" id="chat">${rows || `<p class="blank">Écris le premier message à ${esc(f.name)}.</p>`}</div>
      <form class="say" id="sayform"><input id="say" maxlength="2000" autocomplete="off" placeholder="Ton message" aria-label="Message à ${esc(f.name)}" value="${esc(drafts[f.uid] || '')}"><button class="btn main" aria-label="Envoyer">${ico('send')}</button></form>`;
    $('#chat').scrollTop = 1e9; if (focus) { const i = $('#say'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
    return;
  }
  const row = (x) => `<button class="pal ${x.status === 'offline' ? 'off' : ''}" data-do="chat" data-id="${x.uid}">${avatar(x.name, x.uid, kind(x))}<span class="who"><strong>${esc(x.name)}</strong><small>${esc(doing(x))}</small></span>${S.unread[x.uid] ? `<em>${S.unread[x.uid]}</em>` : ''}</button>`;
  const by = (a, b) => a.name.localeCompare(b.name, 'fr'), on = S.friends.filter((x) => x.status !== 'offline').sort((a, b) => !!b.game - !!a.game || by(a, b)), off = S.friends.filter((x) => x.status === 'offline').sort(by);
  const ready = !sys || server();
  let html = '';
  if (out) {
    box.innerHTML = `<div class="me"><div class="who"><strong>Contacts</strong><small>${net === 'guest' ? 'Tu n’es pas connecté' : NET.wait}</small></div></div><div class="list"><div class="blank"><p>Connecte-toi avec ton e-mail pour ajouter des amis, discuter et voir à quoi ils jouent.</p><button class="btn main" data-do="signin">Se connecter</button></div></div>`;
    return;
  }
  if (requests.length) html += `<h3>Demandes reçues</h3>` + requests.map((r) => `<div class="pal">${avatar(r.name, r.uid, '')}<span class="who"><strong>${esc(r.name)}</strong><small>veut t’ajouter</small></span><button class="tool" data-do="pal" data-id="${esc(r.uid)}" aria-label="Options pour ${esc(r.name)}" title="Options">${ico('more')}</button></div><div class="act" style="margin:2px 8px 10px;flex-wrap:nowrap"><button class="btn main" style="flex:1;padding:0" data-do="accept" data-id="${r.uid}">Accepter</button><button class="btn" style="flex:1;padding:0" data-do="decline" data-id="${r.uid}">Refuser</button></div>`).join('');
  if (on.length) html += `<h3>En ligne (${on.length})</h3>` + on.map(row).join('');
  if (off.length) html += `<h3>Hors ligne (${off.length})</h3>` + off.map(row).join('');
  if (!ready) html += `<div class="blank"><p>Les contacts passent par un serveur Tisombre. Indique son adresse pour te connecter et discuter.</p><button class="btn" data-do="settings">Indiquer l’adresse</button></div>`;
  else if (!S.friends.length && !requests.length) html += `<div class="blank"><p>Aucun contact pour le moment. Envoie ton code à un ami, ou entre le sien.</p></div>`;
  const st = S.profile.status;
  box.innerHTML = `<div class="me">${avatar(S.profile.name, myCode || S.profile.name, net === 'on' && st !== 'invisible' ? st : '')}<div class="who"><strong>${esc(S.profile.name || 'Sans pseudo')}${sys && isAdmin() ? '<span class="tag">Admin</span>' : ''}</strong>${net === 'on' ? `<select id="mystatus" aria-label="Mon état">${[['online', 'En ligne'], ['away', 'Absent'], ['invisible', 'Invisible']].map(([k, l]) => `<option value="${k}" ${k === st ? 'selected' : ''}>${l}</option>`).join('')}</select>` : `<small>${NET[net]}</small>`}</div></div>
    <div class="list">${html}</div>${ready ? `<div class="foot"><button class="btn" data-do="addfriend" ${net === 'on' ? '' : 'disabled'}>${ico('plus')}Ajouter un contact</button></div>` : ''}`;
}

/* ---------- Connexion au serveur ---------- */
let ws = null, wsTimer, tries = 0;
const say = (m) => { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } return false; };
const nowPlaying = () => { const g = [...running].map(game).find(Boolean); return g ? g.name : ''; };
const pushStatus = () => say({ t: 'status', status: S.profile.status, game: nowPlaying(), name: S.profile.name });
function serverUrl() {
  let a = server().trim(); if (!a) return null;
  a = a.replace(/^http/i, 'ws'); if (!/^wss?:\/\//i.test(a)) a = (/^(localhost|127\.|192\.168\.|10\.)/.test(a) ? 'ws://' : 'wss://') + a;
  try { return new URL(a).toString(); } catch { return null; }
}
function connect() {
  clearTimeout(wsTimer); if (ws) { ws.onclose = null; ws.close(); ws = null; }
  const url = sys && serverUrl();
  if (!url) { net = sys ? 'none' : 'on'; return drawPeople(); }
  net = 'wait'; drawPeople();
  const sock = ws = new WebSocket(url);
  sock.onopen = () => { tries = 0; say(session ? { t: 'hello', session, status: S.profile.status, game: nowPlaying() } : { t: 'guest' }); };
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null; net = 'wait'; loginWait(); requests = []; S.friends.forEach((f) => { f.status = 'offline'; f.game = ''; }); drawPeople(); drawBar();
    wsTimer = setTimeout(connect, Math.min(30000, 1500 * 2 ** tries++));
  };
  sock.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (receive[m.t]) receive[m.t](m); };
}
/* Un même PC peut servir à plusieurs comptes : chacun retrouve ses conversations. */
function swapAccount(uid) {
  const old = S.profile.uid || myUid; S.stash ||= {};
  if (old !== uid) {
    if (S.friends.length || Object.keys(S.chats).length) S.stash[old] = { friends: S.friends, chats: S.chats, unread: S.unread };
    const mine = S.stash[uid] || {}; delete S.stash[uid];
    S.friends = mine.friends || []; S.chats = mine.chats || {}; S.unread = mine.unread || {}; chatWith = null;
  }
  S.profile.uid = uid;
}
function signedOut() { session = ''; sys.session(''); requests = []; blocked = []; mod = { reports: [], bans: [] }; myCode = ''; chatWith = null; if (S.role === 'admin') S.role = 'joueur'; save(); connect(); draw(); }
const receive = {
  moderation(m) {
    const seen = new Set(mod.reports.map((r) => r.id)), more = mod.loaded && m.reports.some((r) => !seen.has(r.id));
    mod = { reports: m.reports, bans: m.bans, loaded: true }; if (view === 'moderation') draw(); else drawBar();
    if (more) toast('Nouveau signalement à traiter.');
  },
  banned(m) {
    login = null; if (session) signedOut();
    open(`<h2>Compte banni</h2><p>Ton compte est banni ${until(m.until)}.</p><p>Raison : ${esc(m.reason)}</p><p>Tu peux toujours jouer aux jeux installés. Pour contester, écris à ${esc(m.contact)}.</p><div class="ends"><button type="button" class="btn main" data-do="close">Fermer</button></div>`);
  },
  launcher(m) { if ((mobile ? m.android : m.version) !== version) sys.checkUpdate(); },
  guest(m) { net = 'guest'; if (!m.adminSet) S.role = 'libre'; else if (S.role === 'libre' || !S.role) S.role = 'joueur'; S.games.length ? (drawPeople(), drawBar()) : draw(); loginWait(); },
  expired() { toast('Ta session a expiré. Reconnecte-toi avec ton e-mail.'); signedOut(); signIn(); },
  bye(m) { if (m.deleted) { S.friends = []; S.chats = {}; S.unread = {}; } signedOut(); toast(m.deleted ? 'Ton compte est supprimé.' : 'Tu es déconnecté.'); },
  codeSent(m) { if (login) { login.email = m.email; login.step = 'code'; login.text = ''; drawLogin(); } },
  needName() { if (login) { login.step = 'name'; login.text = ''; drawLogin(); } },
  authError(m) { if (login) { login.text = m.text; login.step = m.step; drawLogin(); } },
  async session(m) { session = m.session; await sys.session(m.session); login = null; if (dlg.open) dlg.close(); connect(); toast('Tu es connecté.'); },
  roster(m) {
    if (S.profile.uid !== m.uid) swapAccount(m.uid);
    net = 'on'; myCode = m.code; myEmail = m.email; blocked = m.blocked; S.profile.name = m.name;
    const role = m.admin ? 'admin' : m.adminSet ? 'joueur' : 'libre', changed = role !== S.role; S.role = role;
    if (changed) { if (role === 'admin') toast('Tu es administrateur : toi seul peux publier des jeux.'); if (!dlg.open) draw(); }
    const waiting = S.friends.filter((f) => m.waiting.includes(f.uid)).map((f) => ({ ...f, status: 'offline', game: '' }));
    for (const r of m.requests) if (!requests.some((x) => x.uid === r.uid)) toast(`${r.name} veut t’ajouter à ses contacts.`);
    S.friends = [...m.friends, ...waiting]; requests = m.requests;
    save(); drawPeople(); drawBar();
  },
  catalogue(m) {
    if (!Array.isArray(m.games) || !Array.isArray(m.news)) return;
    if (m.rev > S.catRev) mergeCat(m);
    else if (m.rev < S.catRev && isAdmin()) pushCat(); // le serveur a perdu le catalogue, ou des changements ont été faits hors connexion
    // Une seule fois : les exemples publiés par erreur disparaissent aussi chez les joueurs.
    if (isAdmin() && !S.noSamples) { dropSamples(); S.noSamples = true; save(); publish(); draw(); }
    getImages();
  },
  async published(m) {
    for (const name of m.need || []) { const data = await sys.readImage(name); if (data) say({ t: 'image', name, data }); await new Promise((r) => setTimeout(r, 300)); }
  },
  msg(m) {
    const f = S.friends.find((x) => x.uid === m.from); if (!f) return;
    pushMsg(m.from, { id: m.id, text: String(m.text), at: m.at });
    const seen = chatWith === m.from && !$('#people').hidden && document.hasFocus();
    if (!seen) { S.unread[m.from] = (S.unread[m.from] || 0) + 1; try { new Notification(f.name, { body: m.text.slice(0, 160) }).onclick = () => openChat(m.from); } catch { /* notifications coupées */ } }
    save(); drawPeople(); drawBar();
  },
  failed(m) { const x = (S.chats[m.to] || []).find((c) => c.id === m.id); if (x) { x.ko = true; save(); drawPeople(); } toast('Ce message n’a pas pu être remis à ton contact.'); },
  info(m) { toast(m.text); }, error(m) { toast(m.text); }
};
function pushMsg(who, m) { const l = S.chats[who] ||= []; l.push(m); if (l.length > 500) l.splice(0, l.length - 500); }
function openChat(id) { chatWith = id; delete S.unread[id]; if (narrow()) drawer = true; else S.settings.panel = true; save(); drawBar(); drawPeople(); $('#say')?.focus(); }

/* ---------- Fenêtres ---------- */
const dlg = $('#dlg');
function open(html, wide, onSubmit) {
  dlg.className = wide ? 'wide' : ''; dlg.innerHTML = `<form class="sheet" method="dialog">${html}</form>`;
  $('form', dlg).onsubmit = (e) => { e.preventDefault(); onSubmit?.(Object.fromEntries(new FormData(e.target))); };
  if (!dlg.open) dlg.showModal();
  if (mobile) document.activeElement?.blur(); // pas de clavier tant qu'on ne touche pas un champ
}
const ends = (ok, extra = '') => `<div class="ends">${extra}<button type="button" class="btn" data-do="close">Annuler</button><button class="btn main">${ok}</button></div>`;
function ask(title, text, ok, fn) { open(`<h2>${esc(title)}</h2><p>${esc(text)}</p>${ends(ok)}`, false, () => { dlg.close(); fn(); }); }

function editGame(id) {
  const g = (id && game(id)) || { name: '', desc: '', genre: '', status: STATUS[0], scene: Object.keys(SCENES)[S.games.length % 6], image: '', exe: '', args: '', url: '', version: '' };
  let images = [...pics(g)], extra = wants(g).filter((n) => !images.includes(n)); // extra : images pas encore téléchargées ici
  const pub = sys && isAdmin(), pc = id ? has(g, 'pc') : !mobile, own = !!id && local(g), phone = id ? has(g, 'mobile') : mobile;
  open(`<h2>${id ? 'Modifier le jeu' : 'Ajouter un jeu'}</h2>
  <div class="two"><label>Nom du jeu<input name="name" required maxlength="60" value="${esc(g.name)}" autofocus></label>
   <div class="two" style="gap:12px"><label data-on="onPc onMobile">État<select name="status">${STATUS.map((s) => `<option ${s === g.status ? 'selected' : ''}>${s}</option>`).join('')}</select></label><label>Genre<input name="genre" maxlength="30" value="${esc(g.genre)}" placeholder="Survie, aventure…"></label></div>
   <label class="span">En une ou deux phrases<textarea name="desc" maxlength="260">${esc(g.desc)}</textarea></label></div>
  <div><strong>Décor</strong><div class="worlds">${Object.entries(SCENES).map(([k, s]) => `<label><input type="radio" name="scene" value="${k}" ${k === g.scene ? 'checked' : ''}><span style="background-image:url('${sceneThumb(k, id || 'choix', 240, 150)}')"></span>${s.label}</label>`).join('')}</div>
</div>
  <div><strong>Images et vidéo</strong><p class="hint">${mobile ? 'Les images s’ajoutent depuis le PC.' : 'Une image remplace le décor. À partir de deux, elles défilent en fond ; la première sert aussi de vignette. Huit au maximum.'}</p>
   ${sys && !mobile ? '<div class="shots" id="shots"></div>' : ''}
   <label style="margin-top:14px">Vidéo en fond</label><div class="pick"><input id="fvideo" name="video" aria-label="Vidéo en fond" value="${esc(g.video)}" placeholder="Facultatif : https://…/video.mp4">${sys && !mobile ? '<button type="button" class="btn" id="pvideo">Parcourir</button>' : ''}</div>
   <p class="hint">Un fichier MP4 ou WebM, sans le son, qui remplace les images. Pour un jeu publié, il faut un lien en ligne. L’idéal : moins de 30 secondes et de 50 Mo.</p></div>
  <div><strong>Appareils</strong><div class="act" style="margin-top:4px;gap:4px 24px"><label class="check"><input type="checkbox" name="onPc" ${pc ? 'checked' : ''}>Windows</label><label class="check"><input type="checkbox" name="onMobile" ${phone ? 'checked' : ''}>Android</label>${mobile ? '' : `<label class="check"><input type="checkbox" name="onLocal" ${own ? 'checked' : ''}>Déjà sur ce PC</label>`}</div>
   <p class="hint" data-on="onLocal">Pour un jeu qui ne vient pas de Tisombre, comme Battlefield. Il reste dans ta bibliothèque à toi : les joueurs ne le voient pas.</p></div>
  ${mobile ? '' : `<div class="two" data-on="onPc onLocal"><div><label for="fexe">Fichier du jeu</label><div class="pick"><input id="fexe" name="exe" value="${esc(g.exe)}" placeholder="Pas encore relié"><button type="button" class="btn" id="pexe" ${sys ? '' : 'disabled'}>Parcourir</button></div><p class="hint" data-on="onPc">Le .exe créé par ton moteur de jeu. Tu peux le relier plus tard.</p><p class="hint" data-on="onLocal">Choisis ton jeu dans la liste ci-dessous, ou son .exe avec Parcourir.</p></div>
   <label>Options de lancement<input id="fargs" name="args" maxlength="300" value="${esc(g.args)}" placeholder="Facultatif, par exemple -windowed"></label></div>
  <div data-on="onLocal"><label>Jeux trouvés sur ce PC<input id="fsearch" type="search" placeholder="Chercher, par exemple Battlefield" autocomplete="off"></label><div class="found" id="found"></div></div>`}
  <div class="two" data-on="onPc"><label>Lien pour Windows<input name="url" type="url" value="${esc(g.url)}" placeholder="https://…/mon-jeu.zip"><p class="hint">Un ZIP en ligne : le launcher l’installe et le met à jour.</p></label>
   <label>Version<input name="version" maxlength="20" value="${esc(g.version)}" placeholder="0.1"><p class="hint">Change ce numéro pour proposer la mise à jour.</p></label></div>
  <div class="two" data-on="onMobile"><label>Lien pour Android<input name="apk" type="url" value="${esc(g.apk)}" placeholder="https://…/mon-jeu.apk"><p class="hint">Un APK en ligne : l’application Android l’installe et le met à jour.</p></label>
   <label>Version Android<input name="apkVersion" maxlength="20" value="${esc(g.apkVersion)}" placeholder="0.1"><p class="hint">Change ce numéro pour proposer la mise à jour.</p></label></div>
  ${pub ? `<label class="check" data-on="onPc onMobile"><input type="checkbox" name="published" ${g.published ? 'checked' : ''}>Visible par les joueurs</label>` : ''}
  ${ends(id ? 'Enregistrer' : 'Ajouter le jeu', id ? `<button type="button" class="btn bad" data-do="delete" data-id="${id}">Supprimer</button>${g.installed ? `<button type="button" class="btn" data-do="uninstall" data-id="${id}">Désinstaller</button>` : ''}` : '')}`, true, (d) => {
    d.name = d.name.trim(); if (!d.name) return toast('Donne un nom au jeu.');
    d.platforms = d.onLocal ? 'local' : [d.onPc && 'pc', d.onMobile && 'mobile'].filter(Boolean).join(' '); delete d.onPc; delete d.onMobile; delete d.onLocal;
    if (!d.platforms) return toast('Choisis au moins un appareil.');
    if (d.platforms === 'local') { if (!d.exe) return toast('Choisis le jeu à lancer, dans la liste ou avec Parcourir.'); Object.assign(d, { url: '', apk: '', version: '', apkVersion: '' }); delete d.published; }
    d.video = (d.video ?? g.video ?? '').trim();
    if (/youtu\.?be|vimeo\.com|dailymotion/i.test(d.video)) return toast('Il faut un lien direct vers un fichier .mp4 ou .webm, pas une page YouTube.');
    if (d.video && !/^(https:\/\/|local:|http:\/\/(localhost|127\.0\.0\.1)[:/])/i.test(d.video)) return toast('Le lien de la vidéo doit commencer par https://');
    if (pub && d.published && d.platforms !== 'local' && /^local:/.test(d.video)) return toast('Cette vidéo est seulement sur ton PC. Pour les joueurs, mets-la en ligne et colle son lien.');
    if (pub && d.published && [d.url, d.apk].some((u) => u && !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)[:/]/i.test(u))) return toast('Pour les joueurs, le lien de téléchargement doit commencer par https://');
    if (pub) d.published = !!d.published && d.platforms !== 'local'; setPics(d, [...images, ...extra], new Set(images));
    if (id) { Object.assign(g, d, { sample: false }); delete g.wantImage; if (g.installed && !g.exe) g.exe = g.installed.exe || ''; }
    else { const n = { id: uid(), seconds: 0, lastPlayed: 0, ...d }; S.games.push(n); S.selected = n.id; view = 'jeux'; }
    save(); publish(); dlg.close(); draw(); toast(id ? 'Modifications enregistrées.' : `${d.name} est dans ta bibliothèque.`);
  });
  const boxes = [...dlg.querySelectorAll('[name=onPc],[name=onMobile],[name=onLocal]')];
  const sync = (e) => {
    // « Déjà sur ce PC » exclut les deux autres : ce jeu n'est pas distribué par Tisombre.
    if (e?.target.checked) for (const b of boxes) if ((e.target.name === 'onLocal') !== (b.name === 'onLocal')) b.checked = false;
    const on = boxes.filter((b) => b.checked).map((b) => b.name);
    for (const el of dlg.querySelectorAll('[data-on]')) el.hidden = !el.dataset.on.split(' ').some((n) => on.includes(n));
    if (on.includes('onLocal')) search();
  };
  let found = null;
  const search = async () => {
    if (!sys || mobile) return;
    if (!found) { $('#found').innerHTML = '<p class="hint">Recherche en cours…</p>'; try { found = await sys.localGames(); } catch { found = []; } }
    const box = $('#found'); if (!box) return;
    const q = $('#fsearch').value.trim().toLowerCase(), l = found.filter((x) => x.name.toLowerCase().includes(q)).slice(0, 60);
    box.innerHTML = l.map((x) => `<button type="button" data-n="${found.indexOf(x)}" aria-pressed="${x.exe === $('#fexe').value}"><strong>${esc(x.name)}</strong><span>${esc(x.from)}</span></button>`).join('') || `<p class="hint">${found.length ? 'Rien ne correspond.' : 'Aucun jeu trouvé.'} Utilise Parcourir pour choisir son fichier .exe.</p>`;
  };
  for (const b of boxes) b.onchange = sync;
  sync();
  if (!sys || mobile) return;
  $('#fsearch').oninput = search;
  $('#fsearch').onkeydown = (e) => { if (e.key === 'Enter') e.preventDefault(); };
  $('#found').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const x = found[b.dataset.n], n = $('[name=name]', dlg); $('#fexe').value = x.exe; $('#fargs').value = x.args; if (!n.value.trim() || found.some((f) => f.name === n.value)) n.value = x.name; search(); };
  $('#pexe').onclick = async () => { const p = await sys.pickExe(); if (p) $('#fexe').value = p; };
  const shots = () => { $('#shots').innerHTML = images.map((n, i) => `<div style="background-image:url('${imgUrl(n)}')"><button type="button" class="first" data-first="${i}" aria-label="Mettre l’image ${i + 1} en premier" title="Mettre en premier">${i ? '' : '<b>Principale</b>'}</button><button type="button" class="off" data-off="${i}" aria-label="Retirer l’image ${i + 1}" title="Retirer">${ico('x')}</button></div>`).join('') + (images.length + extra.length < 8 ? `<button type="button" class="more" id="pimg">${ico('plus')}Ajouter des images</button>` : ''); };
  shots();
  $('#shots').onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.off) images.splice(+b.dataset.off, 1);
    else if (b.dataset.first) images.unshift(...images.splice(+b.dataset.first, 1));
    else try { const l = await sys.pickImage(); if (l) { const room = 8 - images.length - extra.length; if (l.length > room) toast('Un jeu peut avoir huit images au maximum.'); images.push(...l.slice(0, room)); } } catch (x) { toast(x.message.replace(/^.*Error: /, '')); }
    if ($('#shots')) shots();
  };
  $('#pvideo').onclick = async () => { try { const v = await sys.pickVideo(); if (v) $('#fvideo').value = v; } catch (x) { toast(x.message.replace(/^.*Error: /, '')); } };
}
function editNote(id) {
  const j = S.journal.find((x) => x.id === id) || { gameId: S.selected, title: '', text: '' };
  open(`<h2>${id ? 'Modifier la note' : 'Écrire une note'}</h2><label>Jeu<select name="gameId">${S.games.map((g) => `<option value="${g.id}" ${g.id === j.gameId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
   <label>Titre<input name="title" required maxlength="80" value="${esc(j.title)}" autofocus></label><label>Texte<textarea name="text" maxlength="4000" style="min-height:150px">${esc(j.text)}</textarea></label>
   ${sys && isAdmin() ? `<label class="check"><input type="checkbox" name="published" ${j.published ? 'checked' : ''}>Visible par les joueurs, si le jeu l’est aussi</label>` : ''}
   ${ends('Enregistrer', id ? `<button type="button" class="btn bad" data-do="delnote" data-id="${id}">Supprimer</button>` : '')}`, false, (d) => {
    if (sys && isAdmin()) d.published = !!d.published;
    if (id) Object.assign(j, d); else S.journal.push({ id: uid(), at: Date.now(), ...d });
    save(); publish(); dlg.close(); draw(); toast('Note enregistrée.');
  });
}
function settings() {
  const s = S.settings;
  const acc = sys && server();
  open(`<h2>Réglages</h2>${acc && !session ? '<div class="pick" style="align-items:center;margin:0"><span style="flex:1">Tu n’es pas connecté.</span><button type="button" class="btn main" data-do="signin">Se connecter</button></div>' : `<label>Pseudo<input name="name" required minlength="2" maxlength="20" pattern="[^#]+" title="Sans le signe #" value="${esc(S.profile.name)}"></label>`}
   ${acc && session ? `<div><strong>Compte</strong><p class="hint" style="font-size:15px">${esc(myEmail || 'Connexion en cours')}</p><div class="pick" style="flex-wrap:wrap"><button type="button" class="btn" data-do="logout">Se déconnecter</button>${blocked.length ? '<button type="button" class="btn" data-do="blocked">Joueurs bloqués</button>' : ''}<button type="button" class="btn bad" data-do="delaccount">Supprimer mon compte</button></div></div>` : ''}
   ${mobile ? '' : sys ? `<label>Adresse du serveur<input name="server" value="${esc(s.server)}" placeholder="${esc(defaultServer || 'mon-serveur.onrender.com')}"></label>
   ${S.role === 'admin' && server() ? '<p class="hint" style="margin:0">Ce compte est administrateur : lui seul peut publier, modifier et retirer des jeux.</p>' : `<details><summary>Compte administrateur</summary><p class="hint">Seul l’administrateur peut ajouter et mettre à jour les jeux. Pour que ce soit toi, copie cet identifiant dans la variable ADMIN_ID de ton serveur, puis redémarre-le.</p><div class="code small"><span id="adminid">${esc(adminId())}</span><button type="button" class="btn" data-do="copyid">Copier</button></div></details>`}
   <div><label for="fdir">Dossier d’installation</label><div class="pick"><input id="fdir" name="installDir" value="${esc(s.installDir || installRoot)}" readonly><button type="button" class="btn" id="pdir">Changer</button></div></div>
   <div><label class="check"><input type="checkbox" name="tray" ${s.tray ? 'checked' : ''}>Rester ouvert près de l’horloge quand je ferme la fenêtre</label><label class="check"><input type="checkbox" name="login" ${s.login ? 'checked' : ''}>Démarrer avec Windows</label></div>` : '<p class="hint">Le serveur, le dossier d’installation et le démarrage avec Windows se règlent dans l’application.</p>'}
   ${ends('Enregistrer')}${version ? `<div class="pick" style="align-items:center;margin:0"><span class="hint" style="flex:1;margin:0">Tisombre ${esc(version)}</span><button type="button" class="btn" data-do="lookup">Chercher une mise à jour</button></div>` : ''}`, false, (d) => {
    if (d.name) S.profile.name = d.name.trim();
    if (mobile) { if (session) pushStatus(); }
    else if (sys) { const addr = d.server.trim(), moved = addr !== s.server; if (d.installDir !== installRoot) s.installDir = d.installDir; if (!!d.login !== s.login) sys.loginItem(!!d.login); Object.assign(s, { server: addr, tray: !!d.tray, login: !!d.login }); if (moved || !ws) { tries = 0; if (moved) { S.role = ''; S.catRev = 0; S.catSig = ''; } if (addr && !serverUrl()) toast('Cette adresse de serveur n’est pas valide.'); connect(); } else if (session) pushStatus(); }
    save(); dlg.close(); draw(); toast('Réglages enregistrés.');
  });
  if (sys && !mobile) $('#pdir').onclick = async () => { const p = await sys.pickDir(); if (p) $('#fdir').value = p; };
}
const adminId = () => (session && S.profile.uid) || myUid;
/* ---------- Connexion par e-mail ---------- */
function signIn() { login = { step: 'email', email: '', code: '', text: '' }; drawLogin(); }
function loginWait() { const b = $('#loginok'); if (b) { const off = net === 'wait'; b.disabled = off; $('#loginnote').hidden = !off; } }
function sendLogin(m) { login.text = ''; const b = $('#loginok'); if (!say(m)) { $('#loginnote').hidden = false; b.disabled = true; } else { b.disabled = true; b.textContent = 'Un instant'; } }
function drawLogin() {
  const l = login, err = l.text ? `<p class="err" role="alert">${esc(l.text)}</p>` : '', wait = '<p class="hint" id="loginnote" hidden>Connexion au serveur. Il peut mettre une minute à se réveiller.</p>';
  const end = (ok, extra) => `${err}${wait}<div class="ends">${extra}<button class="btn main" id="loginok">${ok}</button></div>`;
  const verify = (name) => sendLogin({ t: 'verify', email: l.email, code: l.code, name, legacy: token, friends: S.profile.uid ? [] : S.friends.map((f) => f.uid) });
  if (l.step === 'email') open(`<h2>Connexion</h2><p>Entre ton e-mail : tu recevras un code pour te connecter ou créer ton compte. Il n’y a pas de mot de passe.</p><label>E-mail<input name="email" type="email" required maxlength="254" autocomplete="email" value="${esc(l.email)}" autofocus></label>
    <p class="hint">Il faut avoir au moins 13 ans. <a href="${esc(serverUrl()?.replace(/^ws/, 'http') || '')}confidentialite" target="_blank">Ce que Tisombre garde sur toi</a></p>${end('Recevoir le code', '<button type="button" class="btn" data-do="close">Plus tard</button>')}`, false, (d) => { l.email = d.email.trim(); sendLogin({ t: 'code', email: l.email }); });
  if (l.step === 'code') open(`<h2>Entre ton code</h2><p>Un code à 6 chiffres est parti vers <strong>${esc(l.email)}</strong>. Regarde aussi dans les indésirables.</p><label>Code<input name="code" class="six" required inputmode="numeric" autocomplete="one-time-code" maxlength="9" placeholder="000 000" autofocus></label>${end('Se connecter', '<button type="button" class="btn" data-do="signin">Changer d’e-mail</button>')}`, false, (d) => { l.code = d.code; verify(''); });
  if (l.step === 'name') open(`<h2>Choisis ton pseudo</h2><p>C’est le nom que tes contacts verront. Tu pourras le changer dans les réglages.</p><label>Pseudo<input name="name" required minlength="2" maxlength="20" pattern="[^#]+" title="Sans le signe #" value="${esc(S.profile.name)}" autofocus></label>${end('Créer mon compte', '')}`, false, (d) => verify(d.name.trim()));
  loginWait(); $('[autofocus]', dlg)?.focus();
}
function welcome() {
  open(`<h2>Bienvenue dans Tisombre</h2><p>Choisis le pseudo que tes contacts verront. Tu pourras le changer dans les réglages.</p><label>Pseudo<input name="name" required minlength="2" maxlength="20" pattern="[^#]+" title="Sans le signe #" autofocus></label><div class="ends"><button class="btn main">Commencer</button></div>`, false, (d) => { S.profile.name = d.name.trim(); save(); dlg.close(); draw(); connect(); });
}

const copy = (t) => (mobile ? sys.copy(t) : navigator.clipboard.writeText(t));
function forget(id) { S.friends = S.friends.filter((x) => x.uid !== id); requests = requests.filter((x) => x.uid !== id); delete S.chats[id]; delete S.unread[id]; if (chatWith === id) chatWith = null; save(); drawPeople(); drawBar(); }

/* ---------- Actions ---------- */
const act = {
  go(b) { drawer = false; view = b.dataset.v; draw(); $('#view').scrollTop = 0; },
  panel() { if (narrow()) drawer = !drawer; else { S.settings.panel = !S.settings.panel; save(); } drawBar(); },
  signin: signIn,
  update() {
    const list = update.notes.length ? `<ul>${update.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '';
    if (update.full) return open(`<h2>Tisombre ${esc(update.version)} est sorti</h2>${list}<p>Cette version change le cœur du launcher : elle doit être téléchargée à nouveau en entier. Tes jeux et ton compte sont conservés.</p><div class="ends"><button type="button" class="btn main" data-do="close">J’ai compris</button></div>`);
    open(`<h2>Tisombre ${esc(update.version)} est prêt</h2>${list}<p>${mobile ? 'Android peut te demander de confirmer. Tisombre se ferme pendant l’installation : rouvre-le ensuite.' : 'Tisombre se ferme et se rouvre tout de suite.'} Tes jeux et ton compte sont conservés.</p><div class="ends"><button type="button" class="btn" data-do="close">${mobile ? 'Plus tard' : 'Au prochain démarrage'}</button><button class="btn main">${mobile ? 'Installer' : 'Redémarrer Tisombre'}</button></div>`, false, async () => { saveNow(); const r = await sys.applyUpdate(); if (!r.ok) { dlg.close(); toast(r.text); } });
  },
  async lookup(b) { b.disabled = true; b.textContent = 'Recherche en cours'; const r = await sys.checkUpdate(); b.disabled = false; b.textContent = 'Chercher une mise à jour'; if (r.update) { update = r.update; drawBar(); act.update(); } else toast(r.failed ? 'La recherche n’a pas abouti. Réessaie dans une minute.' : 'Tisombre est à jour.'); },
  logout: () => ask('Se déconnecter ?', 'Tes conversations restent sur ce PC et reviennent quand tu te reconnectes.', 'Se déconnecter', () => { if (!say({ t: 'logout' })) signedOut(); }),
  delaccount: () => ask('Supprimer ton compte ?', 'Ton e-mail, ton pseudo et tes contacts sont effacés du serveur tout de suite. C’est définitif. Tes jeux installés restent sur ce PC.', 'Supprimer mon compte', () => { if (!say({ t: 'deleteAccount' })) toast('Il faut être connecté au serveur pour supprimer ton compte.'); }),
  blocked: () => open(`<h2>Joueurs bloqués</h2>${blocked.map((b) => `<div class="pick" style="align-items:center;margin:0"><span style="flex:1">${esc(b.name)}</span><button type="button" class="btn" data-do="unblock" data-id="${esc(b.uid)}">Débloquer</button></div>`).join('')}<div class="ends"><button type="button" class="btn" data-do="close">Fermer</button></div>`),
  unblock(b) { say({ t: 'unblock', uid: b.dataset.id }); dlg.close(); toast('Joueur débloqué.'); },
  pal(b) {
    const id = b.dataset.id || chatWith, f = S.friends.find((x) => x.uid === id), p = f || requests.find((x) => x.uid === id); if (!p) return;
    const d = `data-id="${esc(p.uid)}" data-name="${esc(p.name)}"`;
    open(`<h2>${esc(p.name)}</h2><div class="menu">${f ? `<button type="button" ${d} data-do="unfriend"><strong>Retirer</strong>Vous ne pourrez plus vous écrire.</button>` : ''}
      <button type="button" ${d} data-do="block"><strong>Bloquer</strong>Ce joueur ne pourra plus t’écrire ni t’envoyer de demande.</button>
      <button type="button" ${d} data-do="report"><strong>Signaler</strong>Préviens l’administrateur d’un comportement grave.</button></div><div class="ends"><button type="button" class="btn" data-do="close">Fermer</button></div>`);
  },
  block(b) { const { id, name } = b.dataset; ask(`Bloquer ${name} ?`, 'La conversation est effacée de cet ordinateur. Tu pourras débloquer ce joueur dans les réglages.', 'Bloquer', () => { if (sys && !say({ t: 'block', uid: id })) return toast('Il faut être connecté au serveur pour bloquer un joueur.'); forget(id); }); },
  report(b) {
    const { id, name } = b.dataset, chat = (S.chats[id] || []).slice(-20);
    open(`<h2>Signaler ${esc(name)}</h2><label>Que s’est-il passé ?<select name="reason">${['Insultes ou harcèlement', 'Menaces', 'Contenu choquant ou haineux', 'Arnaque ou spam', 'Pseudo inapproprié', 'Autre'].map((r) => `<option>${r}</option>`).join('')}</select></label>
      <label>Explique en quelques mots<textarea name="details" maxlength="1000" placeholder="Facultatif"></textarea></label>
      ${chat.length ? `<label class="check"><input type="checkbox" name="proof" checked>Joindre nos ${chat.length > 1 ? chat.length + ' derniers messages' : 'message'}</label>` : ''}
      <label class="check"><input type="checkbox" name="block" checked>Bloquer aussi ce joueur</label><p class="hint">Si quelqu’un est en danger, contacte d’abord les secours ou la police.</p>${ends('Envoyer le signalement')}`, false, (d) => {
      if (!sys) { dlg.close(); return toast('Les signalements partent depuis l’application Windows.'); }
      if (!say({ t: 'report', uid: id, reason: d.reason, details: d.details, messages: d.proof ? chat.map(({ mine, text, at }) => ({ mine: !!mine, text, at })) : [] })) return toast('Il faut être connecté au serveur pour signaler un joueur.');
      if (d.block) { say({ t: 'block', uid: id }); forget(id); } dlg.close();
    });
  },
  ban(b) {
    const { id, name } = b.dataset;
    open(`<h2>Bannir ${esc(name)}</h2><label>Durée<select name="days"><option value="1">1 jour</option><option value="7" selected>7 jours</option><option value="30">30 jours</option><option value="0">Définitivement</option></select></label><label>Raison, montrée au joueur<textarea name="reason" required maxlength="300"></textarea></label><p class="hint">Le joueur est déconnecté tout de suite. Son e-mail ne pourra plus servir à se connecter pendant cette durée.</p>${ends('Bannir')}`, false, (d) => { if (!d.reason.trim()) return toast('Indique une raison.'); if (say({ t: 'ban', uid: id, days: +d.days, reason: d.reason })) dlg.close(); else toast('Il faut être connecté au serveur pour bannir un joueur.'); });
  },
  closeReport(b) { b.disabled = true; say({ t: 'closeReport', id: b.dataset.id }); },
  unban: (b) => { const { id } = b.dataset; ask('Lever le bannissement ?', 'Ce joueur pourra se reconnecter tout de suite.', 'Lever le bannissement', () => say({ t: 'unban', uid: id })); },
  settings, win: (b) => sys.window(b.dataset.v), close: () => dlg.close(),
  select(b) { if (S.selected === b.dataset.id) return; S.selected = b.dataset.id; save(); draw(); if (sys) getImages(); const t = $('#dock [aria-current]'); t?.focus({ preventScroll: true }); t?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); },
  open(b) { S.selected = b.dataset.id; view = 'jeux'; save(); draw(); if (sys) getImages(); },
  add: () => editGame(), edit: () => editGame(S.selected), link: () => editGame(S.selected), note: (b) => editNote(b.dataset.id),
  delete(b) { const g = game(b.dataset.id); if (progress[g.id]) return toast('Annule d’abord l’installation en cours.'); ask(`Supprimer ${g.name} ?`, (sys && g.published ? 'Le jeu disparaît aussi du launcher des joueurs. ' : '') + 'Le jeu et ses notes de journal quittent le launcher. Les fichiers du jeu restent sur ton ordinateur.', 'Supprimer', () => { S.games = S.games.filter((x) => x !== g); S.journal = S.journal.filter((j) => j.gameId !== g.id); save(); publish(); draw(); }); },
  delnote(b) { S.journal = S.journal.filter((j) => j.id !== b.dataset.id); save(); publish(); dlg.close(); draw(); },
  async play() {
    const g = game(); if (!sys) return toast('Le lancement des jeux fonctionne dans l’application Windows.');
    const r = await sys.launch({ id: g.id, exe: g.exe, args: g.args });
    if (r.gone) { delete g.installed; g.exe = ''; save(); draw(); }
    if (!r.ok) return toast(r.text);
    g.lastPlayed = Date.now(); if (r.tracked) { running.add(g.id); pushStatus(); } save(); draw();
  },
  async install() {
    const g = game(); if (!sys) return toast('L’installation des jeux fonctionne dans l’application Windows.');
    const version = ver(g); progress[g.id] = { got: 0, total: 0 }; redrawAct();
    const r = await sys.install({ id: g.id, name: g.name, url: link(g), version }); delete progress[g.id];
    if (r.ok) { g.installed = { dir: r.dir, version, exe: r.exe }; if (r.exe) g.exe = r.exe; save(); toast(r.exe ? `${g.name} est prêt.` : `${g.name} est installé, mais aucun .exe n’a été trouvé dans le ZIP.`); }
    else toast(r.cancelled ? 'Installation annulée.' : r.text);
    draw();
  },
  cancel: () => sys?.cancelInstall(S.selected),
  uninstall(b) { const g = game(b.dataset.id); ask(`Désinstaller ${g.name} ?`, mobile ? 'Android te demandera de confirmer. Le jeu reste dans ta bibliothèque, mais ses sauvegardes sur ce téléphone peuvent être effacées.' : 'Les fichiers installés partent à la corbeille. Le jeu reste dans ta bibliothèque.', 'Désinstaller', async () => { const r = await sys.uninstall({ id: g.id, dir: g.installed.dir, exe: g.installed.exe }); if (!r.ok) return toast(r.text); if (g.exe === g.installed.exe) g.exe = ''; delete g.installed; if (g.cat && !g.published && !canAdd()) S.games = S.games.filter((x) => x !== g); save(); draw(); }); },
  chat: (b) => openChat(b.dataset.id), unchat() { chatWith = null; drawPeople(); },
  accept(b) { if (!sys) { const r = requests.find((x) => x.uid === b.dataset.id); S.friends.push({ ...r, status: 'online', game: '' }); requests = []; drawPeople(); return drawBar(); } say({ t: 'accept', uid: b.dataset.id }); },
  decline(b) { if (!sys) { requests = []; drawPeople(); return drawBar(); } say({ t: 'decline', uid: b.dataset.id }); },
  unfriend(b) { const { id, name } = b.dataset; ask(`Retirer ${name} ?`, 'Vous ne pourrez plus vous écrire. La conversation est effacée de cet ordinateur.', 'Retirer', () => { if (sys && !say({ t: 'remove', uid: id })) return toast('Reconnecte-toi au serveur pour retirer ce contact.'); forget(id); }); },
  addfriend() {
    open(`<h2>Ajouter un contact</h2><div><strong>Ton code</strong><div class="code" style="margin-top:6px"><span id="mycode">${esc(myCode)}</span><button type="button" class="btn" data-do="copy">Copier</button></div><p class="hint">Envoie-le à un ami : il pourra t’ajouter.</p></div><label>Le code de ton ami<input name="code" required placeholder="Pseudo#1A2B3C4D" autocomplete="off" autofocus></label>${ends('Envoyer la demande')}`, false, (d) => { if (sys) say({ t: 'add', code: d.code }); else toast('Les demandes partent depuis l’application Windows.'); dlg.close(); });
  },
  pause() { media.paused = !media.paused; media.at = performance.now(); drawSlides(); playMedia(); },
  slide(b) { slideTo(+b.dataset.i); },
  files() { const g = game(); if (mobile) return act.uninstall({ dataset: { id: g.id } }); open(`<h2>${esc(g.name)}</h2><p class="hint" style="font-size:15px">Installé dans ${esc(g.installed.dir)}</p>${ends('Ouvrir le dossier', `<button type="button" class="btn bad" data-do="uninstall" data-id="${g.id}">Désinstaller</button>`)}`, false, () => { sys.reveal(g.exe || g.installed.dir); dlg.close(); }); },
  async copyid() { try { await copy(adminId()); toast('Identifiant copié.'); } catch { getSelection().selectAllChildren($('#adminid')); toast('Copie bloquée : l’identifiant est sélectionné, fais Ctrl+C.'); } },
  async copy() { try { await copy(myCode); toast('Code copié.'); } catch { getSelection().selectAllChildren($('#mycode')); toast('Copie bloquée : le code est sélectionné, fais Ctrl+C.'); } }
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b && !b.disabled) act[b.dataset.do]?.(b); });
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'sayform') return; e.preventDefault();
  const text = $('#say').value.trim(); if (!text) return;
  const m = { id: uid(), text, at: Date.now(), mine: true };
  if (sys && !say({ t: 'msg', to: chatWith, id: m.id, text })) return toast('Tu n’es pas connecté au serveur. Ton message est gardé dans le champ.');
  pushMsg(chatWith, m); delete drafts[chatWith]; $('#say').value = ''; save(); drawPeople(); $('#say').focus();
});
document.addEventListener('input', (e) => { if (e.target.id === 'say') drafts[chatWith] = e.target.value; if (e.target.id === 'search') { search = e.target.value; $('#grid').innerHTML = gridHtml(); } });
document.addEventListener('change', (e) => { if (e.target.id === 'filter') { filter = e.target.value; $('#grid').innerHTML = gridHtml(); } if (e.target.id === 'mystatus') { S.profile.status = e.target.value; save(); pushStatus(); drawPeople(); } });
document.addEventListener('keydown', (e) => {
  if (view !== 'jeux' || dlg.open || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || !/^Arrow(Left|Right)$/.test(e.key) || shelf().length < 2) return;
  e.preventDefault(); const l = shelf(), i = l.findIndex((g) => g.id === S.selected), n = l.length;
  act.select({ dataset: { id: l[(i + (e.key === 'ArrowRight' ? 1 : n - 1)) % n].id } });
});
dlg.addEventListener('close', () => { if (login && !dlg.open) login = null; });
dlg.addEventListener('cancel', (e) => { if (!S.profile.name && !(sys && server())) e.preventDefault(); });
addEventListener('focus', () => { if (chatWith && S.unread[chatWith]) { delete S.unread[chatWith]; save(); drawBar(); } });

/* ---------- Démarrage ---------- */
function load(saved) { const b = blank(); if (saved && typeof saved === 'object') { S = { ...b, ...saved, profile: { ...b.profile, ...saved.profile }, settings: { ...b.settings, ...saved.settings } }; } }
/* Un jeu peut avoir été supprimé depuis Android : on demande au système ce qui est vraiment là. */
async function checkInstalled() {
  for (const f of await sys.finished()) { const g = game(f.id); if (g && !progress[g.id]) { g.installed = { dir: '', version: f.version, exe: f.exe }; g.exe = f.exe; save(); } }
  for (const g of S.games) if (g.installed && !(await sys.hasApp(g.installed.exe))) { delete g.installed; g.exe = ''; save(); }
}
document.addEventListener('visibilitychange', async () => { if (mobile && !document.hidden) { await checkInstalled(); if (!dlg.open) redrawAct(); } });
/* Au retour dans l'application, on se reconnecte sans attendre. */
document.addEventListener('visibilitychange', () => { if (mobile && !document.hidden && serverUrl() && (!ws || ws.readyState > 1)) { tries = 0; connect(); } });

/* Retire une fois pour toutes les jeux d'exemple, sauf ceux que l'on a reliés à un vrai jeu ou commentés. */
function dropSamples() {
  if (S.noSamples) return;
  const names = new Set(samples().map((g) => g.name));
  S.games = S.games.filter((g) => !((g.sample || names.has(g.name)) && !g.exe && !g.url && !g.apk && !g.installed && !S.journal.some((j) => j.gameId === g.id)));
  save();
}

async function start() {
  if (mobile) document.body.classList.add('mobile');
  let news = null;
  if (sys) {
    const boot = await sys.boot(); load(boot.state); token = boot.token; session = boot.session; myUid = boot.uid; defaultServer = boot.defaultServer; installRoot = boot.installRoot; version = boot.version; running = new Set(boot.running);
    dropSamples();
    S.friends.forEach((f) => { f.status = 'offline'; f.game = ''; });
    sys.on('progress', (p) => { if (!progress[p.id]) return; progress[p.id] = p; if (p.id === S.selected) redrawAct(); });
    sys.on('game-exit', ({ id, seconds }) => { running.delete(id); const g = game(id); if (g) g.seconds = (g.seconds || 0) + seconds; save(); pushStatus(); draw(); });
    sys.on('problem', toast);
    sys.on('update', (u) => { update = u; drawBar(); if (!running.size) toast(u.full ? `Tisombre ${u.version} est sorti.` : `Tisombre ${u.version} est prêt à être installé.`); });
    setInterval(() => sys.checkUpdate(), 4 * 36e5); setTimeout(() => sys.checkUpdate(), 4000);
    if (S.seenVersion && S.seenVersion !== version && boot.notes.length) news = boot.notes;
    S.seenVersion = version; save();
  } else {
    try { load(JSON.parse(localStorage.getItem('oree'))); } catch { /* aperçu neuf */ }
    if (!S.profile.name) {
      S.games = samples(); S.profile.name = 'Toi';
      S.journal = [['Le col est praticable', 'La montée se joue enfin d’une traite. Reste à régler la vitesse du vent.', 0, 1], ['Première tempête de sable', 'Elle cache bien l’horizon, mais elle dure trop longtemps.', 1, 4]].map(([title, text, i, d]) => ({ id: uid(), title, text, gameId: S.games[i].id, at: Date.now() - d * 864e5 }));
      S.friends = [['Inès', 'online', 'Terres rousses'], ['Milo', 'online', ''], ['Sacha', 'away', ''], ['Noé', 'offline', ''], ['Lou', 'offline', '']].map(([name, status, game], i) => ({ uid: 'exemple' + i, name, status, game }));
      S.chats.exemple1 = [{ id: 'a', text: 'Tu montres quand ta nouvelle carte ?', at: Date.now() - 6e5 }]; S.unread.exemple1 = 1;
    }
    myCode = S.profile.name + '#1A2B3C4D';
  }
  if (mobile) await checkInstalled();
  draw(); requestAnimationFrame(frame); connect(); if (sys && server()) { if (!session) signIn(); } else if (!S.profile.name) welcome();
  if (news && !dlg.open) open(`<h2>Tisombre est à jour</h2><p>Voici ce qui change dans la version ${esc(version)}.</p><ul>${news.map((n) => `<li>${esc(n)}</li>`).join('')}</ul><div class="ends"><button type="button" class="btn main" data-do="close">Continuer</button></div>`);
}
start();
}
