package com.runnergizer.app

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.util.Base64
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.contracts.ExerciseRouteRequestContract
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.lifecycle.lifecycleScope
import androidx.webkit.WebViewAssetLoader
import com.runnergizer.app.bridge.HealthBridge
import com.runnergizer.app.bridge.HealthConnectHelper
import com.runnergizer.app.ota.OtaUpdateManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.nio.charset.StandardCharsets

class MainActivity : AppCompatActivity() {

    companion object {
        private const val BUNDLED_APP_URL =
            "https://appassets.androidplatform.net/assets/www/index.html"
        private const val OTA_APP_URL =
            "https://appassets.androidplatform.net/ota/index.html"
    }

    private lateinit var webView: WebView
    private lateinit var healthHelper: HealthConnectHelper
    private lateinit var otaManager: OtaUpdateManager
    private lateinit var otaDir: File
    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null
    private var pendingSyncPlatform: String? = null
    private var pendingBackupJson: String? = null
    private var pendingMediaBytes: ByteArray? = null
    private var runningOtaVersionCode: Int = 0

    // Google Health Connect 공식 권한 요청 런처 (삼성헬스·가민·NRC·스트라바 직접 연결)
    private val healthConnectPermissionLauncher = registerForActivityResult(
        PermissionController.createRequestPermissionResultContract()
    ) { grantedPermissions: Set<String> ->
        refreshHealthConnectStatusAsync()
        val hasExerciseRead = grantedPermissions.contains(
            HealthPermission.getReadPermission(ExerciseSessionRecord::class)
        )
        val platformToSync = pendingSyncPlatform
        pendingSyncPlatform = null

        if (hasExerciseRead) {
            Toast.makeText(this, "헬스 커넥트 직접 연결이 완료되었습니다 ⚡", Toast.LENGTH_SHORT).show()
            if (platformToSync != null) {
                fetchHealthConnectRunsAsync(platformToSync)
            }
        } else if (platformToSync != null) {
            val errPayload = JSONObject().apply {
                put("ok", false)
                put("native", true)
                put("needsPermission", true)
                put("error", "헬스 커넥트 운동 기록 읽기 권한을 허용해 주셔야 삼성헬스 기록을 바로 불러올 수 있어요.")
            }.toString()
            dispatchJsCallback("window.onRunnergizerNativeSync", errPayload)
        }
    }

    // 헬스 커넥트 운동 경로(GPS) 동의 요청 런처: 운동 1건마다 사용자 동의 후 경로를 받는다
    private var pendingRouteWorkoutId: String? = null
    private val exerciseRouteLauncher = registerForActivityResult(
        ExerciseRouteRequestContract()
    ) { route ->
        val wid = pendingRouteWorkoutId ?: ""
        pendingRouteWorkoutId = null
        val payload = JSONObject().apply {
            put("workoutId", wid)
            if (route != null && route.route.size >= 2) {
                put("ok", true)
                put("gpsTrack", healthHelper.routeToTrackJson(route))
            } else {
                put("ok", false)
                put("error", "경로를 받지 못했어요. 동의를 거부했거나 이 운동에는 GPS 경로가 없어요.")
            }
        }.toString()
        dispatchJsCallback("window.onRunnergizerNativeRoute", payload)
    }

    fun requestExerciseRoute(workoutId: String) {
        val sessionId = workoutId.removePrefix("hc_")
        if (sessionId.isBlank()) return
        pendingRouteWorkoutId = workoutId
        try {
            exerciseRouteLauncher.launch(sessionId)
        } catch (e: Exception) {
            pendingRouteWorkoutId = null
            val payload = JSONObject().apply {
                put("workoutId", workoutId)
                put("ok", false)
                put("error", "이 기기의 헬스 커넥트에서는 경로 요청을 지원하지 않아요: ${e.message}")
            }.toString()
            dispatchJsCallback("window.onRunnergizerNativeRoute", payload)
        }
    }

