package top.wangshui898.aimemo;

import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;

/** 到点后直接通过 USAGE_ALARM 播放系统闹铃并震动，不依赖通知渠道是否被静音。 */
public class ReminderRingService extends Service {
    static final String ACTION_START = "top.wangshui898.aimemo.RING_START";
    private static final long RING_DURATION_MS = 15_000L;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable stopRinging = () -> {
        stopPlayback();
        stopForeground(STOP_FOREGROUND_DETACH);
        stopSelf();
    };
    private MediaPlayer player;
    private Vibrator vibrator;

    @Override
    public IBinder onBind(Intent intent) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) { stopSelf(); return START_NOT_STICKY; }
        String id = intent.getStringExtra("id");
        String title = intent.getStringExtra("title");
        String body = intent.getStringExtra("body");
        long triggerAt = intent.getLongExtra("triggerAt", System.currentTimeMillis());
        boolean sound = intent.getBooleanExtra("soundEnabled", true);
        boolean vibrate = intent.getBooleanExtra("vibrateEnabled", true);
        if (id == null || id.isEmpty()) { stopSelf(); return START_NOT_STICKY; }
        Notification notification = ReminderNotifications.build(this, id, title, body, triggerAt, sound, vibrate);
        startForeground(id.hashCode(), notification);
        startPlayback(sound, vibrate);
        return START_NOT_STICKY;
    }

    private void startPlayback(boolean sound, boolean vibrate) {
        stopPlayback();
        if (sound) playSystemAlarmTone();
        if (vibrate) startVibration();
        handler.postDelayed(stopRinging, RING_DURATION_MS);
    }

    private void playSystemAlarmTone() {
        Uri tone = RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_ALARM);
        if (tone == null) tone = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        if (tone == null) tone = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        if (tone == null) return;
        try {
            AudioAttributes attributes = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
            player = new MediaPlayer();
            player.setAudioAttributes(attributes);
            player.setDataSource(this, tone);
            player.setLooping(true);
            player.prepare();
            player.start();
        } catch (Exception ignored) {
            releasePlayer();
        }
    }

    @SuppressWarnings("deprecation")
    private void startVibration() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager manager = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                vibrator = manager == null ? null : manager.getDefaultVibrator();
            } else {
                vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vibrator == null || !vibrator.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createWaveform(new long[] { 0, 650, 250, 650, 250, 650 }, 0));
            } else {
                vibrator.vibrate(new long[] { 0, 650, 250, 650, 250, 650 }, 0);
            }
        } catch (Exception ignored) { vibrator = null; }
    }

    private void releasePlayer() {
        if (player == null) return;
        try { player.stop(); } catch (Exception ignored) {}
        try { player.release(); } catch (Exception ignored) {}
        player = null;
    }

    private void stopPlayback() {
        handler.removeCallbacks(stopRinging);
        releasePlayer();
        if (vibrator != null) {
            try { vibrator.cancel(); } catch (Exception ignored) {}
            vibrator = null;
        }
    }

    @Override
    public void onDestroy() {
        stopPlayback();
        stopForeground(STOP_FOREGROUND_DETACH);
        super.onDestroy();
    }
}
