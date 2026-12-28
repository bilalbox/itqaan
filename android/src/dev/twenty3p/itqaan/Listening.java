package dev.twenty3p.itqaan;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.ToneGenerator;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

/** Lets the page keep the microphone, or go on playing a qari, while the phone is locked, and offers lock-screen controls in Voice mode. Records and plays nothing itself. */
public class Listening extends Service {
    static final String STOP = "stop";
    static final String TOGGLE = "toggle";
    static final String PREV = "prev";
    static final String NEXT = "next";
    static final String UPDATE = "update";
    static final String PLAY = "play";
    /** is the page listening or playing, as far as this app knows? */
    static volatile boolean on;
    /** it plays a qari, and has no microphone */
    static volatile boolean playing;
    private static final int LOST = 2; // the notification; 1 is that itqaan is listening
    private PowerManager.WakeLock awake;
    private MediaSession media;

    private PendingIntent actionIntent(int code, String action) {
        return PendingIntent.getService(this, code, new Intent(this, Listening.class).setAction(action), PendingIntent.FLAG_IMMUTABLE);
    }

    private Notification.Builder baseNotification(String title, String subtitle) {
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, Main.class), PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder n = new Notification.Builder(this, "listening")
            .setSmallIcon(playing ? R.drawable.play : R.drawable.mic)
            .setContentTitle(title)
            .setContentIntent(open)
            .setVisibility(Notification.VISIBILITY_PUBLIC) // or a locked phone may hide the controls
            .setOngoing(true);
        if (subtitle != null && !subtitle.isEmpty()) n.setContentText(subtitle);
        if (Build.VERSION.SDK_INT >= 31) n.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return n;
    }

    private void ensureMedia() {
        if (media != null) return;
        media = new MediaSession(this, "itqaan");
        media.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { Main.sendAction("itqaan-toggle"); }
            @Override public void onPause() { Main.sendAction("itqaan-toggle"); }
            @Override public void onSkipToPrevious() { Main.sendAction("itqaan-prev"); }
            @Override public void onSkipToNext() { Main.sendAction("itqaan-next"); }
            @Override public void onStop() { if (!Main.stopListening()) stopSelf(); }
            @Override public void onCustomAction(String action, Bundle extras) { if (STOP.equals(action)) onStop(); }
        });
        media.setActive(true);
    }

    private void updateVoiceNotification(Intent intent) {
        if (!on) { // it has ended meanwhile, and this must not begin it anew
            stopSelf();
            return;
        }
        String title = intent.getStringExtra("title");
        String subtitle = intent.getStringExtra("subtitle");
        boolean paused = intent.getBooleanExtra("paused", false);
        String prev = intent.getStringExtra("prev");
        String next = intent.getStringExtra("next");
        String pause = intent.getStringExtra("pause");
        String stop = intent.getStringExtra("stop");
        if (title == null || title.isEmpty()) title = getString(playing ? R.string.playing : R.string.listening);
        if (stop == null || stop.isEmpty()) stop = getString(R.string.stop);
        ensureMedia();
        media.setMetadata(new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, subtitle == null ? "" : subtitle)
            .build());
        long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
            | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_STOP;
        media.setPlaybackState(new PlaybackState.Builder()
            .setActions(actions)
            .addCustomAction(STOP, stop, R.drawable.stop) // from Android 13 the lock screen shows these, not the notification's own
            .setState(paused ? PlaybackState.STATE_PAUSED : PlaybackState.STATE_PLAYING, PlaybackState.PLAYBACK_POSITION_UNKNOWN, paused ? 0f : 1f)
            .build());
        Notification.Builder n = baseNotification(title, subtitle)
            .addAction(new Notification.Action.Builder(Icon.createWithResource(this, R.drawable.prev), prev == null ? "" : prev, actionIntent(2, PREV)).build())
            .addAction(new Notification.Action.Builder(Icon.createWithResource(this, paused ? R.drawable.play : R.drawable.pause), pause == null ? "" : pause, actionIntent(3, TOGGLE)).build())
            .addAction(new Notification.Action.Builder(Icon.createWithResource(this, R.drawable.next), next == null ? "" : next, actionIntent(4, NEXT)).build())
            .addAction(new Notification.Action.Builder(Icon.createWithResource(this, R.drawable.stop), stop, actionIntent(1, STOP)).build())
            .setStyle(new Notification.MediaStyle().setMediaSession(media.getSessionToken()).setShowActionsInCompactView(0, 1, 2));
        getSystemService(NotificationManager.class).notify(1, n.build());
        stayAwake(!paused); // a pause may be long, and a press on the controls wakes the phone
    }

    private void stayAwake(boolean yes) {
        if (yes && awake == null) {
            awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "itqaan:listening");
            awake.acquire();
        } else if (!yes && awake != null) {
            awake.release();
            awake = null;
        }
    }

    @Override public int onStartCommand(Intent intent, int flags, int id) {
        String action = intent == null ? null : intent.getAction();
        if (STOP.equals(action)) {
            if (!Main.stopListening()) stopSelf(); // the page puts the microphone down, then ends this service
            return START_NOT_STICKY;
        }
        if (TOGGLE.equals(action)) {
            Main.sendAction("itqaan-toggle");
            return START_NOT_STICKY;
        }
        if (PREV.equals(action)) {
            Main.sendAction("itqaan-prev");
            return START_NOT_STICKY;
        }
        if (NEXT.equals(action)) {
            Main.sendAction("itqaan-next");
            return START_NOT_STICKY;
        }
        if (UPDATE.equals(action)) {
            updateVoiceNotification(intent);
            return START_NOT_STICKY;
        }
        playing = PLAY.equals(action);
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("listening", getString(R.string.listening), NotificationManager.IMPORTANCE_LOW));
        Notification.Builder n = baseNotification(getString(playing ? R.string.playing : R.string.listening), null)
            .addAction(new Notification.Action.Builder(null, getString(playing ? R.string.silence : R.string.stop), actionIntent(1, STOP)).build());
        try {
            if (Build.VERSION.SDK_INT >= 30) startForeground(1, n.build(), playing ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK : ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            else startForeground(1, n.build());
        } catch (RuntimeException e) { // the app had left the screen, or may not use the microphone
            android.util.Log.w("itqaan", e);
            Main.stopListening();
            stopSelf();
            return START_NOT_STICKY;
        }
        on = true;
        nm.cancel(LOST);
        stayAwake(true);
        return START_NOT_STICKY;
    }

    /** Listening broke off, and whoever has the phone in a pocket cannot see it: says so aloud. */
    static void lost(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("lost", c.getString(R.string.lost), NotificationManager.IMPORTANCE_HIGH));
        PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, Main.class), PendingIntent.FLAG_IMMUTABLE);
        nm.notify(LOST, new Notification.Builder(c, "lost").setSmallIcon(R.drawable.mic).setContentTitle(c.getString(R.string.lost))
            .setContentIntent(open).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PUBLIC).build());
        try { // notifications may be off, or silent: the sound goes where the pings go
            ToneGenerator tone = new ToneGenerator(AudioManager.STREAM_MUSIC, 70);
            tone.startTone(ToneGenerator.TONE_PROP_NACK, 600);
            new Handler(Looper.getMainLooper()).postDelayed(tone::release, 1000);
        } catch (RuntimeException e) {
            android.util.Log.w("itqaan", e);
        }
    }

    @Override public void onDestroy() {
        on = false;
        if (media != null) {
            media.setActive(false);
            media.release();
            media = null;
        }
        stayAwake(false);
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
