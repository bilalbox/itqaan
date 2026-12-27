package dev.itqaan.pocket;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.IBinder;
import android.os.PowerManager;

/** Tells Android, and the reader, that the microphone is in use while the phone is locked. It records nothing itself. */
public class Ear extends Service {
    static boolean on;
    private PowerManager.WakeLock awake;

    @Override public int onStartCommand(Intent intent, int flags, int id) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("ear", "Listening", NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, Main.class), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent end = PendingIntent.getActivity(this, 1,
            new Intent(this, Main.class).setAction("stop"), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, "ear")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle("Itqaan pocket test is listening")
            .setContentIntent(open)
            .addAction(new Notification.Action.Builder(null, "Stop", end).build())
            .setOngoing(true)
            .build();
        if (android.os.Build.VERSION.SDK_INT >= 30) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        else startForeground(1, n);
        if (awake == null) {
            awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "itqaan:pocket");
            awake.acquire(2 * 60 * 60 * 1000L); // never longer than any of the tests
        }
        on = true;
        return START_NOT_STICKY;
    }

    @Override public void onDestroy() {
        on = false;
        if (awake != null && awake.isHeld()) awake.release();
    }

    @Override public void onTaskRemoved(Intent root) { stopSelf(); }

    @Override public IBinder onBind(Intent intent) { return null; }
}
