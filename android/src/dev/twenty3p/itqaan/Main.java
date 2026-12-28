package dev.twenty3p.itqaan;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Insets;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebViewRenderProcess;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.window.OnBackInvokedDispatcher;
import java.util.ArrayList;
import java.util.List;

/** Itqaan's site in a web view. All it adds is that listening, and Listen, go on while the phone is locked, and updating itself: src/lib/pocket.ts is the other side of it. */
public class Main extends Activity {
    private static final String SITE = "https://itqaan.23p.dev/";
    private static final int ANSWER = 3000; // ms the page has to stop listening in
    private static final int WEBVIEW = 123; // the oldest that can show the site: its colours need light-dark()
    private static Main now;
    private FrameLayout frame;
    private WebView web;
    /** in place of the site, when it cannot be shown */
    private View trouble;
    private boolean failed;
    private Uri site;
    /** the page's wish for the microphone, while the reciter is asked */
    private PermissionRequest asking;
    private static final int ALLOW = 2;
    /** the update to go on with, while the reader is asked whether this app may install it */
    private String updateWanted;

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
        int least = debug ? getIntent().getIntExtra("webview", WEBVIEW) : WEBVIEW;
        int have = webView();
        if (have >= least) load();
        else tell(R.string.old, R.string.update, this::update, have > 0 ? this::load : null);
    }

    /** The version of Chromium in this phone's web view, 0 if it has none; a name that cannot be read is given the benefit of the doubt. */
    private static int webView() {
        PackageInfo p = WebView.getCurrentWebViewPackage();
        if (p == null) return 0;
        try {
            return Integer.parseInt(p.versionName.split("\\.")[0]);
        } catch (RuntimeException e) {
            return Integer.MAX_VALUE;
        }
    }

    private void update() {
        PackageInfo p = WebView.getCurrentWebViewPackage();
        String id = p == null ? "com.google.android.webview" : p.packageName;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + id)));
        } catch (ActivityNotFoundException e) {
            open(Uri.parse("https://play.google.com/store/apps/details?id=" + id));
        }
    }

    private void open(Uri to) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, to));
        } catch (ActivityNotFoundException e) {
            android.util.Log.w("itqaan", e);
        }
    }

    /** Says what is wrong in place of the site, and what can be done. anyway: also offers to go on, unless null. */
    private void tell(int what, int act, Runnable then, Runnable anyway) {
        if (trouble != null) frame.removeView(trouble);
        LinearLayout all = new LinearLayout(this);
        all.setOrientation(LinearLayout.VERTICAL);
        all.setGravity(Gravity.CENTER);
        all.setBackgroundColor(getColor(R.color.page));
        all.setClickable(true); // nothing under it is to be touched
        int gap = Math.round(24 * getResources().getDisplayMetrics().density);
        all.setPadding(gap, gap, gap, gap);
        TextView text = new TextView(this);
        text.setText(what);
        text.setTextSize(18);
        text.setGravity(Gravity.CENTER);
        text.setPadding(0, 0, 0, gap);
        all.addView(text);
        all.addView(button(act, then));
        if (anyway != null) all.addView(button(R.string.anyway, anyway));
        trouble = all;
        if (web != null) web.setVisibility(View.INVISIBLE); // or a screen reader reads it out too
        frame.addView(all, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private Button button(int name, Runnable then) {
        Button b = new Button(this);
        b.setText(name);
        b.setOnClickListener(v -> then.run());
        b.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return b;
    }

    private void fine() {
        if (trouble != null) frame.removeView(trouble);
        trouble = null;
        if (web != null) web.setVisibility(View.VISIBLE);
    }

    private void unreachable() {
        failed = true;
        tell(R.string.offline, R.string.again, () -> {
            failed = false;
            web.loadUrl(site.toString());
        }, null);
    }

    private void load() {
        fine();
        failed = false;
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
                if ("https".equals(scheme) || "http".equals(scheme) || "mailto".equals(scheme)) open(r.getUrl());
                return true;
            }
            @Override public void onPageStarted(WebView v, String url, Bitmap icon) {
                release(); // the page that was listening has been left, or loaded again
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) unreachable(); // never opened before, or the site is saved and opens without a connection
            }
            @Override public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) {
                if (r.isForMainFrame() && e.getStatusCode() >= 500) unreachable();
            }
            @Override public void onReceivedSslError(WebView v, SslErrorHandler h, SslError e) {
                h.cancel(); // a network that wants a sign-in first, often
                if (site.toString().equals(e.getUrl())) unreachable();
            }
            @Override public void onPageFinished(WebView v, String url) {
                v.evaluateJavascript("location.protocol", at -> { // may be the last of the web view's own error page
                    if (!failed && web == v && !"\"chrome-error:\"".equals(at)) fine();
                });
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                if (Listening.on && !Listening.playing) Listening.lost(Main.this); // that the qari fell silent is heard anyway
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
        if (web != null && trouble == null && web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    @Override public void onBackPressed() { back(); } // before Android 13

    private void release() { stopService(new Intent(this, Listening.class)); }

    /** Stop was pressed in the notification. The page may be hidden: it still hears this. False when there is no page. */
    static boolean stopListening() {
        Main m = now;
        if (m == null || m.web == null) return false;
        m.runOnUiThread(m::stop);
        return true;
    }

    /** A Voice mode lock-screen or notification control was pressed (toggle, prev, next). */
    static boolean sendAction(String event) {
        Main m = now;
        if (m == null || m.web == null) return false;
        m.runOnUiThread(() -> {
            if (m.web != null) m.web.evaluateJavascript("dispatchEvent(new Event('" + event + "'))", null);
        });
        return true;
    }

    /** Android first wants to be told that this app may install one. Asked by its own dialog it forgets the update meanwhile: so before it. */
    private void updateFrom(String apk) {
        if (!getPackageManager().canRequestPackageInstalls()) {
            try {
                startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())), ALLOW);
                updateWanted = apk;
                return;
            } catch (ActivityNotFoundException e) { // then its dialog has to do
                android.util.Log.w("itqaan", e);
            }
        }
        Update.begin(this, apk);
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        if (code != ALLOW || updateWanted == null) return;
        String apk = updateWanted;
        updateWanted = null;
        if (getPackageManager().canRequestPackageInstalls()) Update.begin(this, apk);
        else updating("declined");
    }

    /** Tells the page how updating the app goes: asking, declined or failed. */
    static void updating(String how) {
        Main m = now;
        if (m != null) m.runOnUiThread(() -> {
            if (m.web != null) m.web.evaluateJavascript("dispatchEvent(new CustomEvent('itqaan-update', { detail: '" + how + "' }))", null);
        });
    }

    /** Android's own question, over the page. False when there is no page to show it over. */
    static boolean show(Intent question) {
        Main m = now;
        if (m == null) return false;
        try {
            m.startActivity(question);
            return true;
        } catch (RuntimeException e) {
            android.util.Log.w("itqaan", e);
            return false;
        }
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
        if (web != null) web.destroy();
        super.onDestroy();
    }

    /** what the page can ask of the app */
    private class Shell {
        /** for a tester's report */
        @JavascriptInterface public String version() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (PackageManager.NameNotFoundException e) {
                return "?";
            }
        }
        /** The reader wants the newest version of this app. */
        @JavascriptInterface public void update() {
            boolean debug = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
            String other = debug ? getIntent().getStringExtra("apk") : null; // adb: --es apk http://localhost:4180/some.apk
            runOnUiThread(() -> updateFrom(other == null ? Update.APK : other));
        }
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
        /** Listen begins: without a service Android refuses a locked phone the sound of the next ayah. listening(false) ends it. */
        @JavascriptInterface public boolean playing() {
            try {
                startForegroundService(new Intent(Main.this, Listening.class).setAction(Listening.PLAY));
                return true;
            } catch (RuntimeException e) { // not from the background
                android.util.Log.w("itqaan", e);
                return false;
            }
        }
        /** Updates the lock-screen and notification controls for Voice mode while pocket mode is active. */
        @JavascriptInterface public void controls(String title, String subtitle, boolean paused, String prev, String next, String pause, String stop) {
            Intent i = new Intent(Main.this, Listening.class)
                .setAction(Listening.UPDATE)
                .putExtra("title", title)
                .putExtra("subtitle", subtitle)
                .putExtra("paused", paused)
                .putExtra("prev", prev)
                .putExtra("next", next)
                .putExtra("pause", pause)
                .putExtra("stop", stop);
            try {
                startService(i);
            } catch (RuntimeException e) {
                android.util.Log.w("itqaan", e);
            }
        }
    }
}
