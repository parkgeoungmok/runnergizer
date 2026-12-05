# Keep Runnergizer WebView JavascriptInterface methods
-keepclassmembers class com.runnergizer.app.bridge.HealthBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface
-keepattributes *Annotation*
