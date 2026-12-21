package com.financialfree.app;

import android.app.Application;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.os.Build;
import android.util.Log;
import com.google.firebase.FirebaseApp;
import com.google.firebase.appcheck.FirebaseAppCheck;
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory;

public class FinancialFreeApp extends Application {

    private static final String TAG = "FinancialFreeApp";

    @Override
    public void onCreate() {
        super.onCreate();
        try {
            FirebaseApp.initializeApp(this);
            if (!BuildConfig.DEBUG) {
                FirebaseAppCheck appCheck = FirebaseAppCheck.getInstance();
                appCheck.installAppCheckProviderFactory(
                    PlayIntegrityAppCheckProviderFactory.getInstance()
                );
            }
        } catch (Exception e) {
            Log.e(TAG, "Firebase initialization failed", e);
        }
        createNotificationChannels();
    }

    public void createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager == null) return;

            NotificationChannel general = new NotificationChannel(
                getString(R.string.notification_channel_id),
                getString(R.string.notification_channel_name),
                NotificationManager.IMPORTANCE_HIGH
            );
            general.setDescription("General announcements and important account notices");
            manager.createNotificationChannel(general);

            NotificationChannel payments = new NotificationChannel(
                getString(R.string.notification_channel_payments_id),
                getString(R.string.notification_channel_payments_name),
                NotificationManager.IMPORTANCE_HIGH
            );
            payments.setDescription("Payment requests, due reminders, and ledger alerts");
            manager.createNotificationChannel(payments);

            NotificationChannel security = new NotificationChannel(
                getString(R.string.notification_channel_security_id),
                getString(R.string.notification_channel_security_name),
                NotificationManager.IMPORTANCE_HIGH
            );
            security.setDescription("Sign-in alerts, password resets, and security updates");
            manager.createNotificationChannel(security);
        }
    }
}
