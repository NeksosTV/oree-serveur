'use strict';
process.on('exit', (c) => console.log('fin', c));
const WebSocket = require('ws'), { execSync } = require('child_process');
const sh = (c) => execSync(c, { encoding: 'utf8', maxBuffer: 1e8 }), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (n) => sh(`adb exec-out screencap -p > essai/${n}.png`);
const tap = async (re, tries = 25) => { // appuie sur un bouton d'Android
  for (let i = 0; i < tries; i++) {
    try {
      sh('adb shell uiautomator dump /sdcard/u.xml'); const x = sh('adb shell cat /sdcard/u.xml');
      for (const n of x.match(/<node [^>]*>/g) || []) { const t = /text="([^"]*)"/.exec(n)[1], b = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(n); if (re.test(t) && /clickable="true"/.test(n)) { sh(`adb shell input tap ${(+b[1] + +b[3]) / 2} ${(+b[2] + +b[4]) / 2}`); console.log('appui :', t); return; } }
    } catch { /* l'écran bouge */ }
    await wait(1500);
  }
  console.log('bouton absent', re);
};
(async () => {
  const pages = await (await fetch('http://127.0.0.1:9333/json')).json(), ws = new WebSocket(pages[0].webSocketDebuggerUrl, { perMessageDeflate: false });
  console.log('page', pages.length, pages[0].url); ws.on('close', (c) => { console.log('connexion fermée', c); console.log(sh('adb logcat -d -b main,system,events,crash').split('\n').filter((l) => /tisombre/.test(l) && /died|kill|Kill|crash|FATAL|proc_|Exception|lowmem/.test(l)).slice(-15).join('\n')); shot('3'); process.exit(2); }); await new Promise((r) => ws.on('open', r)); setInterval(() => {}, 1e6);
  let n = 0; const p = new Map(); ws.on('message', (d) => { const m = JSON.parse(d); p.get(m.id)?.(m.result); });
  const js = async (e) => { const r = await new Promise((ok) => { p.set(++n, ok); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression: e, awaitPromise: true, returnByValue: true } })); }); return r.exceptionDetails ? 'ERREUR ' + JSON.stringify(r.exceptionDetails.exception?.description) : r.result.value; };
  console.log('accueil', await js("document.querySelector('.lead').textContent"));
  console.log('style', await js("CSS.supports('color','color-mix(in srgb,red,blue)') + ' ' + innerWidth + 'x' + innerHeight"));
  console.log('http refusé', JSON.stringify(await js("oree.install({id:'z',name:'Z',url:'http://example.com/a.apk',version:'1'})")));
  console.log('faux apk', JSON.stringify(await js("oree.install({id:'z',name:'Z',url:'https://oree-serveur.onrender.com/',version:'1'})")));
  // annulation
  js("window.c=null;oree.install({id:'c',name:'C',url:'https://f-droid.org/F-Droid.apk',version:'1'}).then(r=>window.c=r)"); await wait(700); await js("oree.cancelInstall('c')"); await wait(3000); console.log('annulé', JSON.stringify(await js('window.c')));
  // vrai parcours, avec l'interface
  await js("document.querySelector('dialog[open] [data-do=close]')?.click()");
  await js("window.n=0;const k=window.tisombreEmit;window.tisombreEmit=(c,v)=>{if(c==='progress')n++;k(c,v)};window.r=null;oree.install({id:'jeu',name:'Jeu',url:'https://f-droid.org/F-Droid.apk',version:'1'}).then(r=>window.r=r);0");
  await wait(6000); shot('2'); await tap(/^(install|installer)$/i); for (let i = 0; i < 40 && !(await js('window.r')); i++) await wait(1000);
  console.log('installé', JSON.stringify(await js('window.r')), 'progression', await js('n')); shot('3');
  const pkg = await js('window.r?.exe'); console.log('présent', await js(`oree.hasApp('${pkg}')`));
  console.log('lancé', JSON.stringify(await js(`oree.launch({exe:'${pkg}'})`))); await wait(5000); console.log('au premier plan', sh('adb shell dumpsys activity activities').match(/topResumedActivity.*/)?.[0]); shot('4');
  sh('adb shell am start -n be.tisombre.launcher/.MainActivity'); await wait(3000);
  js(`window.u=null;oree.uninstall({id:'jeu',exe:'${pkg}'}).then(r=>window.u=r)`); await wait(2500); await tap(/^(ok|uninstall|désinstaller)$/i); await wait(5000);
  console.log('désinstallé', JSON.stringify(await js('window.u')), await js(`oree.hasApp('${pkg}')`)); console.log('mise à jour', JSON.stringify(await js('oree.checkUpdate()')));
  await js("document.querySelector('[data-do=signin]')?.click()"); process.exit();
})().catch((e) => { console.log(e); process.exit(1); });
