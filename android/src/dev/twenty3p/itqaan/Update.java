package dev.twenty3p.itqaan;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentSender;
import android.content.pm.PackageInstaller;
import android.os.Build;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Fetches the newest build of this app from GitHub and hands it to Android, which asks the reader and refuses what is not this app
 * or not signed as it is. Only when the reader asks for it. Also the receiver of what came of it.
 */
public class Update extends BroadcastReceiver {
    static final String APK = "https://github.com/bilalbox/itqaan/releases/latest/download/itqaan.apk";
    private static final int SLOW = 20_000; // ms without an answer
    private static final long MOST = 50_000_000; // bytes: it is far smaller, so this is something else
    private static final AtomicBoolean busy = new AtomicBoolean();
    /** the one Android was last given: what comes of an earlier one is of no interest */
    private static volatile int current = -1;

    static void begin(Activity a, String from) {
        if (!busy.compareAndSet(false, true)) return;
        Context c = a.getApplicationContext();
        new Thread(() -> {
            try {
                fetch(c, from);
            } catch (IOException | RuntimeException e) {
                android.util.Log.w("itqaan", e);
                drop(c);
                Main.updating("failed");
            } finally {
                busy.set(false);
            }
        }, "update").start();
    }

    /** Leaves nothing behind of what was not installed. */
    private static void drop(Context c) {
        current = -1;
        PackageInstaller all = c.getPackageManager().getPackageInstaller();
        for (PackageInstaller.SessionInfo s : all.getMySessions()) {
            try {
                all.abandonSession(s.getSessionId());
            } catch (RuntimeException e) { // it has just ended by itself
                android.util.Log.w("itqaan", e);
            }
        }
    }

    private static void fetch(Context c, String from) throws IOException {
        drop(c);
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(c.getPackageName()); // nothing else is installed by this
        if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED); // they have tapped Update
        PackageInstaller all = c.getPackageManager().getPackageInstaller();
        int id = all.createSession(p);
        current = id;
        try (PackageInstaller.Session s = all.openSession(id)) {
            HttpURLConnection web = (HttpURLConnection) new URL(from).openConnection();
            web.setConnectTimeout(SLOW);
            web.setReadTimeout(SLOW);
            try {
                if (web.getResponseCode() != 200) throw new IOException("answer " + web.getResponseCode());
                long size = web.getContentLengthLong(), got = 0;
                try (InputStream in = web.getInputStream(); OutputStream out = s.openWrite("itqaan.apk", 0, size)) {
                    byte[] some = new byte[65536];
                    for (int n; (n = in.read(some)) > 0; got += n) {
                        if (got + n > MOST) throw new IOException("too large");
                        out.write(some, 0, n);
                    }
                    s.fsync(out);
                }
                if (size >= 0 && got != size) throw new IOException("cut short");
            } finally {
                web.disconnect();
            }
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0); // Android writes the outcome in it
            IntentSender told = PendingIntent.getBroadcast(c, id, new Intent(c, Update.class), flags).getIntentSender();
            Main.updating("asking");
            s.commit(told);
        }
    }

    @Override public void onReceive(Context c, Intent i) {
        if (i.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1) != current) return;
        int how = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (how == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT);
            if (ask == null || !Main.show(ask)) {
                drop(c);
                Main.updating("failed");
            }
        } else if (how == PackageInstaller.STATUS_FAILURE_ABORTED) Main.updating("declined");
        else if (how != PackageInstaller.STATUS_SUCCESS) { // after a success this app is no longer running
            android.util.Log.w("itqaan", "update: " + how + " " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
            Main.updating("failed");
        }
    }
}
