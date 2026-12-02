package com.moodbite.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

/**
 * Capacitor Bridge Plugin for MoodBite Android Live Lock-Screen Controls & Partner Alerts.
 */
@CapacitorPlugin(
    name = "KitchenLive",
    permissions = {
        @Permission(
            strings = { Manifest.permission.POST_NOTIFICATIONS },
            alias = "notifications"
        )
    }
)
public class KitchenLivePlugin extends Plugin {

    private static final String PARTNER_VOTE_CHANNEL_ID = "moodbite_partner_vote_v1";
    private static final int PARTNER_VOTE_NOTIFICATION_ID = 4202;


    private static KitchenLivePlugin activeInstance = null;
    private boolean notificationPermissionRequested = false;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.handleOnDestroy();
    }

    public static boolean emitLockScreenAction(String action) {
        KitchenLivePlugin instance = activeInstance;
        if (instance != null) {
            JSObject payload = new JSObject();
            payload.put("action", action);
            instance.notifyListeners("kitchenAction", payload);
            return true;
        }
        return false;
    }

    private boolean hasNotificationPermission(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return true;
        }
        return (
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
        );
    }

    @PluginMethod
    public void updateLiveCook(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve();
            return;
        }

        if (!hasNotificationPermission(context)) {
            if (!notificationPermissionRequested) {
                notificationPermissionRequested = true;
                requestPermissionForAlias("notifications", call, "notificationsPermsCallback");
                return;
            }
            call.resolve();
            return;
        }

        dispatchUpdateIntent(context, call);
        call.resolve();
    }

    @com.getcapacitor.annotation.PermissionCallback
    private void notificationsPermsCallback(PluginCall call) {
        Context context = getContext();
        if (context != null && hasNotificationPermission(context)) {
            dispatchUpdateIntent(context, call);
        }
        call.resolve();
    }

    private void dispatchUpdateIntent(Context context, PluginCall call) {
        String dishTitle = call.getString("dishTitle", "MoodBite Dinner");
        int stepNumber = call.getInt("stepNumber", 1);
        int totalSteps = call.getInt("totalSteps", 1);
        String instruction = call.getString("instruction", "");
        int remainingSeconds = call.getInt("remainingSeconds", 0);
        boolean isRunning = call.getBoolean("isRunning", false);
        String stepLabel = call.getString("stepLabel", "");
        String prevLabel = call.getString("prevLabel", "");
        String nextLabel = call.getString("nextLabel", "");
        String finishLabel = call.getString("finishLabel", "");
        String pauseLabel = call.getString("pauseLabel", "");
        String startLabel = call.getString("startLabel", "");
        String readAloudLabel = call.getString("readAloudLabel", "");

        Intent serviceIntent = new Intent(context, KitchenLiveService.class);
        serviceIntent.setAction(KitchenLiveService.ACTION_UPDATE);
        serviceIntent.putExtra("dishTitle", dishTitle);
        serviceIntent.putExtra("stepNumber", stepNumber);
        serviceIntent.putExtra("totalSteps", totalSteps);
        serviceIntent.putExtra("instruction", instruction);
        serviceIntent.putExtra("remainingSeconds", remainingSeconds);
        serviceIntent.putExtra("isRunning", isRunning);
        serviceIntent.putExtra("stepLabel", stepLabel);
        serviceIntent.putExtra("prevLabel", prevLabel);
        serviceIntent.putExtra("nextLabel", nextLabel);
        serviceIntent.putExtra("finishLabel", finishLabel);
        serviceIntent.putExtra("pauseLabel", pauseLabel);
        serviceIntent.putExtra("startLabel", startLabel);
        serviceIntent.putExtra("readAloudLabel", readAloudLabel);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent);
            } else {
                context.startService(serviceIntent);
            }
        } catch (Exception ignored) {
            // Gracefully ignore if OS denies background service launch
        }
    }

    @PluginMethod
    public void stopLiveCook(PluginCall call) {
        Context context = getContext();
        if (context != null) {
            try {
                Intent stopIntent = new Intent(context, KitchenLiveService.class);
                stopIntent.setAction(KitchenLiveService.ACTION_STOP);
                context.stopService(stopIntent);
            } catch (Exception ignored) {
                // Safe ignore
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void notifyPartnerVote(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve();
            return;
        }

        if (!hasNotificationPermission(context)) {
            if (!notificationPermissionRequested) {
                notificationPermissionRequested = true;
                requestPermissionForAlias("notifications", call, "partnerVoteNotificationsPermsCallback");
                return;
            }
            call.resolve();
            return;
        }

        dispatchPartnerVoteNotification(context, call);
        call.resolve();
    }

    @com.getcapacitor.annotation.PermissionCallback
    private void partnerVoteNotificationsPermsCallback(PluginCall call) {
        Context context = getContext();
        if (context != null && hasNotificationPermission(context)) {
            dispatchPartnerVoteNotification(context, call);
        }
        call.resolve();
    }

    private void dispatchPartnerVoteNotification(Context context, PluginCall call) {
        try {
            NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = new NotificationChannel(
                    PARTNER_VOTE_CHANNEL_ID,
                    "Household Partner Dinner Votes",
                    NotificationManager.IMPORTANCE_HIGH
                );
                channel.setDescription("Alerts when your household partner sends a 2-Option Dinner Vote or picks tonight's winner");
                channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                manager.createNotificationChannel(channel);
            }

            String title = call.getString("title", "🗳️ Tonight's Dinner Vote");
            String body = call.getString("body", "Tap to view the 2-Option Partner Vibe Vote.");

            Intent openAppIntent = new Intent(context, MainActivity.class);
            openAppIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent contentPendingIntent = PendingIntent.getActivity(
                context,
                102,
                openAppIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            Notification notification = new NotificationCompat.Builder(context, PARTNER_VOTE_CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_moodbite)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setContentIntent(contentPendingIntent)
                .setAutoCancel(true)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .build();

            manager.notify(PARTNER_VOTE_NOTIFICATION_ID, notification);
        } catch (Exception ignored) {
            // Gracefully ignore notification errors
        }
    }
}
