package com.moodbite.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Typeface;
import android.os.Build;
import android.os.IBinder;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.StyleSpan;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Foreground Live Kitchen Service providing Wet-Hands Lock-Screen Controls
 * and live hardware countdown chronometer during active MoodBite cooking sessions.
 */
public class KitchenLiveService extends Service {

    public static final String CHANNEL_ID = "moodbite_live_kitchen_v1";
    public static final int NOTIFICATION_ID = 4201;

    public static final String ACTION_UPDATE = "com.moodbite.app.KITCHEN_UPDATE";
    public static final String ACTION_STOP = "com.moodbite.app.KITCHEN_STOP";
    public static final String ACTION_CMD_PREV = "com.moodbite.app.KITCHEN_CMD_PREV";
    public static final String ACTION_CMD_NEXT = "com.moodbite.app.KITCHEN_CMD_NEXT";
    public static final String ACTION_CMD_SPEAK = "com.moodbite.app.KITCHEN_CMD_SPEAK";
    public static final String ACTION_CMD_TOGGLE_TIMER = "com.moodbite.app.KITCHEN_CMD_TOGGLE_TIMER";

    private String lastDishTitle = "MoodBite Kitchen";
    private int lastStepNumber = 1;
    private int lastTotalSteps = 1;
    private String lastInstruction = "";
    private int lastRemainingSeconds = 0;
    private boolean lastTimerRunning = false;
    private String lastStepLabel = "Step";
    private String lastPrevLabel = "Prev";
    private String lastNextLabel = "Next";
    private String lastFinishLabel = "Finish";
    private String lastPauseLabel = "Pause";
    private String lastStartLabel = "Start";
    private String lastReadAloudLabel = "Read Aloud";

    private void relaunchMainActivity() {
        try {
            Intent launchIntent = new Intent(this, MainActivity.class);
            launchIntent.setFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK |
                Intent.FLAG_ACTIVITY_SINGLE_TOP |
                Intent.FLAG_ACTIVITY_CLEAR_TOP
            );
            startActivity(launchIntent);
        } catch (Exception ignored) {
            // Gracefully ignore if OS restricts activity launch from background
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        ensureNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || intent.getAction() == null) {
            return START_NOT_STICKY;
        }

        String action = intent.getAction();
        switch (action) {
            case ACTION_STOP:
                stopForeground(STOP_FOREGROUND_REMOVE);
                stopSelf();
                return START_NOT_STICKY;

            case ACTION_CMD_PREV:
                if (!KitchenLivePlugin.emitLockScreenAction("PREV")) {
                    relaunchMainActivity();
                }
                break;

            case ACTION_CMD_NEXT:
                if (!KitchenLivePlugin.emitLockScreenAction("NEXT")) {
                    relaunchMainActivity();
                }
                break;

            case ACTION_CMD_SPEAK:
                if (!KitchenLivePlugin.emitLockScreenAction("REPEAT")) {
                    relaunchMainActivity();
                }
                break;

            case ACTION_CMD_TOGGLE_TIMER:
                if (!KitchenLivePlugin.emitLockScreenAction("TOGGLE_TIMER")) {
                    relaunchMainActivity();
                }
                break;

            case ACTION_UPDATE:
            default:
                lastDishTitle = intent.getStringExtra("dishTitle") != null
                    ? intent.getStringExtra("dishTitle")
                    : lastDishTitle;
                lastStepNumber = intent.getIntExtra("stepNumber", lastStepNumber);
                lastTotalSteps = intent.getIntExtra("totalSteps", lastTotalSteps);
                lastInstruction = intent.getStringExtra("instruction") != null
                    ? intent.getStringExtra("instruction")
                    : lastInstruction;
                lastRemainingSeconds = intent.getIntExtra("remainingSeconds", 0);
                lastTimerRunning = intent.getBooleanExtra("isRunning", false);
                String stepLabelExtra = intent.getStringExtra("stepLabel");
                if (stepLabelExtra != null && !stepLabelExtra.isEmpty()) lastStepLabel = stepLabelExtra;
                String prevLabelExtra = intent.getStringExtra("prevLabel");
                if (prevLabelExtra != null && !prevLabelExtra.isEmpty()) lastPrevLabel = prevLabelExtra;
                String nextLabelExtra = intent.getStringExtra("nextLabel");
                if (nextLabelExtra != null && !nextLabelExtra.isEmpty()) lastNextLabel = nextLabelExtra;
                String finishLabelExtra = intent.getStringExtra("finishLabel");
                if (finishLabelExtra != null && !finishLabelExtra.isEmpty()) lastFinishLabel = finishLabelExtra;
                String pauseLabelExtra = intent.getStringExtra("pauseLabel");
                if (pauseLabelExtra != null && !pauseLabelExtra.isEmpty()) lastPauseLabel = pauseLabelExtra;
                String startLabelExtra = intent.getStringExtra("startLabel");
                if (startLabelExtra != null && !startLabelExtra.isEmpty()) lastStartLabel = startLabelExtra;
                String readAloudLabelExtra = intent.getStringExtra("readAloudLabel");
                if (readAloudLabelExtra != null && !readAloudLabelExtra.isEmpty()) {
                    lastReadAloudLabel = readAloudLabelExtra;
                }
                break;
        }

