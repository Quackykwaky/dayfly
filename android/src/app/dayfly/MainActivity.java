package app.dayfly;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.AssetFileDescriptor;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/** A thin native shell: the web app runs from bundled assets on a secure, private origin. */
public class MainActivity extends Activity {
  static final String HOST = "appassets.androidplatform.net";
  static final String HOME = "https://" + HOST + "/index.html";
  private static final int REQ_MEDIA = 10, REQ_NOTE = 11;
  private WebView web;
  private PermissionRequest pending;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
    web = new WebView(this);
    FrameLayout root = new FrameLayout(this);
    root.setBackgroundColor(Color.WHITE);
    root.addView(web);
    root.setOnApplyWindowInsetsListener((v, in) -> {
      if (Build.VERSION.SDK_INT >= 30) {
        Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
        v.setPadding(i.left, i.top, i.right, i.bottom);
        return WindowInsets.CONSUMED;
      }
      v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
      return in.consumeSystemWindowInsets();
    });
    setContentView(root);

    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setTextZoom(100);
    s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW); // Swarm server on local Wi-Fi
    web.addJavascriptInterface(new Bridge(), "DayflyNative");
    web.setWebViewClient(new Client());
    web.setWebChromeClient(new WebChromeClient() {
      /** Without this, Android draws a grey play icon wherever a video has no picture yet. */
      @Override public android.graphics.Bitmap getDefaultVideoPoster() { return android.graphics.Bitmap.createBitmap(1, 1, android.graphics.Bitmap.Config.ARGB_8888); }
      @Override public void onPermissionRequest(PermissionRequest r) { runOnUiThread(() -> askMedia(r)); }
    });
    if (Build.VERSION.SDK_INT >= 33) {
      getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
    }
    web.loadUrl(HOME);
  }

  @Override public void onBackPressed() { back(); }

  private void back() {
    web.evaluateJavascript("!!(window.__dayflyBack && window.__dayflyBack())", r -> { if (!"true".equals(r)) moveTaskToBack(true); });
  }

  @Override protected void onPause() { super.onPause(); web.onPause(); }
  @Override protected void onResume() { super.onResume(); web.onResume(); }
  @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

  // ---------- Camera and microphone ----------
  private boolean has(String p) { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

  private void askMedia(PermissionRequest r) {
    if (!HOST.equals(r.getOrigin().getHost())) { r.deny(); return; }
    List<String> need = new ArrayList<>();
    for (String res : r.getResources()) {
      if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res) && !has(Manifest.permission.CAMERA)) need.add(Manifest.permission.CAMERA);
      if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res) && !has(Manifest.permission.RECORD_AUDIO)) need.add(Manifest.permission.RECORD_AUDIO);
    }
    if (need.isEmpty()) { answer(r); return; }
    if (pending != null) pending.deny();
    pending = r;
    requestPermissions(need.toArray(new String[0]), REQ_MEDIA);
  }

  /** Grants only what Android granted; the web side falls back to video without sound. */
  private void answer(PermissionRequest r) {
    List<String> ok = new ArrayList<>();
    boolean missing = false;
    for (String res : r.getResources()) {
      if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res) && has(Manifest.permission.CAMERA)) ok.add(res);
      else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res) && has(Manifest.permission.RECORD_AUDIO)) ok.add(res);
      else missing = true;
    }
    if (ok.isEmpty() || missing) r.deny(); else r.grant(ok.toArray(new String[0]));
  }

  @Override public void onRequestPermissionsResult(int code, String[] p, int[] g) {
    if (code == REQ_MEDIA && pending != null) { PermissionRequest r = pending; pending = null; answer(r); }
  }

  // ---------- Bundled web app ----------
  private class Client extends WebViewClient {
    @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
      if (HOST.equals(r.getUrl().getHost())) return false;
      if (r.isForMainFrame() && "https".equals(r.getUrl().getScheme())) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (Exception ignored) { }
      }
      return true; // the bridge is never exposed to another site
    }
    @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
      Uri u = r.getUrl();
      if (!HOST.equals(u.getHost())) return null;
      String path = u.getPath();
      if (path == null || path.equals("/")) path = "/index.html";
      if (path.contains("..")) return status(404, "Not Found");
      try { return serve("www" + path, r.getRequestHeaders()); } catch (IOException e) { return status(404, "Not Found"); }
    }
  }

  private static WebResourceResponse status(int code, String text) {
    return new WebResourceResponse("text/plain", "utf-8", code, text, new HashMap<>(), new ByteArrayInputStream(new byte[0]));
  }

  private WebResourceResponse serve(String asset, Map<String, String> req) throws IOException {
    String mime = mimeOf(asset);
    Map<String, String> h = new HashMap<>();
    h.put("Cache-Control", "no-cache");
    if (mime.startsWith("video/")) { // stored uncompressed, so the length is known
      AssetFileDescriptor fd = getAssets().openFd(asset);
      long len = fd.getLength(), from = 0, to = len - 1;
      fd.close();
      h.put("Accept-Ranges", "bytes");
      String range = req.get("Range");
      if (range == null) range = req.get("range");
      if (range == null || !range.startsWith("bytes=")) return new WebResourceResponse(mime, null, 200, "OK", h, getAssets().open(asset));
      try {
        String[] p = range.substring(6).split(",")[0].split("-", 2);
        if (p[0].isEmpty()) from = Math.max(0, len - Long.parseLong(p[1]));
        else { from = Long.parseLong(p[0]); if (!p[1].isEmpty()) to = Math.min(to, Long.parseLong(p[1])); }
      } catch (NumberFormatException e) { from = 0; to = len - 1; }
      if (from > to) return status(416, "Range Not Satisfiable");
      h.put("Content-Range", "bytes " + from + "-" + to + "/" + len);
      // The web view reads the Range header too and skips to it by itself, so the stream must start at the
      // beginning of the file and only its end is cut.
      return new WebResourceResponse(mime, null, 206, "Partial Content", h, new Head(getAssets().open(asset), to + 1));
    }
    return new WebResourceResponse(mime, mime.startsWith("text/") || mime.endsWith("json") || mime.endsWith("svg+xml") ? "utf-8" : null,
        200, "OK", h, getAssets().open(asset));
  }

  private static String mimeOf(String p) {
    String e = p.substring(p.lastIndexOf('.') + 1).toLowerCase();
    switch (e) {
      case "html": return "text/html";
      case "js": case "mjs": return "text/javascript";
      case "css": return "text/css";
      case "json": return "application/json";
      case "webmanifest": return "application/manifest+json";
      case "svg": return "image/svg+xml";
      case "png": return "image/png";
      case "jpg": case "jpeg": return "image/jpeg";
      case "woff2": return "font/woff2";
      case "mp4": return "video/mp4";
      case "webm": return "video/webm";
      case "wasm": return "application/wasm";
      default: return "application/octet-stream";
    }
  }

  /** The first `left` bytes of a stream. */
  private static final class Head extends java.io.FilterInputStream {
    private long left;
    Head(InputStream in, long left) { super(in); this.left = left; }
    @Override public int read() throws IOException { if (left <= 0) return -1; int c = in.read(); if (c >= 0) left--; return c; }
    @Override public int read(byte[] b, int o, int n) throws IOException {
      if (left <= 0) return -1;
      int r = in.read(b, o, (int) Math.min(n, left)); if (r > 0) left -= r; return r;
    }
    @Override public long skip(long n) throws IOException { long k = in.skip(Math.min(n, left)); left -= k; return k; }
    @Override public int available() { return (int) Math.min(Integer.MAX_VALUE, left); }
    @Override public boolean markSupported() { return false; }
  }

  // ---------- Bridge used by app/src/state/native.ts ----------
  private static final class Pending { File file; OutputStream out; String name, mime; }

  private class Bridge {
    private final Map<String, Pending> files = new ConcurrentHashMap<>();
    /** Films already in the gallery, by name and size, so that Save followed by Share does not store two copies. */
    private final Map<String, Uri> saved = new ConcurrentHashMap<>();

    @JavascriptInterface public String beginFile(String name, String mime) {
      try {
        Pending p = new Pending();
        p.name = name.replaceAll("[^A-Za-z0-9 ._-]", "_");
        p.mime = mime.startsWith("video/webm") ? "video/webm" : "video/mp4";
        String id = UUID.randomUUID().toString();
        p.file = new File(getCacheDir(), id);
        p.out = new FileOutputStream(p.file);
        files.put(id, p);
        return id;
      } catch (IOException e) { return ""; }
    }
    @JavascriptInterface public boolean appendChunk(String id, String base64) {
      Pending p = files.get(id);
      if (p == null) return false;
      try { p.out.write(Base64.decode(base64, Base64.DEFAULT)); return true; } catch (Exception e) { return false; }
    }
    @JavascriptInterface public boolean finishSave(String id) { return publish(id) != null; }
    @JavascriptInterface public boolean finishShare(String id) {
      Pending p = files.get(id);
      Uri u = publish(id);
      if (u == null) return false;
      Intent send = new Intent(Intent.ACTION_SEND).setType(p.mime).putExtra(Intent.EXTRA_STREAM, u)
          .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
      send.setClipData(ClipData.newRawUri(p.name, u));
      runOnUiThread(() -> startActivity(Intent.createChooser(send, "Share your day")));
      return true;
    }
    /** Sharing also saves: the film ends up in Movies/Dayfly either way. */
    private Uri publish(String id) {
      Pending p = files.remove(id);
      if (p == null) return null;
      Uri u = null;
      try {
        p.out.close();
        String key = p.name + '/' + p.file.length();
        Uri before = saved.get(key);
        if (before != null && exists(before)) return before;
        ContentValues v = new ContentValues();
        v.put(MediaStore.Video.Media.DISPLAY_NAME, p.name);
        v.put(MediaStore.Video.Media.MIME_TYPE, p.mime);
        v.put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/Dayfly");
        v.put(MediaStore.Video.Media.IS_PENDING, 1);
        u = getContentResolver().insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, v);
        if (u == null) return null;
        try (InputStream in = new FileInputStream(p.file); OutputStream out = getContentResolver().openOutputStream(u)) { in.transferTo(out); }
        v.clear();
        v.put(MediaStore.Video.Media.IS_PENDING, 0);
        getContentResolver().update(u, v, null, null);
        saved.put(key, u);
        return u;
      } catch (Exception e) {
        if (u != null) getContentResolver().delete(u, null, null);
        return null;
      } finally { p.file.delete(); }
    }

    /** The web view's own answer is always 'prompt', so the app asks Android. */
    @JavascriptInterface public boolean hasCamera() { return has(Manifest.permission.CAMERA); }
    private boolean exists(Uri u) {
      try (AssetFileDescriptor f = getContentResolver().openAssetFileDescriptor(u, "r")) { return f != null; } catch (Exception e) { return false; }
    }

    @JavascriptInterface public void haptic(String kind) {
      Vibrator vb = getSystemService(Vibrator.class);
      if (vb == null || !vb.hasVibrator()) return;
      int fx = "accept".equals(kind) || "film".equals(kind) ? VibrationEffect.EFFECT_DOUBLE_CLICK
          : "start".equals(kind) || "full".equals(kind) ? VibrationEffect.EFFECT_HEAVY_CLICK
          : "stop".equals(kind) ? VibrationEffect.EFFECT_CLICK : VibrationEffect.EFFECT_TICK;
      vb.vibrate(VibrationEffect.createPredefined(fx));
    }
    @JavascriptInterface public void scheduleSealReminder(int hour) {
      runOnUiThread(() -> {
        if (hour >= 0 && Build.VERSION.SDK_INT >= 33 && !has(Manifest.permission.POST_NOTIFICATIONS))
          requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, REQ_NOTE);
        Reminder.schedule(getApplicationContext(), hour);
      });
    }
    @JavascriptInterface public void keepAwake(boolean on) {
      runOnUiThread(() -> {
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
      });
    }
  }
}
