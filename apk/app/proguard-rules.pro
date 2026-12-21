# Keep FinancialFree JavascriptInterface bridge
-keepattributes JavascriptInterface
-keepclassmembers class com.financialfree.app.MainActivity$FinancialFreeAndroidBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Preserve line numbers and source file names for Crash / Logcat diagnostics
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Firebase & Google Play Services keep rules for release builds (R8/ProGuard)
-keepattributes Signature,*Annotation*,EnclosingMethod,InnerClasses
-keep class com.google.firebase.** { *; }
-dontwarn com.google.firebase.**
-keep class com.google.android.gms.** { *; }
-dontwarn com.google.android.gms.**
-keep class com.google.android.play.core.** { *; }
-dontwarn com.google.android.play.core.**

# Preserve FinancialFree application & service classes referenced from AndroidManifest
-keep class com.financialfree.app.FinancialFreeApp { *; }
-keep class com.financialfree.app.FinancialFreeMessagingService { *; }
-keep class com.financialfree.app.LoginActivity { *; }
-keep class com.financialfree.app.MainActivity { *; }

# Keep Firestore / gRPC / OkHttp optional annotations quiet during release shrinking
-dontwarn javax.annotation.**
-dontwarn io.grpc.**
-dontwarn org.codehaus.mojo.animal_sniffer.**
