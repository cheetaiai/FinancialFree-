# Keep FinancialFree JavascriptInterface bridge
-keepattributes JavascriptInterface
-keepclassmembers class com.financialfree.app.MainActivity$FinancialFreeAndroidBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
