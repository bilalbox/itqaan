package dev.itqaan.pocket;

import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;

/** A second recording of the microphone, outside the web view. Only how loud it is gets kept. */
class Level {
    static volatile boolean on;
    private static int most;

    static void start() {
        if (on) return;
        on = true;
        new Thread(() -> {
            AudioRecord r = null;
            try {
                int size = AudioRecord.getMinBufferSize(48000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
                r = new AudioRecord(MediaRecorder.AudioSource.MIC, 48000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, size * 4);
                r.startRecording();
                short[] x = new short[4800];
                while (on) {
                    int n = r.read(x, 0, x.length);
                    if (n < 0) break;
                    int m = 0;
                    for (int i = 0; i < n; i++) m = Math.max(m, Math.abs(x[i]));
                    synchronized (Level.class) { most = Math.max(most, m); }
                }
            } catch (SecurityException | IllegalStateException | IllegalArgumentException e) {
                android.util.Log.w("pocket", e);
            } finally {
                on = false;
                if (r != null) r.release();
            }
        }).start();
    }

    static void stop() { on = false; }

    /** the loudest since last asked: "zero", or in dB */
    static synchronized String take() {
        int m = most;
        most = 0;
        return m == 0 ? "zero" : Math.round(20 * Math.log10(m / 32768.0)) + "dB";
    }
}
