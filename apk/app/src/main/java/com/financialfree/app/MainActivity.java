package com.financialfree.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.ActivityManager;
import android.app.DownloadManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Log;
import android.util.LruCache;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;
import androidx.webkit.WebViewAssetLoader;
import com.google.android.play.core.review.ReviewInfo;
import com.google.android.play.core.review.ReviewManager;
import com.google.android.play.core.review.ReviewManagerFactory;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.messaging.FirebaseMessaging;
import java.io.File;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import org.json.JSONObject;

public class MainActivity extends AppCompatActivity {

    private static final String TAG = "FFMainActivity";
    private static final String PERM_PREFS = "financialfree_perm_prefs";
    private static final String APP_VERSION = "6.6.0";
    private static final int VERSION_CODE = 60600;
    private static final String OFFLINE_ENTRY_URL = "https://appassets.androidplatform.net/assets/www/index.html";

    private WebView webView;
    private SwipeRefreshLayout swipeRefresh;

    private ValueCallback<Uri[]> filePathCallback;
    private Uri cameraImageUri;
    private PermissionRequest pendingWebPermissionRequest;

    private WebViewAssetLoader assetLoader;
    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback networkCallback;
    private volatile boolean isOnlineNow = true;
    private boolean usingOfflineFallback = false;
    private boolean webPageReady = false;
    private String pendingDeepLinkUrl = null;

    private final LruCache<String, String> memoryCache = new LruCache<>(256);

