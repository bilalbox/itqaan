package dev.itqaan.pocket;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.AudioRecordingConfiguration;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

/** The least that could make a pocket mode: the page of the site in a web view, with a microphone service beside it. */
public class Main extends Activity {
    private static final String SITE = "https://itqaan.23p.dev/pocket/";
    private WebView web;
    private CheckBox service, visible, own;
    private EditText where;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        LinearLayout all = new LinearLayout(this);
        all.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (20 * getResources().getDisplayMetrics().density);
        all.setPadding(pad, pad, pad, pad);
        TextView title = new TextView(this);
        title.setText("Choose, then open the test page. To change these later, close the app from recents and start again.");
        service = new CheckBox(this);
        service.setText("Microphone service (off: see what Android does without one)");
        service.setChecked(true);
        visible = new CheckBox(this);
        visible.setText("Tell the page it is still on screen when locked (try only if it falls behind without)");
        own = new CheckBox(this);
        own.setText("Record outside the page too, to compare (try if the page gets silence)");
        where = new EditText(this);
        where.setSingleLine();
        where.setText(SITE);
        Button open = new Button(this);
        open.setText("Open");
        open.setOnClickListener(v -> ask());
        for (View v : new View[] {title, service, visible, own, where, open}) all.addView(v);
        show(all);
        Intent i = getIntent(); // for adb: --ez go true --es url ... --ez service false --ez visible true --ez own true
        if (i.hasExtra("url")) where.setText(i.getStringExtra("url"));
        service.setChecked(i.getBooleanExtra("service", true));
        visible.setChecked(i.getBooleanExtra("visible", false));
        own.setChecked(i.getBooleanExtra("own", false));
        if (i.getBooleanExtra("go", false)) ask();
    }

    /** Below the status bar and above the keyboard, which apps now have to see to themselves. */
    private void show(View v) {
        LinearLayout frame = new LinearLayout(this);
        frame.addView(v, new LinearLayout.LayoutParams(-1, -1));
        if (Build.VERSION.SDK_INT >= 30) frame.setOnApplyWindowInsetsListener((f, in) -> {
            android.graphics.Insets s = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            f.setPadding(s.left, s.top, s.right, s.bottom);
            return WindowInsets.CONSUMED;
        });
        setContentView(frame);
    }

    private void ask() {
        List<String> want = new ArrayList<>();
        want.add(Manifest.permission.RECORD_AUDIO);
        if (Build.VERSION.SDK_INT >= 31) want.add(Manifest.permission.BLUETOOTH_CONNECT);
        if (Build.VERSION.SDK_INT >= 33) want.add(Manifest.permission.POST_NOTIFICATIONS);
        want.removeIf(p -> checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED);
        if (want.isEmpty()) open();
        else requestPermissions(want.toArray(new String[0]), 1);
    }

    @Override public void onRequestPermissionsResult(int code, String[] ps, int[] got) {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) open();
    }

    private void open() {
        if (web != null) return;
        // while the app is on screen: Android does not let a microphone service begin at any other time
        if (service.isChecked()) startForegroundService(new Intent(this, Ear.class));
        if (own.isChecked()) Level.start();
        final boolean pretend = visible.isChecked();
        final Uri site = Uri.parse(where.getText().toString().trim());
        WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this) {
            @Override protected void onWindowVisibilityChanged(int v) {
                super.onWindowVisibilityChanged(pretend ? View.VISIBLE : v);
            }
        };
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true); // the SDK keeps its model in a frame of its own site
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        web.addJavascriptInterface(new Shell(), "Shell");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, android.webkit.WebResourceRequest r) {
                if (!r.isForMainFrame() || same(r.getUrl(), site)) return false;
                startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl()));
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest r) {
                boolean mic = r.getResources().length == 1 && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r.getResources()[0]);
                if (mic && same(r.getOrigin(), site)) r.grant(r.getResources());
                else r.deny();
            }
        });
        show(web);
        web.loadUrl(site.toString());
    }

    private static boolean same(Uri a, Uri b) {
        return String.valueOf(a.getScheme()).equals(b.getScheme()) && String.valueOf(a.getHost()).equals(b.getHost()) && a.getPort() == b.getPort();
    }

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if ("stop".equals(i.getAction())) finishAndRemoveTask();
    }

    @Override protected void onDestroy() {
        stopService(new Intent(this, Ear.class));
        Level.stop();
        if (web != null) web.destroy();
        super.onDestroy();
    }

    /** What Android knows of our microphone, for the report. */
    private class Shell {
        @JavascriptInterface public String state() {
            JSONObject o = new JSONObject();
            try {
                AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                PowerManager pm = getSystemService(PowerManager.class);
                o.put("service", Ear.on);
                List<AudioRecordingConfiguration> all = am.getActiveRecordingConfigurations();
                if (all.isEmpty()) o.put("rec", "none");
                if (Level.on) o.put("own", Level.take());
                for (AudioRecordingConfiguration c : all) {
                    AudioDeviceInfo d = c.getAudioDevice();
                    o.put("rec", c.isClientSilenced() ? "SILENCED" : "ok");
                    o.put("in", d == null ? "?" : kind(d.getType()));
                    o.put("hz", c.getFormat().getSampleRate());
                }
                if (Build.VERSION.SDK_INT >= 31 && am.getCommunicationDevice() != null)
                    o.put("call", kind(am.getCommunicationDevice().getType()));
                o.put("mode", am.getMode());
                o.put("screen", pm.isInteractive());
                if (pm.isPowerSaveMode()) o.put("saver", true);
                o.put("heat", pm.getCurrentThermalStatus());
                BatteryManager b = getSystemService(BatteryManager.class);
                o.put("battery", b.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY));
                o.put("mAh", b.getIntProperty(BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER) / 1000);
                if (b.isCharging()) o.put("charging", true);
            } catch (Exception e) {
                return "{\"error\":\"" + e.getClass().getSimpleName() + "\"}";
            }
            return o.toString();
        }

        private String kind(int t) {
            switch (t) {
                case AudioDeviceInfo.TYPE_BUILTIN_MIC: return "phone";
                case AudioDeviceInfo.TYPE_BUILTIN_EARPIECE: return "earpiece";
                case AudioDeviceInfo.TYPE_BUILTIN_SPEAKER: return "speaker";
                case AudioDeviceInfo.TYPE_BLUETOOTH_SCO: return "bluetooth-call";
                case AudioDeviceInfo.TYPE_BLUETOOTH_A2DP: return "bluetooth-music";
                case AudioDeviceInfo.TYPE_BLE_HEADSET: return "bluetooth-le";
                case AudioDeviceInfo.TYPE_WIRED_HEADSET: return "wired";
                case AudioDeviceInfo.TYPE_USB_HEADSET: return "usb";
                default: return "type " + t;
            }
        }
    }
}
