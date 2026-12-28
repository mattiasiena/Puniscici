package it.puniscimi.gioco;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.*;
import java.io.IOException;

/** Mostra il gioco contenuto in assets/. Non usa la rete. */
public class Gioco extends Activity {
  private static final String HOST = "puniscimi.invalid";
  private WebView web;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    web = new WebView(this);
    web.setBackgroundColor(0xffd81e5b);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setTextZoom(100);
    s.setAllowFileAccess(false);
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        String p = r.getUrl().getPath();
        if (HOST.equals(r.getUrl().getHost()) && p != null && p.length() > 1) {
          try { return new WebResourceResponse(tipo(p), "utf-8", getAssets().open(p.substring(1))); }
          catch (IOException e) { /* file assente: risposta vuota qui sotto */ }
        }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Assente", null, new java.io.ByteArrayInputStream(new byte[0]));
      }
      @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
        if (url.startsWith("https://" + HOST + "/")) return false;
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } // i link si aprono nel browser
        catch (ActivityNotFoundException e) { /* nessun browser: resta nel gioco */ }
        return true;
      }
    });
    setContentView(web);
    web.loadUrl("https://" + HOST + "/index.html");
  }

  private static String tipo(String p) {
    if (p.endsWith(".html")) return "text/html";
    if (p.endsWith(".css")) return "text/css";
    if (p.endsWith(".js")) return "text/javascript";
    if (p.endsWith(".woff2")) return "font/woff2";
    if (p.endsWith(".png")) return "image/png";
    return "application/octet-stream";
  }

  @Override public void onBackPressed() {
    web.evaluateJavascript("window.indietro ? indietro() : false", new ValueCallback<String>() {
      @Override public void onReceiveValue(String v) { if (!"true".equals(v)) moveTaskToBack(true); }
    });
  }
  @Override protected void onPause() { super.onPause(); web.onPause(); }
  @Override protected void onResume() { super.onResume(); web.onResume(); }
  @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