    private final ActivityResultLauncher<Intent> upiPaymentLauncher =
        registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
            try {
                Intent data = result.getData();
                String response = data != null ? data.getStringExtra("response") : "";
                String normalized = response != null ? response : "";
                String upper = normalized.toUpperCase(Locale.US);
                String status;
                if (result.getResultCode() == Activity.RESULT_CANCELED && upper.isEmpty()) {
                    status = "CANCELLED";
                } else if (upper.contains("STATUS=SUCCESS")) {
                    status = "SUBMITTED";
                } else if (upper.contains("STATUS=FAILURE") || upper.contains("STATUS=FAILED")) {
                    status = "FAILURE";
                } else if (upper.contains("STATUS=SUBMITTED")) {
                    status = "SUBMITTED";
                } else {
                    status = "UNVERIFIED";
                }

                JSONObject detail = new JSONObject();
                detail.put("resultCode", result.getResultCode());
                detail.put("status", status);
                detail.put("rawResponse", normalized);
                dispatchJsEvent("financialfree_upi_return", detail.toString());
            } catch (Exception e) {
                dispatchJsEvent("financialfree_upi_return", "{\"status\":\"UNVERIFIED\",\"rawResponse\":\"\"}");
            }
        });

    private final ActivityResultLauncher<String[]> runtimePermissionsLauncher =
        registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(), result -> {
            if (pendingWebPermissionRequest != null) {
                boolean cameraGranted = isGranted(Manifest.permission.CAMERA);
                List<String> grantedResources = new ArrayList<>();
                for (String resource : pendingWebPermissionRequest.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource) && cameraGranted) {
                        grantedResources.add(resource);
                    }
                }
                if (!grantedResources.isEmpty()) {
                    pendingWebPermissionRequest.grant(grantedResources.toArray(new String[0]));
                } else {
                    pendingWebPermissionRequest.deny();
                }
                pendingWebPermissionRequest = null;
            }
            if (result != null && result.containsKey(Manifest.permission.CAMERA) && Boolean.FALSE.equals(result.get(Manifest.permission.CAMERA))) {
                handlePermissionDenied(Manifest.permission.CAMERA, "Camera access lets you scan QR codes and capture receipt photos. You can still upload images using the Photo Picker.");
            }
            if (result != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && result.containsKey(Manifest.permission.POST_NOTIFICATIONS)
                && Boolean.FALSE.equals(result.get(Manifest.permission.POST_NOTIFICATIONS))) {
                handlePermissionDenied(Manifest.permission.POST_NOTIFICATIONS, "Notifications alert you about payment reminders, bills, and account security events.");
            }
            notifyWebPermissionsChanged();
        });

    private final ActivityResultLauncher<Intent> fileChooserLauncher =
        registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
            if (filePathCallback == null) return;
            Uri[] results = null;
            if (result.getResultCode() == Activity.RESULT_OK) {
                Intent data = result.getData();
                if (data == null || data.getData() == null) {
                    if (cameraImageUri != null) {
                        results = new Uri[]{cameraImageUri};
                    }
                } else {
                    String dataString = data.getDataString();
                    if (dataString != null) {
                        results = new Uri[]{Uri.parse(dataString)};
                    }
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
            cameraImageUri = null;
        });

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);

        extractIncomingDeepLink(getIntent());
        isOnlineNow = checkNetworkAvailable();

        FirebaseUser currentUser = null;
        try {
            currentUser = FirebaseAuth.getInstance().getCurrentUser();
        } catch (Exception e) {
            Log.e(TAG, "Unable to read FirebaseAuth current user on startup", e);
        }
        if (currentUser == null && isOnlineNow && (pendingDeepLinkUrl == null || !pendingDeepLinkUrl.contains("/share/") && !pendingDeepLinkUrl.contains("/pay/"))) {
            Intent loginIntent = new Intent(this, LoginActivity.class);
            if (pendingDeepLinkUrl != null) {
                loginIntent.putExtra("destination_url", pendingDeepLinkUrl);
            }
            startActivity(loginIntent);
            finish();
            return;
        }

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        setContentView(R.layout.activity_main);

        webView = findViewById(R.id.webView);
        swipeRefresh = findViewById(R.id.swipeRefresh);

        assetLoader = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
            .build();

        createNotificationChannels();
        fetchFcmTokenIfSignedIn();
        configureWebView();
        registerNetworkMonitor();

        swipeRefresh.setOnChildScrollUpCallback((parent, child) -> webView != null && webView.getScrollY() > 0);
        swipeRefresh.setOnRefreshListener(() -> {
            isOnlineNow = checkNetworkAvailable();
            applyNetworkCachePolicy();
            if (isOnlineNow) {
                usingOfflineFallback = false;
                webView.loadUrl(getString(R.string.app_url));
            } else {
                loadBundledOfflineApp();
            }
        });

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    finish();
                }
            }
        });

        // Instant bundled startup to eliminate white/black network stalls on cold start,
        // or load live verified domain when launched from App Link
        if (pendingDeepLinkUrl != null && pendingDeepLinkUrl.startsWith("https://") && isOnlineNow) {
            webView.loadUrl(pendingDeepLinkUrl);
        } else if (isOnlineNow) {
            webView.loadUrl(getString(R.string.app_url));
        } else {
            loadBundledOfflineApp();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        extractIncomingDeepLink(intent);
        flushPendingDeepLink();
    }

    @Override
    protected void onResume() {
        super.onResume();
        isOnlineNow = checkNetworkAvailable();
        applyNetworkCachePolicy();
        notifyWebPermissionsChanged();
    }

    @Override
    protected void onDestroy() {
        if (connectivityManager != null && networkCallback != null) {
            try {
                connectivityManager.unregisterNetworkCallback(networkCallback);
            } catch (Exception e) {
                Log.w(TAG, "Failed to unregister network callback", e);
            }
        }
        if (filePathCallback != null) {
            filePathCallback.onReceiveValue(null);
            filePathCallback = null;
        }
        if (pendingWebPermissionRequest != null) {
            pendingWebPermissionRequest.deny();
            pendingWebPermissionRequest = null;
        }
        if (webView != null) {
            try {
                webView.stopLoading();
                webView.removeJavascriptInterface("FinancialFreeAndroid");
                webView.setWebChromeClient(null);
                webView.setWebViewClient(new WebViewClient());
                if (webView.getParent() instanceof android.view.ViewGroup) {
                    ((android.view.ViewGroup) webView.getParent()).removeView(webView);
                }
                webView.removeAllViews();
                webView.destroy();
                webView = null;
            } catch (Exception e) {
                Log.w(TAG, "Error during WebView teardown", e);
            }
        }
        memoryCache.evictAll();
        super.onDestroy();
    }

    private void extractIncomingDeepLink(Intent intent) {
        if (intent == null) return;
        String deepUrl = intent.getDataString();
        if (deepUrl == null || deepUrl.isEmpty()) {
            deepUrl = intent.getStringExtra("destination_url");
        }
        if (deepUrl != null && !deepUrl.isEmpty()) {
            pendingDeepLinkUrl = deepUrl;
        }
    }

    private void flushPendingDeepLink() {
        if (pendingDeepLinkUrl == null || !webPageReady || webView == null) return;
        try {
            JSONObject detail = new JSONObject();
            detail.put("url", pendingDeepLinkUrl);
            pendingDeepLinkUrl = null;
            dispatchJsEvent("financialfree_deep_link", detail.toString());
        } catch (Exception e) {
            Log.w(TAG, "Failed to flush pending deep link", e);
        }
    }

    private void dispatchJsEvent(String eventName, String jsonDetail) {
        if (webView == null) return;
        webView.post(() -> webView.evaluateJavascript(
            "window.dispatchEvent(new CustomEvent(" + JSONObject.quote(eventName) + ", { detail: " + jsonDetail + " }));",
            null
        ));
    }

    private boolean checkNetworkAvailable() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return false;
            Network active = cm.getActiveNetwork();
            if (active == null) return false;
            NetworkCapabilities caps = cm.getNetworkCapabilities(active);
            return caps != null && (
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                    || caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
                    || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
            );
        } catch (Exception e) {
            Log.w(TAG, "Network capability check failed", e);
            return false;
        }
    }

    private void applyNetworkCachePolicy() {
        if (webView == null) return;
        WebSettings settings = webView.getSettings();
        settings.setCacheMode(isOnlineNow ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);
    }

    private void registerNetworkMonitor() {
        connectivityManager = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (connectivityManager == null) return;

        networkCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(@NonNull Network network) {
                isOnlineNow = true;
                runOnUiThread(() -> {
                    applyNetworkCachePolicy();
                    notifyNetworkState(true);
                });
            }

            @Override
            public void onLost(@NonNull Network network) {
                isOnlineNow = checkNetworkAvailable();
                runOnUiThread(() -> {
                    applyNetworkCachePolicy();
                    notifyNetworkState(isOnlineNow);
                });
            }
        };

        try {
            NetworkRequest req = new NetworkRequest.Builder()
                .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .build();
            connectivityManager.registerNetworkCallback(req, networkCallback);
        } catch (Exception e) {
            Log.w(TAG, "Failed to register network monitor callback", e);
        }
    }

    private void notifyNetworkState(boolean online) {
        dispatchJsEvent("financialfree_network_changed", "{\"online\":" + (online ? "true" : "false") + "}");
    }

    private void loadBundledOfflineApp() {
        if (webView == null || usingOfflineFallback) return;
        usingOfflineFallback = true;
        webView.loadUrl(OFFLINE_ENTRY_URL);
    }

    private void notifyWebPermissionsChanged() {
        dispatchJsEvent("financialfree_android_permissions_updated", "{}");
    }

    private void fetchFcmTokenIfSignedIn() {
        try {
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
                if (task.isSuccessful() && task.getResult() != null) {
                    String token = task.getResult();
                    FinancialFreeMessagingService.saveTokenLocally(MainActivity.this, token);
                    FinancialFreeMessagingService.persistTokenToFirestore(token);
                }
            });
        } catch (Exception e) {
            Log.w(TAG, "Failed to request FCM token on launch", e);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        String defaultUa = settings.getUserAgentString();
        if (defaultUa != null) {
            settings.setUserAgentString(defaultUa.replace("; wv)", ")").replace(" wv)", ")"));
        }
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);
        applyNetworkCachePolicy();

        webView.addJavascriptInterface(new FinancialFreeAndroidBridge(this), "FinancialFreeAndroid");

        webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            try {
                if (url != null && (url.startsWith("http://") || url.startsWith("https://"))) {
                    DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
                    String filename = URLUtil.guessFileName(url, contentDisposition, mimetype);
                    String cookies = CookieManager.getInstance().getCookie(url);
                    if (cookies != null) {
                        request.addRequestHeader("Cookie", cookies);
                    }
                    request.addRequestHeader("User-Agent", userAgent);
                    request.setMimeType(mimetype);
                    request.setTitle(filename);
                    request.setDescription("Downloading FinancialFree package...");
                    request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);

                    DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                    if (dm != null) {
                        dm.enqueue(request);
                        Toast.makeText(MainActivity.this, "Downloading " + filename, Toast.LENGTH_SHORT).show();
                        return;
                    }
                }
                if (url != null) {
                    Intent viewIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    startActivity(viewIntent);
                }
            } catch (Exception e) {
                Toast.makeText(MainActivity.this, "Unable to start download automatically", Toast.LENGTH_SHORT).show();
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request == null || request.getUrl() == null) return false;
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.US) : "";

                if ("financialfree".equals(scheme)) {
                    try {
                        JSONObject detail = new JSONObject();
                        detail.put("url", uri.toString());
                        dispatchJsEvent("financialfree_deep_link", detail.toString());
                    } catch (Exception e) {
                        Log.w(TAG, "Failed to dispatch custom deep link", e);
                    }
                    return true;
                }

                if ("upi".equals(scheme) || "tez".equals(scheme) || "phonepe".equals(scheme)
                    || "paytmmp".equals(scheme) || "mailto".equals(scheme)
                    || "tel".equals(scheme) || "smsto".equals(scheme)) {
                    if ("upi".equals(scheme)) {
                        launchUpiChooserInternal(uri.toString());
                    } else {
                        try {
                            startActivity(new Intent(Intent.ACTION_VIEW, uri));
                        } catch (Exception e) {
                            Log.w(TAG, "No app available to handle scheme: " + scheme, e);
                            Toast.makeText(MainActivity.this, "No compatible app installed for this action.", Toast.LENGTH_SHORT).show();
                        }
                    }
                    return true;
                }

                String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.US) : "";
                if ("appassets.androidplatform.net".equals(host)
                    || host.endsWith("financialsfree.vercel.app")
                    || host.endsWith(".run.app")
                    || host.contains("accounts.google.com")
                    || host.endsWith(".firebaseapp.com")) {
                    return false;
                }

                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    return true;
                } catch (Exception e) {
                    Log.w(TAG, "Unable to open external link: " + host, e);
                    return false;
                }
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (assetLoader != null && request != null && request.getUrl() != null) {
                    String host = request.getUrl().getHost();
                    if ("appassets.androidplatform.net".equals(host)) {
                        return assetLoader.shouldInterceptRequest(request.getUrl());
                    }
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                webPageReady = true;
                if (swipeRefresh != null) {
                    swipeRefresh.setRefreshing(false);
                }
                notifyWebPermissionsChanged();
                flushPendingDeepLink();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (swipeRefresh != null) {
                    swipeRefresh.setRefreshing(false);
                }
                if (request != null && request.isForMainFrame() && !usingOfflineFallback) {
                    loadBundledOfflineApp();
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> {
                    List<String> needed = new ArrayList<>();
                    for (String res : request.getResources()) {
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res) && !isGranted(Manifest.permission.CAMERA)) {
                            needed.add(Manifest.permission.CAMERA);
                        }
                    }
                    if (needed.isEmpty()) {
                        request.grant(request.getResources());
                    } else {
                        pendingWebPermissionRequest = request;
                        runtimePermissionsLauncher.launch(needed.toArray(new String[0]));
                    }
                });
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;

                Intent takePictureIntent = null;
                if (isGranted(Manifest.permission.CAMERA)) {
                    Intent camIntent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                    if (camIntent.resolveActivity(getPackageManager()) != null) {
                        try {
                            File photoFile = createImageFile();
                            cameraImageUri = FileProvider.getUriForFile(
                                MainActivity.this,
                                getPackageName() + ".fileprovider",
                                photoFile
                            );
                            camIntent.putExtra(MediaStore.EXTRA_OUTPUT, cameraImageUri);
                            takePictureIntent = camIntent;
                        } catch (IOException ex) {
                            Log.w(TAG, "Unable to prepare camera capture file", ex);
                            cameraImageUri = null;
                        }
                    }
                }

                boolean wantsImagesOnly = false;
                if (params != null && params.getAcceptTypes() != null) {
                    for (String type : params.getAcceptTypes()) {
                        if (type != null && type.toLowerCase(Locale.US).startsWith("image/")) {
                            wantsImagesOnly = true;
                            break;
                        }
                    }
                }

                Intent pickerIntent;
                if (wantsImagesOnly && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    // Use privacy-preserving Android Photo Picker without broad READ_MEDIA_IMAGES permission
                    pickerIntent = new Intent(MediaStore.ACTION_PICK_IMAGES);
                    pickerIntent.setType("image/*");
                } else {
                    pickerIntent = new Intent(Intent.ACTION_GET_CONTENT);
                    pickerIntent.addCategory(Intent.CATEGORY_OPENABLE);
                    pickerIntent.setType(wantsImagesOnly ? "image/*" : "*/*");
                }

                Intent[] intentArray = takePictureIntent != null
                    ? new Intent[]{takePictureIntent}
                    : new Intent[0];

                Intent chooserIntent = new Intent(Intent.ACTION_CHOOSER);
                chooserIntent.putExtra(Intent.EXTRA_INTENT, pickerIntent);
                chooserIntent.putExtra(Intent.EXTRA_TITLE, "Select Receipt or Capture Photo");
                chooserIntent.putExtra(Intent.EXTRA_INITIAL_INTENTS, intentArray);
                try {
                    fileChooserLauncher.launch(chooserIntent);
                } catch (Exception e) {
                    Log.e(TAG, "Failed to launch file/photo chooser", e);
                    filePathCallback.onReceiveValue(null);
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this, "Unable to open picker on this device.", Toast.LENGTH_SHORT).show();
                    return false;
                }
                return true;
            }
        });
    }

    private boolean canHandleUpiIntent(String upiUrl) {
        if (upiUrl == null || !upiUrl.toLowerCase(Locale.US).startsWith("upi://pay")) {
            return false;
        }
        try {
            Intent probe = new Intent(Intent.ACTION_VIEW, Uri.parse(upiUrl));
            PackageManager pm = getPackageManager();
            List<ResolveInfo> handlers = pm.queryIntentActivities(probe, PackageManager.MATCH_DEFAULT_ONLY);
            return handlers != null && !handlers.isEmpty();
        } catch (Exception e) {
            return false;
        }
    }

    private boolean launchUpiChooserInternal(String upiUrl) {
        return launchUpiChooserInternal(upiUrl, "");
    }

    private boolean launchUpiChooserInternal(String upiUrl, String preferredPackage) {
        try {
            if (upiUrl == null || !upiUrl.toLowerCase(Locale.US).startsWith("upi://pay")) {
                dispatchJsEvent("financialfree_upi_error", "{\"reason\":\"invalid_uri\"}");
                return false;
            }
            Uri uri = Uri.parse(upiUrl);
            PackageManager pm = getPackageManager();
            Intent baseIntent = new Intent(Intent.ACTION_VIEW, uri);
            List<ResolveInfo> allHandlers = pm.queryIntentActivities(baseIntent, PackageManager.MATCH_DEFAULT_ONLY);
            if (allHandlers == null || allHandlers.isEmpty()) {
                dispatchJsEvent("financialfree_upi_error", "{\"reason\":\"no_upi_app\"}");
                return false;
            }

            if (preferredPackage != null && !preferredPackage.trim().isEmpty()) {
                Intent targetedIntent = new Intent(Intent.ACTION_VIEW, uri);
                targetedIntent.setPackage(preferredPackage.trim());
                List<ResolveInfo> targetedHandlers = pm.queryIntentActivities(targetedIntent, PackageManager.MATCH_DEFAULT_ONLY);
                if (targetedHandlers != null && !targetedHandlers.isEmpty()) {
                    upiPaymentLauncher.launch(targetedIntent);
                    return true;
                }
            }

            Intent chooser = Intent.createChooser(baseIntent, "Complete Payment via UPI App");
            upiPaymentLauncher.launch(chooser);
            return true;
        } catch (Exception e) {
            dispatchJsEvent("financialfree_upi_error", "{\"reason\":\"launch_failed\"}");
            return false;
        }
    }

    private File createImageFile() throws IOException {
        String timeStamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date());
        File storageDir = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
        if (storageDir == null) {
            storageDir = getCacheDir();
        }
        return File.createTempFile("FF_RECEIPT_" + timeStamp + "_", ".jpg", storageDir);
    }

    private long getDirectorySize(File dir) {
        if (dir == null || !dir.exists()) return 0L;
        if (dir.isFile()) return dir.length();
        File[] files = dir.listFiles();
        if (files == null) return 0L;
        long total = 0L;
        for (File file : files) {
            total += getDirectorySize(file);
        }
        return total;
    }

    private void deleteDirectoryChildren(File dir) {
        if (dir == null || !dir.exists() || !dir.isDirectory()) return;
        File[] files = dir.listFiles();
        if (files == null) return;
        for (File file : files) {
            if (file.isDirectory()) {
                deleteDirectoryChildren(file);
            }
            //noinspection ResultOfMethodCallIgnored
            file.delete();
        }
    }

    private boolean isGranted(String permission) {
        return ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean isNotificationGrantedInternal() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return isGranted(Manifest.permission.POST_NOTIFICATIONS)
                && NotificationManagerCompat.from(this).areNotificationsEnabled();
        }
        return NotificationManagerCompat.from(this).areNotificationsEnabled();
    }

    private boolean isStorageGrantedInternal() {
        return true; // Receipt photo picker uses ACTION_GET_CONTENT without broad storage permissions
    }

    private void requestEssentialRuntimePermissions() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !isGranted(Manifest.permission.POST_NOTIFICATIONS)) {
            requestPermissionWithRationale(
                Manifest.permission.POST_NOTIFICATIONS,
                "Enable Notifications",
                "Allow notifications to receive payment reminders, bill alerts, and important account security updates."
            );
        }
    }

    private void requestCameraPermissionInternal() {
        if (!isGranted(Manifest.permission.CAMERA)) {
            requestPermissionWithRationale(
                Manifest.permission.CAMERA,
                "Enable Camera Access",
                "Camera access is used only when scanning QR codes or capturing receipt photos. You can still pick images from your gallery without it."
            );
        }
    }

    private void requestPermissionWithRationale(String permission, String title, String message) {
        SharedPreferences prefs = getSharedPreferences(PERM_PREFS, Context.MODE_PRIVATE);
        boolean askedBefore = prefs.getBoolean("asked_" + permission, false);
        if (ActivityCompat.shouldShowRequestPermissionRationale(this, permission)) {
            new AlertDialog.Builder(this)
                .setTitle(title)
                .setMessage(message)
                .setPositiveButton("Continue", (dialog, which) -> {
                    prefs.edit().putBoolean("asked_" + permission, true).apply();
                    runtimePermissionsLauncher.launch(new String[]{permission});
                })
                .setNegativeButton("Not Now", null)
                .show();
        } else if (askedBefore) {
            showOpenSettingsDialog(title, message + "\n\nThis permission was previously denied. Enable it in App Settings if needed.");
        } else {
            prefs.edit().putBoolean("asked_" + permission, true).apply();
            runtimePermissionsLauncher.launch(new String[]{permission});
        }
    }

    private void handlePermissionDenied(String permission, String explanation) {
        if (!ActivityCompat.shouldShowRequestPermissionRationale(this, permission)) {
            showOpenSettingsDialog("Permission Disabled", explanation + "\n\nOpen App Settings to enable it anytime.");
        } else {
            Toast.makeText(this, explanation, Toast.LENGTH_LONG).show();
        }
    }

    private void showOpenSettingsDialog(String title, String message) {
        if (isFinishing() || isDestroyed()) return;
        new AlertDialog.Builder(this)
            .setTitle(title)
            .setMessage(message)
            .setPositiveButton("Open Settings", (dialog, which) -> {
                Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.fromParts("package", getPackageName(), null));
                startActivity(intent);
            })
            .setNegativeButton("Cancel", null)
            .show();
    }

    private void createNotificationChannels() {
        if (getApplication() instanceof FinancialFreeApp) {
            ((FinancialFreeApp) getApplication()).createNotificationChannels();
        }
    }

    public static class FinancialFreeAndroidBridge {
        private final MainActivity activity;

        FinancialFreeAndroidBridge(MainActivity activity) {
            this.activity = activity;
        }

        @JavascriptInterface
        public boolean openUpiIntent(String upiUrl) {
            return openUpiIntent(upiUrl, "");
        }

        @JavascriptInterface
        public boolean openUpiIntent(String upiUrl, String preferredPackage) {
            if (upiUrl == null || !upiUrl.toLowerCase(Locale.US).startsWith("upi://pay")) {
                activity.dispatchJsEvent("financialfree_upi_error", "{\"reason\":\"invalid_uri\"}");
                return false;
            }
            if (!activity.canHandleUpiIntent(upiUrl)) {
                activity.dispatchJsEvent("financialfree_upi_error", "{\"reason\":\"no_upi_app\"}");
                return false;
            }
            final String pkg = preferredPackage != null ? preferredPackage.trim() : "";
            activity.runOnUiThread(() -> activity.launchUpiChooserInternal(upiUrl, pkg));
            return true;
        }

        @JavascriptInterface
        public boolean shareContent(String title, String text, String url) {
            activity.runOnUiThread(() -> {
                try {
                    Intent sendIntent = new Intent(Intent.ACTION_SEND);
                    sendIntent.setType("text/plain");
                    StringBuilder payload = new StringBuilder();
                    if (text != null && !text.isEmpty()) {
                        payload.append(text);
                    }
                    if (url != null && !url.isEmpty()) {
                        if (payload.length() > 0) payload.append("\n");
                        payload.append(url);
                    }
                    sendIntent.putExtra(Intent.EXTRA_SUBJECT, title != null ? title : "FinancialFree");
                    sendIntent.putExtra(Intent.EXTRA_TEXT, payload.toString());
                    Intent chooser = Intent.createChooser(sendIntent, title != null ? title : "Share via FinancialFree");
                    activity.startActivity(chooser);
                } catch (Exception e) {
                    Log.w(TAG, "Unable to open Android share sheet", e);
                    Toast.makeText(activity, "Could not share right now.", Toast.LENGTH_SHORT).show();
                }
            });
            return true;
        }

        @JavascriptInterface
        public String getNativeBuildInfo() {
            try {
                JSONObject json = new JSONObject();
                json.put("versionName", APP_VERSION);
                json.put("versionCode", VERSION_CODE);
                json.put("packageName", activity.getPackageName());
                json.put("sdkInt", Build.VERSION.SDK_INT);
                return json.toString();
            } catch (Exception e) {
                return "{\"versionName\":\"6.6.0\",\"versionCode\":60600}";
            }
        }

        @JavascriptInterface
        public String getFcmToken() {
            return FinancialFreeMessagingService.getCachedToken(activity);
        }

        @JavascriptInterface
        public void signOutNative() {
            activity.runOnUiThread(() -> {
                try {
                    FirebaseAuth.getInstance().signOut();
                } catch (Exception e) {
                    Log.w(TAG, "Firebase signOut encountered an error", e);
                }
                Intent intent = new Intent(activity, LoginActivity.class);
                intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                activity.startActivity(intent);
                activity.finish();
            });
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            activity.runOnUiThread(activity::requestEssentialRuntimePermissions);
        }

        @JavascriptInterface
        public void requestCameraPermission() {
            activity.runOnUiThread(activity::requestCameraPermissionInternal);
        }

        @JavascriptInterface
        public void triggerPlayReview() {
            activity.runOnUiThread(() -> {
                try {
                    ReviewManager manager = ReviewManagerFactory.create(activity);
                    manager.requestReviewFlow().addOnCompleteListener(task -> {
                        if (task.isSuccessful()) {
                            ReviewInfo reviewInfo = task.getResult();
                            manager.launchReviewFlow(activity, reviewInfo);
                        }
                    });
                } catch (Exception e) {
                    Log.w(TAG, "Play in-app review flow unavailable", e);
                }
            });
        }

        @JavascriptInterface
        public void setSystemBarsAppearance(boolean isDark) {
            activity.runOnUiThread(() -> {
                try {
                    Window window = activity.getWindow();
                    WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
                    if (controller != null) {
                        controller.setAppearanceLightStatusBars(!isDark);
                        controller.setAppearanceLightNavigationBars(!isDark);
                    }
                } catch (Exception e) {
                    Log.w(TAG, "Unable to update system bar appearance", e);
                }
            });
        }

        @JavascriptInterface
        public String getDevicePerformanceProfile() {
            try {
                ActivityManager am = (ActivityManager) activity.getSystemService(Context.ACTIVITY_SERVICE);
                boolean lowRam = am != null && am.isLowRamDevice();
                int memClass = am != null ? am.getMemoryClass() : 256;
                JSONObject json = new JSONObject();
                json.put("lowRam", lowRam);
                json.put("memoryClassMB", memClass);
                json.put("sdkInt", Build.VERSION.SDK_INT);
                json.put("recommendReducedBlur", lowRam || memClass <= 128);
                return json.toString();
            } catch (Exception e) {
                return "{\"lowRam\":false,\"memoryClassMB\":256,\"recommendReducedBlur\":false}";
            }
        }

        @JavascriptInterface
        public boolean showCategorizedNotification(String title, String body, String category, String destinationUrl) {
            if (!activity.isNotificationGrantedInternal()) {
                return false;
            }
            activity.createNotificationChannels();
            String channelId = activity.getString(R.string.notification_channel_id);
            if ("payment".equalsIgnoreCase(category) || "reminder".equalsIgnoreCase(category) || "payment_request".equalsIgnoreCase(category)) {
                channelId = activity.getString(R.string.notification_channel_payments_id);
            } else if ("security".equalsIgnoreCase(category)) {
                channelId = activity.getString(R.string.notification_channel_security_id);
            }

            Intent intent = new Intent(activity, MainActivity.class);
            intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            if (destinationUrl != null && !destinationUrl.isEmpty()) {
                intent.putExtra("destination_url", destinationUrl);
            }
            PendingIntent pendingIntent = PendingIntent.getActivity(
                activity,
                (int) (System.currentTimeMillis() & 0x7fff),
                intent,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
            );

            NotificationCompat.Builder builder = new NotificationCompat.Builder(activity, channelId)
                .setSmallIcon(R.drawable.app_logo_mark)
                .setContentTitle(title != null ? title : "FinancialFree")
                .setContentText(body != null ? body : "")
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body != null ? body : ""))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(pendingIntent);

            NotificationManagerCompat.from(activity).notify((int) (System.currentTimeMillis() & 0x7fffffff), builder.build());
            return true;
        }

        @JavascriptInterface
        public boolean showNotification(String title, String body) {
            return showCategorizedNotification(title, body, "general", null);
        }

        @JavascriptInterface
        public boolean isNotificationPermissionGranted() {
            return activity.isNotificationGrantedInternal();
        }

        @JavascriptInterface
        public boolean isCameraPermissionGranted() {
            return activity.isGranted(Manifest.permission.CAMERA);
        }

        @JavascriptInterface
        public boolean isMicrophonePermissionGranted() {
            return false;
        }

        @JavascriptInterface
        public boolean isStoragePermissionGranted() {
            return activity.isStorageGrantedInternal();
        }

        @JavascriptInterface
        public void requestAllPermissions() {
            activity.runOnUiThread(activity::requestEssentialRuntimePermissions);
        }

        @JavascriptInterface
        public void openAppSettings() {
            activity.runOnUiThread(() -> {
                Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                Uri uri = Uri.fromParts("package", activity.getPackageName(), null);
                intent.setData(uri);
                activity.startActivity(intent);
            });
        }

        @JavascriptInterface
        public String getNetworkStatusJson() {
            try {
                boolean online = activity.checkNetworkAvailable();
                JSONObject json = new JSONObject();
                json.put("online", online);
                json.put("offlineFallback", activity.usingOfflineFallback);
                return json.toString();
            } catch (Exception e) {
                return "{\"online\":true,\"offlineFallback\":false}";
            }
        }

        @JavascriptInterface
        public String getMemoryStatsJson() {
            try {
                Runtime rt = Runtime.getRuntime();
                long usedBytes = rt.totalMemory() - rt.freeMemory();
                long maxBytes = rt.maxMemory();
                JSONObject json = new JSONObject();
                json.put("usedMB", Math.max(1L, usedBytes / (1024L * 1024L)));
                json.put("maxMB", Math.max(1L, maxBytes / (1024L * 1024L)));
                json.put("lruEntries", activity.memoryCache.size());
                return json.toString();
            } catch (Exception e) {
                return "{\"usedMB\":0,\"maxMB\":0,\"lruEntries\":0}";
            }
        }

        @JavascriptInterface
        public long getCacheSizeBytes() {
            return activity.getDirectorySize(activity.getCacheDir());
        }

        @JavascriptInterface
        public boolean clearAppCache() {
            try {
                activity.memoryCache.evictAll();
                activity.deleteDirectoryChildren(activity.getCacheDir());
                activity.runOnUiThread(() -> {
                    if (activity.webView != null) {
                        activity.webView.clearCache(false);
                    }
                    System.gc();
                });
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean putMemoryCache(String key, String value) {
            if (key == null || value == null) return false;
            activity.memoryCache.put(key, value);
            return true;
        }

        @JavascriptInterface
        public String getMemoryCache(String key) {
            if (key == null) return null;
            return activity.memoryCache.get(key);
        }

        @JavascriptInterface
        public boolean copyToClipboard(String text) {
            ClipboardManager clipboard = (ClipboardManager) activity.getSystemService(Context.CLIPBOARD_SERVICE);
            if (clipboard == null || text == null) return false;
            clipboard.setPrimaryClip(ClipData.newPlainText("FinancialFree", text));
            return true;
        }

        @JavascriptInterface
        public String getAppVersion() {
            return APP_VERSION;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }
}
