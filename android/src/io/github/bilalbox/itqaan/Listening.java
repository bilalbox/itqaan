package io.github.bilalbox.itqaan;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/** Lets the page keep the microphone while the phone is locked, and tells the reciter so. It records nothing itself. */
public class Listening extends Service {
    static final String STOP = "stop";
    private PowerManager.WakeLock awake;

    @Override public int onStartCommand(Intent intent, int flags, int id) {
        if (intent != null && STOP.equals(intent.getAction())) {
            Main.stopListening(); // the page puts the microphone down, then ends this service
            return START_NOT_STICKY;
        }
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("listening", getString(R.string.listening), NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, Main.class), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, Listening.class).setAction(STOP), PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder n = new Notification.Builder(this, "listening")
            .setSmallIcon(R.drawable.mic)
            .setContentTitle(getString(R.string.listening))
            .setContentIntent(open)
            .addAction(new Notification.Action.Builder(null, getString(R.string.stop), stop).build())
            .setVisibility(Notification.VISIBILITY_PUBLIC) // or a locked phone may hide the button
            .setOngoing(true);
        if (Build.VERSION.SDK_INT >= 31) n.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        try {
            if (Build.VERSION.SDK_INT >= 30) startForeground(1, n.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            else startForeground(1, n.build());
        } catch (RuntimeException e) { // the app had left the screen, or may not use the microphone
            android.util.Log.w("itqaan", e);
            Main.stopListening();
            stopSelf();
            return START_NOT_STICKY;
        }
        if (awake == null) {
            awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "itqaan:listening");
            awake.acquire();
        }
        return START_NOT_STICKY;
    }

    @Override public void onDestroy() {
        if (awake != null) awake.release();
        awake = null;
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
