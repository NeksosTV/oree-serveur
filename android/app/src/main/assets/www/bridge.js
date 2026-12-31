/* Relie l'interface au système Android. Sur Windows et dans l'aperçu, ce fichier ne fait rien. */
'use strict';
if (window.TisombreAndroid) {
  const wait = new Map(), heard = new Map(); let n = 0;
  const call = (name) => (arg) => new Promise((ok, no) => { const id = ++n; wait.set(id, { ok, no }); window.TisombreAndroid.call(id, name, JSON.stringify(arg ?? null)); });
  window.tisombreReply = (id, value, error) => { const p = wait.get(id); wait.delete(id); if (p) error ? p.no(new Error(error)) : p.ok(value); };
  window.tisombreEmit = (channel, value) => heard.get(channel)?.(value);
  const none = async () => null;
  window.oree = {
    mobile: true,
    boot: call('boot'), session: call('session'), install: call('install'), cancelInstall: call('cancelInstall'), launch: call('launch'), uninstall: call('uninstall'),
    hasApp: call('hasApp'), finished: call('finished'), fetchImage: call('fetchImage'), readImage: call('readImage'), metered: call('metered'), checkUpdate: call('checkUpdate'), applyUpdate: call('applyUpdate'), copy: call('copy'),
    save: (state) => window.TisombreAndroid.save(JSON.stringify(state)), theme: (color) => window.TisombreAndroid.theme(color),
    on: (channel, fn) => heard.set(channel, fn),
    window: () => {}, loginItem: none, pickExe: none, pickImage: none, pickDir: none, reveal: none
  };
}
