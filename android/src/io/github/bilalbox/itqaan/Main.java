package io.github.bilalbox.itqaan;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebViewRenderProcess;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;
import java.util.ArrayList;
import java.util.List;

/** Itqaan's site in a web view. All it adds is listening while the phone is locked: src/lib/pocket.ts is the other side of it. */
public class Main extends Activity {
    private static final String SITE = "https://itqaan.23p.dev/";
    private static final int ANSWER = 3000; // ms the page has to stop listening in
    private static Main now;
    private FrameLayout frame;
    private WebView web;
    private Uri site;
    /** the page's wish for the microphone, while the reciter is asked */
    private PermissionRequest asking;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        now = this;
        boolean debug = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        String other = debug ? getIntent().getStringExtra("url") : null; // adb: --es url http://localhost:4180/
        site = Uri.parse(other == null ? SITE : other);
        WebView.setWebContentsDebuggingEnabled(debug);
        frame = new FrameLayout(this);
        if (Build.VERSION.SDK_INT >= 30) frame.setOnApplyWindowInsetsListener((v, in) -> {
            Insets s = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(s.left, s.top, s.right, s.bottom);
            return WindowInsets.CONSUMED;
        });
        else frame.setFitsSystemWindows(true);
        setContentView(frame);
        if (Build.VERSION.SDK_INT >= 30) { // the theme's own word for the lower bar is not always heeded
            int dark = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            getWindow().getInsetsController().setSystemBarsAppearance(getResources().getBoolean(R.bool.day) ? dark : 0, dark);
        }
        if (Build.VERSION.SDK_INT >= 33)
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        load();
    }

    private void load() {
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // a correction comes unasked
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true); // Quran Lab keeps the model in a frame of its own
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false); // or it falls behind once locked
        web.addJavascriptInterface(new Shell(), "Shell");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (!r.isForMainFrame() || same(r.getUrl())) return false;
                String scheme = r.getUrl().getScheme();
                if ("https".equals(scheme) || "http".equals(scheme) || "mailto".equals(scheme)) try {
                    startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl()));
                } catch (ActivityNotFoundException e) {
                    android.util.Log.w("itqaan", e);
                }
                return true;
            }
            @Override public void onPageStarted(WebView v, String url, Bitmap icon) {
                release(); // the page that was listening has been left, or loaded again
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                if (Listening.on) Listening.lost(Main.this);
                release(); // nobody is listening any more
                frame.removeView(v);
                v.destroy();
                load();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest r) {
                boolean mic = r.getResources().length == 1 && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r.getResources()[0]);
                if (!mic || !same(r.getOrigin())) r.deny();
                else ask(r);
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest r) {
                if (asking == r) asking = null;
            }
        });
        frame.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.loadUrl(site.toString());
    }

    private boolean same(Uri a) {
        return String.valueOf(a.getScheme()).equals(site.getScheme()) && String.valueOf(a.getHost()).equals(site.getHost()) && a.getPort() == site.getPort();
    }

    private boolean may(String permission) { return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED; }

    /** The microphone, and with it what a headset and the Stop button need. Only the first is needed to listen. */
    private void ask(PermissionRequest r) {
        if (may(Manifest.permission.RECORD_AUDIO)) {
            r.grant(r.getResources());
            return;
        }
        if (asking != null) asking.deny();
        asking = r;
        List<String> want = new ArrayList<>();
        want.add(Manifest.permission.RECORD_AUDIO);
        if (Build.VERSION.SDK_INT >= 31) want.add(Manifest.permission.BLUETOOTH_CONNECT);
        if (Build.VERSION.SDK_INT >= 33) want.add(Manifest.permission.POST_NOTIFICATIONS);
        requestPermissions(want.toArray(new String[0]), 1);
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        PermissionRequest r = asking;
        asking = null;
        if (r == null) return;
        if (may(Manifest.permission.RECORD_AUDIO)) r.grant(r.getResources());
        else r.deny();
    }

    private void back() {
        if (web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    @Override public void onBackPressed() { back(); } // before Android 13

    private void release() { stopService(new Intent(this, Listening.class)); }

    /** Stop was pressed in the notification. The page may be hidden: it still hears this. False when there is no page. */
    static boolean stopListening() {
        Main m = now;
        if (m != null) m.runOnUiThread(m::stop);
        return m != null;
    }

    private void stop() {
        WebView asked = web;
        Runnable hung = () -> { // it does not answer: Stop has to stop it all the same
            if (web != asked) return;
            release();
            Listening.on = false; // the reader wanted this: no alarm
            WebViewRenderProcess page = asked.getWebViewRenderProcess();
            if (page != null) page.terminate();
        };
        frame.postDelayed(hung, ANSWER);
        asked.evaluateJavascript("dispatchEvent(new Event('itqaan-stop'))", done -> {
            frame.removeCallbacks(hung);
            release();
        });
    }

    @Override protected void onDestroy() {
        if (now == this) now = null;
        release();
        web.destroy();
        super.onDestroy();
    }

    /** what the page can ask of the app */
    private class Shell {
        @JavascriptInterface public boolean listening(boolean on) {
            Intent i = new Intent(Main.this, Listening.class);
            try {
                if (!on) stopService(i);
                else if (!may(Manifest.permission.RECORD_AUDIO)) return false;
                else startForegroundService(i);
                return on;
            } catch (RuntimeException e) { // not from the background
                android.util.Log.w("itqaan", e);
                return false;
            }
        }
    }
}
