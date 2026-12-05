package com.runnergizer.app.bridge

import android.content.Intent
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.Toast
import com.runnergizer.app.BuildConfig
import com.runnergizer.app.MainActivity
import com.runnergizer.app.ota.OtaUpdateManager
import org.json.JSONObject

/**
 * WebView JavaScript <-> Android Native (Health Connect + 완전 자동 OTA + 백업) 통신 브릿지.
 * 웹앱에서 window.RunnergizerNative 로 접근합니다.
 */
class HealthBridge(
    private val activity: MainActivity,
    private val webView: WebView,
    private val helper: HealthConnectHelper,
    private val otaManager: OtaUpdateManager
) {

    @JavascriptInterface
    fun isNativeAndroid(): Boolean = true

    @JavascriptInterface
    fun getPlatform(): String = "android"

    @JavascriptInterface
    fun getAppVersion(): String = BuildConfig.BUNDLED_VERSION_NAME

    @JavascriptInterface
    fun getHealthConnectStatusJson(): String {
        activity.refreshHealthConnectStatusAsync()
        return helper.getStatusJsonSync()
    }

    @JavascriptInterface
    fun getSecurityChecklistJson(): String = activity.getSecurityChecklistJson()

    // ------------------------------------------------------------------
    // 완전 자동 OTA 업데이트 제어 브릿지
    // ------------------------------------------------------------------
    @JavascriptInterface
    fun getOtaStatusJson(): String = activity.getOtaStatusJson()

    @JavascriptInterface
    fun checkOtaUpdateNow() {
        activity.checkOtaUpdateAsync(force = true)
    }

    @JavascriptInterface
    fun applyOtaNow() {
        activity.applyOtaAndReload()
    }

    @JavascriptInterface
    fun rollbackToBundled() {
        activity.rollbackToBundledAndReload()
    }

    @JavascriptInterface
    fun getOtaUrl(): String = otaManager.getManifestOverride()

    @JavascriptInterface
    fun setOtaUrl(url: String): Boolean {
        val ok = otaManager.setManifestOverride(url)
        if (ok) {
            activity.checkOtaUpdateAsync(force = true)
        }
        return ok
    }

    @JavascriptInterface
    fun reloadApp() {
        activity.applyOtaAndReload()
    }

    // ------------------------------------------------------------------
    // Health Connect & 삼성헬스 직접 연동
    // ------------------------------------------------------------------
    @JavascriptInterface
    fun openHealthConnectSettings(): Boolean {
        activity.runOnUiThread {
            helper.openHealthConnectSettings()
        }
        return true
    }

    @JavascriptInterface
    fun openSamsungHealthSyncSettings(): Boolean {
        activity.runOnUiThread {
            helper.openSamsungHealthSyncSettings()
        }
        return true
    }

    @JavascriptInterface
    fun requestHealthPermissions() {
        activity.runOnUiThread {
            activity.requestHealthConnectPermissions(autoSyncPlatform = null)
        }
    }

    @JavascriptInterface
    fun openPartnerApp(appId: String): Boolean {
        activity.runOnUiThread {
            val launched = helper.openPartnerApp(appId)
            if (!launched) {
                Toast.makeText(activity, "앱이 설치되어 있지 않아 스토어로 이동합니다.", Toast.LENGTH_SHORT).show()
            }
        }
        return true
    }

    @JavascriptInterface
    fun syncTodayRuns(platform: String): String {
        val target = platform.ifBlank { "samsung" }
        activity.runOnUiThread {
            activity.syncFromHealthConnect(target)
        }
        return JSONObject().apply {
            put("ok", true)
            put("async", true)
            put("platform", target)
        }.toString()
    }

    @JavascriptInterface
    fun requestExerciseRoute(workoutId: String) {
        activity.runOnUiThread {
            activity.requestExerciseRoute(workoutId)
        }
    }

    @JavascriptInterface
    fun openWorkoutFilePicker() {
        activity.runOnUiThread {
            activity.launchWorkoutFilePicker()
        }
    }

    @JavascriptInterface
    fun saveStateBackupFile(fileName: String, jsonContent: String) {
        activity.runOnUiThread {
            activity.saveStateBackupFile(fileName, jsonContent)
        }
    }

    @JavascriptInterface
    fun openStateRestorePicker() {
        activity.runOnUiThread {
            activity.launchStateRestorePicker()
        }
    }

    @JavascriptInterface
    fun saveMediaDataUrl(fileName: String, dataUrlOrBase64: String) {
        activity.runOnUiThread {
            activity.saveMediaBase64(fileName, dataUrlOrBase64)
        }
    }

    @JavascriptInterface
    fun shareWorkoutText(title: String, text: String) {
        activity.runOnUiThread {
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_SUBJECT, title)
                putExtra(Intent.EXTRA_TEXT, text)
            }
            activity.startActivity(Intent.createChooser(intent, "러너자이져 기록 공유"))
        }
    }

    @JavascriptInterface
    fun showToast(message: String) {
        activity.runOnUiThread {
            Toast.makeText(activity, message, Toast.LENGTH_SHORT).show()
        }
    }
}
