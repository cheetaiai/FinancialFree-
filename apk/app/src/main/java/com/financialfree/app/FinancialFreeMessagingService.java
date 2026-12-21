package com.financialfree.app;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.Manifest;
import android.os.Build;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.FirebaseFirestore;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.HashMap;
import java.util.Map;

public class FinancialFreeMessagingService extends FirebaseMessagingService {

    private static final String TAG = "FFMessagingService";
    public static final String PREFS_NAME = "financialfree_fcm_prefs";
    public static final String KEY_FCM_TOKEN = "fcm_token";

    @Override
    public void onNewToken(@NonNull String token) {
        super.onNewToken(token);
        Log.d(TAG, "FCM token refreshed");
        saveTokenLocally(this, token);
        persistTokenToFirestore(token);
    }

    @Override
    public void onMessageReceived(@NonNull RemoteMessage message) {
        super.onMessageReceived(message);
        Map<String, String> data = message.getData();
        RemoteMessage.Notification notif = message.getNotification();

        String title = notif != null && notif.getTitle() != null
            ? notif.getTitle()
            : data.getOrDefault("title", "FinancialFree");
        String body = notif != null && notif.getBody() != null
            ? notif.getBody()
            : data.getOrDefault("body", "");
        String category = data.getOrDefault("category", "general");
        String destinationUrl = data.get("destination_url");

        showNotification(title, body, category, destinationUrl);
    }

    private void showNotification(String title, String body, String category, String destinationUrl) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
                return;
            }
        }

        String channelId = getString(R.string.notification_channel_id);
        if ("payment".equalsIgnoreCase(category) || "reminder".equalsIgnoreCase(category) || "payment_request".equalsIgnoreCase(category)) {
            channelId = getString(R.string.notification_channel_payments_id);
        } else if ("security".equalsIgnoreCase(category)) {
            channelId = getString(R.string.notification_channel_security_id);
        }

        Intent intent = new Intent(this, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (destinationUrl != null && !destinationUrl.isEmpty()) {
            intent.putExtra("destination_url", destinationUrl);
        }

        PendingIntent pendingIntent = PendingIntent.getActivity(
            this,
            (int) (System.currentTimeMillis() & 0x7fff),
            intent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, channelId)
            .setSmallIcon(R.drawable.app_logo_mark)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent);

        NotificationManagerCompat.from(this).notify((int) (System.currentTimeMillis() & 0x7fffffff), builder.build());
    }

    public static void saveTokenLocally(Context context, String token) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_FCM_TOKEN, token).apply();
    }

    public static String getCachedToken(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return prefs.getString(KEY_FCM_TOKEN, "");
    }

    public static void persistTokenToFirestore(String token) {
        try {
            FirebaseUser user = FirebaseAuth.getInstance().getCurrentUser();
            if (user == null || token == null || token.isEmpty()) return;
            Map<String, Object> record = new HashMap<>();
            record.put("user_id", user.getUid());
            record.put("token", token);
            record.put("platform", "android");
            record.put("updated_at", System.currentTimeMillis());
            String docId = user.getUid() + "_" + Integer.toHexString(token.hashCode());
            FirebaseFirestore.getInstance()
                .collection("fcm_tokens")
                .document(docId)
                .set(record)
                .addOnFailureListener(e -> Log.w(TAG, "Failed to persist FCM token to Firestore", e));
        } catch (Exception e) {
            Log.e(TAG, "Error preparing FCM token record for Firestore", e);
        }
    }
}