    // HTML <input type="file"> (GPX/TCX/CSV 업로드 & SNS 배경 사진 선택)
    private val webFileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri: Uri? ->
        val callback = fileChooserCallback
        fileChooserCallback = null
        callback?.onReceiveValue(if (uri != null) arrayOf(uri) else null)
    }

    // 네이티브 브릿지 직접 GPX/TCX/CSV 읽기
    private val workoutFilePickerLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri: Uri? ->
        if (uri == null) return@registerForActivityResult
        try {
            val fileName = resolveFileName(uri)
            val content = contentResolver.openInputStream(uri)?.use { stream ->
                stream.readBytes().toString(StandardCharsets.UTF_8)
            } ?: ""
            val qName = JSONObject.quote(fileName)
            val qBody = JSONObject.quote(content)
            runOnUiThread {
                webView.evaluateJavascript(
                    "window.onRunnergizerNativeFileLoaded && window.onRunnergizerNativeFileLoaded($qName, $qBody);",
                    null
                )
            }
        } catch (e: Exception) {
            Toast.makeText(this, "러닝 파일을 읽지 못했어요: ${e.message}", Toast.LENGTH_LONG).show()
        }
    }

    // 앱 데이터 JSON 백업 파일 저장
    private val exportStateBackupLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("application/json")
    ) { uri: Uri? ->
        val json = pendingBackupJson
        pendingBackupJson = null
        if (uri == null || json == null) return@registerForActivityResult
        try {
            contentResolver.openOutputStream(uri)?.use { out ->
                out.write(json.toByteArray(StandardCharsets.UTF_8))
            }
            Toast.makeText(this, "러너자이져 백업 파일(JSON)이 저장되었어요 ⚡", Toast.LENGTH_SHORT).show()
        } catch (e: Exception) {
            Toast.makeText(this, "백업 저장 실패: ${e.message}", Toast.LENGTH_LONG).show()
        }
    }

    // SNS 카드(PNG) / 위성 코스 릴스 동영상(WebM/MP4) 안전 저장
    private val exportMediaLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("*/*")
    ) { uri: Uri? ->
        val bytes = pendingMediaBytes
        pendingMediaBytes = null
        if (uri == null || bytes == null) return@registerForActivityResult
        try {
            contentResolver.openOutputStream(uri)?.use { out ->
                out.write(bytes)
            }
            Toast.makeText(this, "SNS 이미지/동영상이 저장되었어요 ⚡", Toast.LENGTH_SHORT).show()
        } catch (e: Exception) {
            Toast.makeText(this, "미디어 저장 실패: ${e.message}", Toast.LENGTH_LONG).show()
        }
    }

    // 앱 데이터 JSON 백업 파일 복원
    private val importStateBackupLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri: Uri? ->
        if (uri == null) return@registerForActivityResult
        try {
            val content = contentResolver.openInputStream(uri)?.use { stream ->
                stream.readBytes().toString(StandardCharsets.UTF_8)
            } ?: ""
            dispatchJsCallback("window.onRunnergizerStateRestored", content)
        } catch (e: Exception) {
            Toast.makeText(this, "백업 파일을 읽지 못했어요: ${e.message}", Toast.LENGTH_LONG).show()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Suppress("DEPRECATION")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        window.statusBarColor = Color.parseColor("#0B0E17")
        window.navigationBarColor = Color.parseColor("#0B0E17")
        WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightStatusBars = false

        healthHelper = HealthConnectHelper(this)
        otaManager = OtaUpdateManager(this)
        otaManager.prepareOnLaunch()

        otaDir = File(filesDir, "www_ota").apply { mkdirs() }
        webView = findViewById(R.id.webview_main)
        webView.setBackgroundColor(Color.parseColor("#0B0E17"))

        // 1순위: 로컬 자동 업데이트된 www_ota (/ota/), 2순위 폴백: APK 내장 assets/www (/assets/)
        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/ota/", WebViewAssetLoader.InternalStoragePathHandler(this, otaDir))
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        // 최신 안드로이드(14/15/16) WebView 보안 강화 설정 (HTTPS 전용, file:// 우회 차단)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            allowFileAccessFromFileURLs = false
            allowUniversalAccessFromFileURLs = false
            allowContentAccess = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            cacheMode = WebSettings.LOAD_DEFAULT
            useWideViewPort = true
            loadWithOverviewMode = true
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                fileChooserCallback?.onReceiveValue(null)
                fileChooserCallback = filePathCallback
                return try {
                    val mimeTypes = fileChooserParams?.acceptTypes
                        ?.filter { it.isNotBlank() }
                        ?.toTypedArray()
                    val launchTypes = if (!mimeTypes.isNullOrEmpty() && mimeTypes.any { it.contains("/") }) {
                        mimeTypes
                    } else {
                        arrayOf("*/*")
                    }
                    webFileChooserLauncher.launch(launchTypes)
                    true
                } catch (_: Exception) {
                    fileChooserCallback = null
                    false
                }
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                val origin = request?.origin?.toString() ?: ""
                if (origin.startsWith("https://appassets.androidplatform.net")) {
                    runOnUiThread {
                        request?.grant(request.resources)
                    }
                } else {
                    request?.deny()
                }
            }
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val url = request?.url?.toString() ?: return false
                if (url.startsWith("https://appassets.androidplatform.net/")) {
                    return false
                }
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                    true
                } catch (_: Exception) {
                    false
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                if (request?.isForMainFrame == true && runningOtaVersionCode > 0) {
                    rollbackToBundledAndReload()
                }
            }

            override fun onReceivedHttpError(
                view: WebView?,
                request: WebResourceRequest?,
                errorResponse: WebResourceResponse?
            ) {
                if (request?.isForMainFrame == true &&
                    (errorResponse?.statusCode ?: 200) >= 400 &&
                    runningOtaVersionCode > 0
                ) {
                    rollbackToBundledAndReload()
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                otaManager.markBootOk()
                refreshHealthConnectStatusAsync()
                dispatchOtaStatusToWeb()
            }
        }

        webView.addJavascriptInterface(
            HealthBridge(this, webView, healthHelper, otaManager),
            "RunnergizerNative"
        )

        loadActiveLocalBundle()
        checkOtaUpdateAsync(force = false)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }

    override fun onResume() {
        super.onResume()
        refreshHealthConnectStatusAsync()
        checkOtaUpdateAsync(force = false)
    }

    /**
     * 100% 로컬 로드(오프라인에서도 0.1초 즉시 실행):
     * 자동 업데이트된 www_ota 가 있으면 /ota/index.html, 아니면 내장 /assets/www/index.html 로드
     */
    fun loadActiveLocalBundle() {
        runOnUiThread {
            if (otaManager.isOtaActive()) {
                runningOtaVersionCode = otaManager.appliedVersionCode()
                otaManager.markBootPendingIfActive()
                webView.loadUrl(OTA_APP_URL)
            } else {
                runningOtaVersionCode = 0
                webView.loadUrl(BUNDLED_APP_URL)
            }
        }
    }

    fun applyOtaAndReload() {
        runOnUiThread {
            webView.clearCache(true)
            loadActiveLocalBundle()
        }
    }

    fun rollbackToBundledAndReload() {
        otaManager.rollbackToBundled()
        runningOtaVersionCode = 0
        runOnUiThread {
            webView.clearCache(true)
            webView.loadUrl(BUNDLED_APP_URL)
            Toast.makeText(this, "초기 내장 버전으로 안전하게 복구했어요.", Toast.LENGTH_SHORT).show()
        }
    }

    fun checkOtaUpdateAsync(force: Boolean) {
        lifecycleScope.launch {
            val res = otaManager.checkAndUpdate(force = force)
            dispatchOtaStatusToWeb()
            if (res.status == "updated") {
                val qVer = JSONObject.quote(res.versionName)
                val qNotes = JSONObject.quote(res.notes.ifBlank { res.message })
                runOnUiThread {
                    if (::webView.isInitialized) {
                        webView.evaluateJavascript(
                            "window.onRunnergizerOtaReady && window.onRunnergizerOtaReady($qVer, $qNotes);",
                            null
                        )
                    }
                }
            } else if (force) {
                runOnUiThread {
                    Toast.makeText(this@MainActivity, res.message, Toast.LENGTH_SHORT).show()
                }
            }
        }
    }

    fun getOtaStatusJson(): String = otaManager.statusJson(runningOtaVersionCode)

    private fun dispatchOtaStatusToWeb() {
        dispatchJsCallback("window.onRunnergizerOtaStatus", getOtaStatusJson())
    }

    fun getSecurityChecklistJson(): String {
        return JSONObject().apply {
            put("androidSdk", Build.VERSION.SDK_INT)
            put("httpsOnly", true)
            put("mixedContentBlocked", true)
            put("fileUrlAccessBlocked", true)
            put("dangerousPermissionsZero", true)
            put("healthConnectAvailable", healthHelper.isHealthConnectAvailable())
            put("otaEnabled", otaManager.getManifestUrl().isNotEmpty())
            put("otaActive", otaManager.isOtaActive())
        }.toString()
    }

    fun requestHealthConnectPermissions(autoSyncPlatform: String?) {
        val status = healthHelper.getSdkStatus()
        if (status == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) {
            Toast.makeText(this, "헬스 커넥트 앱 설치/업데이트가 필요합니다.", Toast.LENGTH_LONG).show()
            healthHelper.openHealthConnectSettings()
            return
        }
        if (status != HealthConnectClient.SDK_AVAILABLE) {
            Toast.makeText(this, "이 기기에서는 Health Connect를 지원하지 않습니다.", Toast.LENGTH_LONG).show()
            return
        }

        pendingSyncPlatform = autoSyncPlatform
        try {
            healthConnectPermissionLauncher.launch(HealthConnectHelper.ALL_PERMISSIONS)
        } catch (_: Exception) {
            try {
                healthConnectPermissionLauncher.launch(HealthConnectHelper.CORE_PERMISSIONS)
            } catch (_: Exception) {
                healthHelper.openHealthConnectSettings()
            }
        }
    }

    fun syncFromHealthConnect(platform: String) {
        lifecycleScope.launch {
            val hasPerm = withContext(Dispatchers.IO) { healthHelper.hasCorePermissions() }
            if (!hasPerm) {
                requestHealthConnectPermissions(autoSyncPlatform = platform)
                return@launch
            }
            fetchHealthConnectRunsAsync(platform)
        }
    }

    private fun fetchHealthConnectRunsAsync(platform: String) {
        lifecycleScope.launch {
            val resultJson = withContext(Dispatchers.IO) {
                healthHelper.readLatestRunningWorkoutsJson(platform)
            }
            dispatchJsCallback("window.onRunnergizerNativeSync", resultJson)
            refreshHealthConnectStatusAsync()
        }
    }

    fun refreshHealthConnectStatusAsync() {
        if (!::webView.isInitialized) return
        lifecycleScope.launch {
            val statusJson = withContext(Dispatchers.IO) {
                healthHelper.getStatusJsonAsync()
            }
            dispatchJsCallback("window.onRunnergizerNativeReady", statusJson)
        }
    }

    fun launchWorkoutFilePicker() {
        try {
            workoutFilePickerLauncher.launch(arrayOf("*/*"))
        } catch (_: Exception) {
            Toast.makeText(this, "파일 선택창을 열지 못했어요.", Toast.LENGTH_SHORT).show()
        }
    }

    fun saveStateBackupFile(fileName: String, jsonContent: String) {
        pendingBackupJson = jsonContent
        try {
            exportStateBackupLauncher.launch(fileName.ifBlank { "runnergizer_backup.json" })
        } catch (_: Exception) {
            Toast.makeText(this, "백업 파일 저장 창을 열지 못했어요.", Toast.LENGTH_SHORT).show()
        }
    }

    fun launchStateRestorePicker() {
        try {
            importStateBackupLauncher.launch(arrayOf("application/json", "text/plain", "*/*"))
        } catch (_: Exception) {
            Toast.makeText(this, "백업 파일 선택 창을 열지 못했어요.", Toast.LENGTH_SHORT).show()
        }
    }

    fun saveMediaBase64(fileName: String, base64OrDataUrl: String) {
        try {
            val pureBase64 = if (base64OrDataUrl.contains(",")) {
                base64OrDataUrl.substringAfter(",")
            } else {
                base64OrDataUrl
            }
            pendingMediaBytes = Base64.decode(pureBase64, Base64.DEFAULT)
            exportMediaLauncher.launch(fileName.ifBlank { "runnergizer_reel.png" })
        } catch (e: Exception) {
            pendingMediaBytes = null
            Toast.makeText(this, "미디어 변환/저장 실패: ${e.message}", Toast.LENGTH_LONG).show()
        }
    }

    private fun dispatchJsCallback(fnName: String, jsonPayload: String) {
        if (!::webView.isInitialized) return
        val quoted = JSONObject.quote(jsonPayload)
        runOnUiThread {
            webView.evaluateJavascript("$fnName && $fnName($quoted);", null)
        }
    }

    private fun resolveFileName(uri: Uri): String {
        var name = "workout.gpx"
        contentResolver.query(uri, null, null, null, null)?.use { cursor ->
            val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (idx >= 0 && cursor.moveToFirst()) {
                name = cursor.getString(idx) ?: name
            }
        }
        return name
    }
}