        Notification notification = buildLiveCookNotification();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                );
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
        } catch (Exception e) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.notify(NOTIFICATION_ID, notification);
            }
        }

        return START_NOT_STICKY;
    }

    private Notification buildLiveCookNotification() {
        Intent openAppIntent = new Intent(this, MainActivity.class);
        openAppIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentPendingIntent = PendingIntent.getActivity(
            this,
            100,
            openAppIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String cleanDishTitle = stripMarkdownMarkers(lastDishTitle);
        String headerTitle = lastStepLabel + " " + lastStepNumber + "/" + lastTotalSteps + " • " + cleanDishTitle;
        CharSequence formattedInstruction = formatMarkdownBold(lastInstruction);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_moodbite)
            .setContentTitle(headerTitle)
            .setContentText(formattedInstruction)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(formattedInstruction))
            .setContentIntent(contentPendingIntent)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setPriority(NotificationCompat.PRIORITY_HIGH);

        if (lastTimerRunning && lastRemainingSeconds > 0) {
            long targetWhenMs = System.currentTimeMillis() + (lastRemainingSeconds * 1000L);
            builder
                .setWhen(targetWhenMs)
                .setShowWhen(true)
                .setUsesChronometer(true)
                .setChronometerCountDown(true);
        } else {
            builder.setShowWhen(false).setUsesChronometer(false);
        }

        // Android SystemUI displays at most 3 notification actions.
        // Keep the action count <= 3 when a timer is active so Next/Finish is never truncated.
        if (lastRemainingSeconds > 0) {
            if (lastStepNumber > 1) {
                builder.addAction(0, lastPrevLabel, buildCommandPendingIntent(ACTION_CMD_PREV, 201));
            } else {
                builder.addAction(0, lastReadAloudLabel, buildCommandPendingIntent(ACTION_CMD_SPEAK, 202));
            }
            builder.addAction(
                0,
                lastTimerRunning ? lastPauseLabel : lastStartLabel,
                buildCommandPendingIntent(ACTION_CMD_TOGGLE_TIMER, 203)
            );
        } else {
            builder.addAction(0, lastPrevLabel, buildCommandPendingIntent(ACTION_CMD_PREV, 201));
            builder.addAction(0, lastReadAloudLabel, buildCommandPendingIntent(ACTION_CMD_SPEAK, 202));
        }
        builder.addAction(
            0,
            lastStepNumber >= lastTotalSteps ? lastFinishLabel : lastNextLabel,
            buildCommandPendingIntent(ACTION_CMD_NEXT, 204)
        );

        return builder.build();
    }

    private static final Pattern BOLD_MARKDOWN_PATTERN = Pattern.compile(
        "\\*\\*([^*]+)\\*\\*|__([^_]+)__"
    );

    private String stripMarkdownMarkers(String raw) {
        if (raw == null || raw.isEmpty()) {
            return "";
        }
        return raw
            .replaceAll("\\*\\*([^*]+)\\*\\*", "$1")
            .replaceAll("__([^_]+)__", "$1")
            .replaceAll("\\*([^*]+)\\*", "$1")
            .replace("**", "")
            .trim();
    }

    private CharSequence formatMarkdownBold(String raw) {
        if (raw == null || raw.isEmpty()) {
            return "";
        }
        SpannableStringBuilder ssb = new SpannableStringBuilder();
        Matcher matcher = BOLD_MARKDOWN_PATTERN.matcher(raw);
        int lastIndex = 0;
        while (matcher.find()) {
            String before = raw.substring(lastIndex, matcher.start()).replace("**", "");
            ssb.append(before);
            String boldText = matcher.group(1) != null ? matcher.group(1) : matcher.group(2);
            if (boldText != null && !boldText.isEmpty()) {
                int spanStart = ssb.length();
                ssb.append(boldText);
                ssb.setSpan(
                    new StyleSpan(Typeface.BOLD),
                    spanStart,
                    ssb.length(),
                    Spanned.SPAN_EXCLUSIVE_EXCLUSIVE
                );
            }
            lastIndex = matcher.end();
        }
        if (lastIndex < raw.length()) {
            ssb.append(raw.substring(lastIndex).replace("**", ""));
        }
        return ssb;
    }

    private PendingIntent buildCommandPendingIntent(String action, int requestCode) {
        Intent cmdIntent = new Intent(this, KitchenLiveService.class);
        cmdIntent.setAction(action);
        return PendingIntent.getService(
            this,
            requestCode,
            cmdIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private void ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return;
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Live Kitchen Step & Timer",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Wet-hands lock-screen cooking controls and live step timers");
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            channel.setShowBadge(false);
            manager.createNotificationChannel(channel);
        }
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
