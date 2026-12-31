package be.tisombre.launcher;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Tisombre pour Android : affiche la même interface que sur Windows et lui donne accès au téléphone. */
public class MainActivity extends Activity {
    /* Adresse fixe : aucun autre serveur ne peut proposer une mise à jour de l'application. */
    private static final String SERVER = "oree-serveur.onrender.com", UPDATES = "https://" + SERVER + "/maj/";
    private static final String HOST = "app.tisombre.local", PAGE = "https://" + HOST + "/index.html";
    private static final String ACTION = "be.tisombre.launcher.INSTALLATION";
    private static final String IMAGE = "[0-9a-f-]{36}\\.jpg";

    private interface Done { void end(boolean ok, String text); }

    private final ExecutorService work = Executors.newCachedThreadPool();
    private final Map<Integer, Done> sessions = new ConcurrentHashMap<>();
    private final Set<String> cancelled = Collections.newSetFromMap(new ConcurrentHashMap<>());
    private final Set<String> busy = Collections.newSetFromMap(new ConcurrentHashMap<>());
    private volatile JSONObject update;
    private WebView web;
    private FrameLayout root;

    private final BroadcastReceiver results = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) {
            int id = i.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1), status = i.getIntExtra(PackageInstaller.EXTRA_STATUS, -999);
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT);
                if (ask != null) startActivity(ask);
                return;
            }
            Done d = sessions.remove(id);
            if (d == null) return;
            if (status == PackageInstaller.STATUS_SUCCESS) d.end(true, null);
            else if (status == PackageInstaller.STATUS_FAILURE_ABORTED) d.end(false, null);
            else d.end(false, explain(status));
        }
    };

    private static String explain(int status) {
        switch (status) {
            case PackageInstaller.STATUS_FAILURE_CONFLICT: return "Une autre version de ce jeu est déjà installée, avec une signature différente. Désinstalle-la d’abord.";
            case PackageInstaller.STATUS_FAILURE_STORAGE: return "Il n’y a pas assez de place sur le téléphone.";
            case PackageInstaller.STATUS_FAILURE_INCOMPATIBLE: return "Ce jeu n’est pas compatible avec ce téléphone.";
            case PackageInstaller.STATUS_FAILURE_BLOCKED: return "Android a bloqué l’installation.";
            case PackageInstaller.STATUS_FAILURE_INVALID: return "Le fichier APK n’est pas valide.";
            default: return "Android n’a pas pu installer le jeu.";
        }
    }

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.fond));
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.fond));
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, all) -> {
                android.graphics.Insets s = all.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(s.left, s.top, s.right, s.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(false); // vidéos de fond, toujours muettes
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG); // jamais dans la version des joueurs
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setWebViewClient(new Pages());
        web.addJavascriptInterface(new Bridge(), "TisombreAndroid");
        IntentFilter f = new IntentFilter(ACTION);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(results, f, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(results, f);
        work.execute(this::clearCache);
        web.loadUrl(PAGE);
    }

    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onDestroy() { unregisterReceiver(results); work.shutdownNow(); web.destroy(); super.onDestroy(); }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        web.evaluateJavascript("window.tisombreBack ? tisombreBack() : false", r -> { if (!"true".equals(r)) moveTaskToBack(true); });
    }

    /* ---------- Fichiers de l'interface ---------- */
    private class Pages extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (!HOST.equals(u.getHost())) return null;
            String path = u.getPath() == null ? "" : u.getPath().substring(1);
            try {
                if (path.startsWith("img/")) {
                    String name = path.substring(4);
                    if (!name.matches(IMAGE)) return missing();
                    return new WebResourceResponse("image/jpeg", null, new FileInputStream(new File(images(), name)));
                }
                String ext = path.substring(path.lastIndexOf('.') + 1);
                String type = ext.equals("js") ? "text/javascript" : ext.equals("woff2") ? "font/woff2" : MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                return new WebResourceResponse(type == null ? "application/octet-stream" : type, ext.equals("woff2") ? null : "utf-8", getAssets().open("www/" + path));
            } catch (IOException e) { return missing(); }
        }
        private WebResourceResponse missing() { return new WebResourceResponse("text/plain", "utf-8", 404, "Absent", new HashMap<>(), new ByteArrayInputStream(new byte[0])); }

        /* Seule l'interface s'affiche ici ; tout autre lien s'ouvre dans le navigateur du téléphone. */
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (HOST.equals(u.getHost())) return false;
            if ("https".equals(u.getScheme())) try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
            return true;
        }
    }

    private File images() { File d = new File(getFilesDir(), "images"); d.mkdirs(); return d; }
    private File apks() { File d = new File(getCacheDir(), "apk"); d.mkdirs(); return d; }
    private void clearCache() { File[] l = apks().listFiles(); if (l != null) for (File f : l) f.delete(); }

    /* ---------- Pont avec l'interface ---------- */
    private class Bridge {
        @JavascriptInterface public void save(String json) {
            synchronized (MainActivity.this) { try { write("etat.json", json); } catch (IOException e) { emit("problem", "Sauvegarde impossible : le téléphone est peut-être plein."); } }
        }
        @JavascriptInterface public void theme(String color) {
            if (color != null && color.matches("#[0-9a-fA-F]{6}")) runOnUiThread(() -> root.setBackgroundColor(Color.parseColor(color)));
        }
        @JavascriptInterface public void call(int id, String name, String json) {
            work.execute(() -> {
                try {
                    Object arg = new JSONArray("[" + json + "]").get(0);
                    reply(id, handle(id, name, arg), null);
                } catch (Exception e) { reply(id, null, e.getMessage() == null ? e.toString() : e.getMessage()); }
            });
        }
    }

    private static final Object LATER = new Object(); // la réponse partira quand Android aura fini

    private Object handle(int id, String name, Object arg) throws Exception {
        JSONObject o = arg instanceof JSONObject ? (JSONObject) arg : new JSONObject();
        switch (name) {
            case "boot": return boot();
            case "session": write("session", arg instanceof String ? (String) arg : ""); return JSONObject.NULL;
            case "copy":
                runOnUiThread(() -> ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("Tisombre", String.valueOf(arg))));
                return JSONObject.NULL;
            case "finished": return finished();
            case "hasApp": return present(String.valueOf(arg));
            case "fetchImage": return fetchImage(o.optString("name"));
            case "readImage": return readImage(String.valueOf(arg));
            case "metered": return ((android.net.ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).isActiveNetworkMetered();
            case "launch": return launch(o.optString("exe"));
            case "cancelInstall": cancelled.add(String.valueOf(arg)); return JSONObject.NULL;
            case "install": installGame(id, o); return LATER;
            case "uninstall": uninstall(id, o.optString("exe")); return LATER;
            case "checkUpdate": return checkUpdate();
            case "applyUpdate": applyUpdate(id); return LATER;
            default: throw new IOException("Action inconnue : " + name);
        }
    }

    private void reply(int id, Object value, String error) {
        if (value == LATER) return;
        String v = value == null ? "null" : value instanceof String ? JSONObject.quote((String) value) : value.toString();
        run("tisombreReply(" + id + "," + v + "," + (error == null ? "null" : JSONObject.quote(error)) + ")");
    }
    private void emit(String channel, Object value) { run("tisombreEmit(" + JSONObject.quote(channel) + "," + (value instanceof String ? JSONObject.quote((String) value) : value) + ")"); }
    private void run(String js) { runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript(js, null); }); }

    /* ---------- Données ---------- */
    private void write(String name, String text) throws IOException {
        File tmp = new File(getFilesDir(), name + ".tmp"), out = new File(getFilesDir(), name);
        try (FileOutputStream f = new FileOutputStream(tmp)) { f.write(text.getBytes(StandardCharsets.UTF_8)); f.getFD().sync(); }
        if (!tmp.renameTo(out)) throw new IOException("écriture impossible");
    }
    private String read(String name) {
        try (InputStream in = new FileInputStream(new File(getFilesDir(), name))) { return new String(all(in, 64 << 20), StandardCharsets.UTF_8); } catch (IOException e) { return ""; }
    }
    private static byte[] all(InputStream in, int max) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] buf = new byte[16384];
        for (int n; (n = in.read(buf)) > 0; ) { b.write(buf, 0, n); if (b.size() > max) throw new IOException("fichier trop gros"); }
        return b.toByteArray();
    }
    private static String hex(byte[] b) { StringBuilder s = new StringBuilder(); for (byte x : b) s.append(String.format("%02x", x)); return s.toString(); }

    private JSONObject boot() throws Exception {
        String token = read("identite");
        if (!token.matches("[0-9a-f]{64}")) { byte[] r = new byte[32]; new SecureRandom().nextBytes(r); token = hex(r); write("identite", token); }
        Object state = JSONObject.NULL;
        try { state = new JSONObject(read("etat.json")); } catch (Exception ignored) { }
        String uid = hex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8))).substring(0, 32);
        return new JSONObject().put("state", state).put("token", token).put("session", read("session")).put("uid", uid).put("defaultServer", SERVER)
            .put("version", BuildConfig.VERSION_NAME).put("installRoot", "").put("running", new JSONArray()).put("notes", notes());
    }
    private JSONArray notes() {
        try (InputStream in = getAssets().open("version.json")) { return new JSONObject(new String(all(in, 1 << 20), StandardCharsets.UTF_8)).getJSONArray("notes"); } catch (Exception e) { return new JSONArray(); }
    }

    /* ---------- Réseau ---------- */
    private static HttpURLConnection open(String address, int timeout) throws IOException {
        for (int hop = 0; hop < 8; hop++) {
            URL u = new URL(address);
            if (!"https".equals(u.getProtocol())) throw new IOException("Le lien doit commencer par https://");
            HttpURLConnection c = (HttpURLConnection) u.openConnection();
            c.setInstanceFollowRedirects(false); c.setConnectTimeout(30000); c.setReadTimeout(timeout); c.setUseCaches(false);
            int code = c.getResponseCode();
            if (code >= 300 && code < 400 && c.getHeaderField("Location") != null) { address = new URL(u, c.getHeaderField("Location")).toString(); c.disconnect(); continue; }
            if (code != 200) { c.disconnect(); throw new IOException("Le site a répondu « " + code + " ». Vérifie le lien."); }
            return c;
        }
        throw new IOException("Le lien tourne en rond.");
    }
    private boolean fetchImage(String name) {
        if (!name.matches(IMAGE)) return false;
        File f = new File(images(), name), tmp = new File(images(), name + ".tmp");
        if (f.exists()) return true;
        try {
            HttpURLConnection c = open("https://" + SERVER + "/image/" + name, 90000);
            try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(tmp)) { out.write(all(in, 3 << 20)); }
            return tmp.renameTo(f);
        } catch (IOException e) { tmp.delete(); return false; }
    }
    private Object readImage(String name) throws IOException {
        File f = new File(images(), name);
        if (!name.matches(IMAGE) || !f.exists()) return JSONObject.NULL;
        try (InputStream in = new FileInputStream(f)) { return android.util.Base64.encodeToString(all(in, 3 << 20), android.util.Base64.NO_WRAP); }
    }

    /* ---------- Jeux ---------- */
    private boolean present(String pkg) { try { getPackageManager().getPackageInfo(pkg, 0); return true; } catch (PackageManager.NameNotFoundException e) { return false; } }
    private static JSONObject result(boolean ok, String text) { try { return new JSONObject().put("ok", ok).put("text", text); } catch (Exception e) { throw new IllegalStateException(e); } }

    private JSONObject launch(String pkg) throws Exception {
        if (!present(pkg)) return result(false, "Ce jeu n’est plus sur le téléphone. Installe-le à nouveau.").put("gone", true);
        Intent i = getPackageManager().getLaunchIntentForPackage(pkg);
        if (i == null) return result(false, "Ce jeu ne peut pas être ouvert.");
        runOnUiThread(() -> startActivity(i));
        return result(true, null).put("tracked", false);
    }

    /* Android demande une autorisation, une seule fois, avant de laisser une application en installer d'autres. */
    private boolean mayInstall() {
        if (getPackageManager().canRequestPackageInstalls()) return true;
        runOnUiThread(() -> startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()))));
        return false;
    }
    private static final String ALLOW = "Autorise Tisombre à installer des applications, puis reviens et appuie à nouveau sur Installer.";

    private void installGame(int id, JSONObject o) throws Exception {
        String game = o.getString("id"); File apk = null;
        if (!mayInstall()) { reply(id, result(false, ALLOW), null); return; }
        if (!busy.add(game)) { reply(id, result(false, "Ce jeu est déjà en cours d’installation."), null); return; }
        cancelled.remove(game);
        try {
            apk = File.createTempFile("jeu", ".apk", apks());
            HttpURLConnection c = open(o.getString("url"), 60000);
            long total = c.getContentLengthLong(), got = 0, last = 0, mark = System.currentTimeMillis(), markGot = 0; double speed = 0;
            if (total > apks().getUsableSpace() / 2) throw new IOException("Il n’y a pas assez de place sur le téléphone.");
            try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(apk)) {
                byte[] buf = new byte[65536];
                for (int n; (n = in.read(buf)) > 0; ) {
                    if (cancelled.contains(game)) { c.disconnect(); apk.delete(); busy.remove(game); reply(id, result(false, null).put("cancelled", true), null); return; }
                    out.write(buf, 0, n); got += n;
                    long now = System.currentTimeMillis();
                    if (now - mark > 900) { speed = (got - markGot) * 1000.0 / (now - mark); mark = now; markGot = got; }
                    if (now - last > 200) { last = now; emit("progress", new JSONObject().put("id", game).put("got", got).put("total", Math.max(0, total)).put("speed", speed)); }
                }
            }
            emit("progress", new JSONObject().put("id", game).put("got", got).put("total", got).put("step", "extract"));
            PackageInfo info = getPackageManager().getPackageArchiveInfo(apk.getPath(), 0);
            if (info == null) throw new IOException("Le fichier téléchargé n’est pas un APK valide.");
            String pkg = info.packageName;
            if (pkg.equals(getPackageName())) throw new IOException("Ce lien ne mène pas à un jeu.");
            File file = apk;
            waiting(game, new JSONObject().put("id", game).put("exe", pkg).put("version", o.optString("version")).put("at", System.currentTimeMillis()));
            commit(apk, false, (ok, text) -> {
                file.delete(); busy.remove(game);
                try {
                    waiting(game, null);
                    if (ok) reply(id, result(true, null).put("dir", "").put("exe", pkg), null);
                    else reply(id, result(false, text).put("cancelled", text == null), null);
                } catch (Exception e) { reply(id, null, e.getMessage()); }
            });
        } catch (Exception e) {
            if (apk != null) apk.delete(); busy.remove(game);
            reply(id, result(false, "Installation impossible : " + (e.getMessage() == null ? "la connexion a été coupée." : e.getMessage())), null);
        }
    }

    /* Android peut fermer Tisombre pendant une installation. On note ce qui est en cours pour le retrouver à la réouverture. */
    private synchronized void waiting(String game, JSONObject what) throws Exception {
        JSONObject all = waitingList();
        if (what == null) all.remove(game); else all.put(game, what);
        write("attente.json", all.toString());
    }
    private JSONObject waitingList() { try { return new JSONObject(read("attente.json")); } catch (Exception e) { return new JSONObject(); } }
    private synchronized JSONArray finished() throws Exception {
        JSONArray done = new JSONArray(); JSONObject all = waitingList(), left = new JSONObject();
        for (java.util.Iterator<String> k = all.keys(); k.hasNext(); ) {
            String game = k.next(); JSONObject w = all.getJSONObject(game);
            try {
                if (getPackageManager().getPackageInfo(w.getString("exe"), 0).lastUpdateTime >= w.getLong("at")) { done.put(w); continue; }
            } catch (PackageManager.NameNotFoundException ignored) { }
            if (System.currentTimeMillis() - w.getLong("at") < 3600000L) left.put(game, w);
        }
        write("attente.json", left.toString());
        return done;
    }

    private void commit(File apk, boolean self, Done done) throws IOException {
        PackageInstaller pi = getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setSize(apk.length());
        if (self) p.setAppPackageName(getPackageName());
        // Si Tisombre a lui-même installé l'application, Android peut accepter sa mise à jour sans redemander.
        if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int sid = pi.createSession(p);
        sessions.put(sid, done);
        try (PackageInstaller.Session s = pi.openSession(sid)) {
            try (InputStream in = new FileInputStream(apk); OutputStream out = s.openWrite("base.apk", 0, apk.length())) {
                byte[] buf = new byte[65536]; for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                s.fsync(out);
            }
            s.commit(answer(sid).getIntentSender());
        } catch (IOException | RuntimeException e) { sessions.remove(sid); try { pi.abandonSession(sid); } catch (RuntimeException ignored) { } throw e; }
    }
    private PendingIntent answer(int code) {
        Intent i = new Intent(ACTION).setPackage(getPackageName());
        if (code < 0) i.putExtra(PackageInstaller.EXTRA_SESSION_ID, code);
        return PendingIntent.getBroadcast(this, code, i, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0));
    }

    private void uninstall(int id, String pkg) {
        if (!present(pkg)) { reply(id, result(true, null), null); return; }
        int code = -1000 - id;
        sessions.put(code, (ok, text) -> reply(id, result(ok, text == null ? "Le jeu n’a pas été désinstallé." : "Android n’a pas pu désinstaller le jeu."), null));
        getPackageManager().getPackageInstaller().uninstall(pkg, answer(code).getIntentSender());
    }

    /* ---------- Mise à jour de Tisombre ---------- */
    private static int number(String v) { int n = 0; for (String x : v.split("\\.")) n = n * 100 + Integer.parseInt(x); return n; }

    private synchronized JSONObject checkUpdate() throws Exception {
        try {
            JSONObject i;
            try (InputStream in = open(UPDATES + "android.json", 90000).getInputStream()) { i = new JSONObject(new String(all(in, 1 << 20), StandardCharsets.UTF_8)); }
            if (!i.getString("version").matches("\\d+\\.\\d+\\.\\d+") || number(i.getString("version")) <= number(BuildConfig.VERSION_NAME)) return new JSONObject().put("update", JSONObject.NULL);
            JSONObject u = new JSONObject().put("version", i.getString("version")).put("notes", i.getJSONArray("notes")).put("ready", true);
            boolean fresh = update == null || !update.getString("version").equals(i.getString("version"));
            update = i;
            if (fresh) emit("update", u);
            return new JSONObject().put("update", u);
        } catch (Exception e) { return new JSONObject().put("failed", true); }
    }

    private void applyUpdate(int id) throws Exception {
        JSONObject u = update;
        if (u == null) { reply(id, result(false, "Aucune mise à jour à installer."), null); return; }
        if (!busy.isEmpty()) { reply(id, result(false, "Attends la fin de l’installation en cours."), null); return; }
        if (!mayInstall()) { reply(id, result(false, ALLOW), null); return; }
        if (!u.getString("file").matches("[\\w.-]+\\.apk")) throw new IOException("Mise à jour mal décrite.");
        File apk = File.createTempFile("tisombre", ".apk", apks());
        try {
            byte[] b;
            try (InputStream in = open(UPDATES + u.getString("file"), 90000).getInputStream()) { b = all(in, 64 << 20); }
            if (!hex(MessageDigest.getInstance("SHA-256").digest(b)).equals(u.getString("sha256"))) throw new IOException("Le fichier reçu est abîmé.");
            try (FileOutputStream out = new FileOutputStream(apk)) { out.write(b); }
            commit(apk, true, (ok, text) -> { apk.delete(); reply(id, result(ok, text == null ? "Mise à jour annulée." : text.replace("ce jeu", "Tisombre").replace("le jeu", "Tisombre")), null); });
        } catch (Exception e) { apk.delete(); reply(id, result(false, "Mise à jour impossible : " + e.getMessage()), null); }
    }
}
