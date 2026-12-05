package com.runnergizer.app.ota

import android.content.Context
import android.content.SharedPreferences
import com.runnergizer.app.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.net.ConnectException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException
import java.security.MessageDigest
import java.util.zip.ZipInputStream

/**
 * 러너자이져 완전 자동 OTA(Over-The-Air) 업데이터.
 *
 * 흐름: ota-manifest.json 확인(HTTPS 전용, 8초 타임아웃) → 서버 versionCode가 더 높으면
 *       ota-bundle.zip 다운로드 + SHA-256 검증 → Zip Slip 차단하며 staging 폴더에 압축 해제
 *       → 기존 www_ota 와 원자적 교체(atomic swap) → 버전 저장.
 * 오프라인/오류 시에는 조용히 건너뛰고, 문제가 생기면 APK 내장 assets/www 로 안전 복구합니다.
 */
class OtaUpdateManager(private val context: Context) {

    data class Result(
        val status: String,      // updated | up_to_date | offline | disabled | error
        val versionName: String,
        val notes: String,
        val message: String
    )

    companion object {
        const val PREFS_NAME = "runnergizer_ota_prefs"
        const val CHECK_INTERVAL_MS = 20L * 60L * 1000L

        private const val KEY_MANIFEST_OVERRIDE = "ota_manifest_url_override"
        private const val KEY_APPLIED_CODE = "ota_applied_version_code"
        private const val KEY_APPLIED_NAME = "ota_applied_version_name"
        private const val KEY_APPLIED_NOTES = "ota_applied_notes"
        private const val KEY_APPLIED_HASH = "ota_applied_content_hash"
        private const val KEY_APK_CODE = "ota_installed_apk_code"
        private const val KEY_BOOT_PENDING = "ota_boot_pending"
        private const val KEY_BOOT_FAILS = "ota_boot_fails"
        private const val KEY_BLOCKED_CODE = "ota_blocked_version_code"
        private const val KEY_LAST_CHECK_AT = "ota_last_check_at"
        private const val KEY_LAST_RESULT = "ota_last_result"

        private const val CONNECT_TIMEOUT_MS = 8000
        private const val MANIFEST_READ_TIMEOUT_MS = 8000
        private const val BUNDLE_READ_TIMEOUT_MS = 20000
        private const val MAX_MANIFEST_BYTES = 64 * 1024
        private const val MAX_BUNDLE_BYTES = 80L * 1024L * 1024L
        private const val MAX_UNZIPPED_BYTES = 200L * 1024L * 1024L
        private const val MAX_ENTRIES = 5000
    }

    private val prefs: SharedPreferences =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private val otaDir = File(context.filesDir, "www_ota")
    private val stagingDir = File(context.filesDir, "www_ota_staging")
    private val oldDir = File(context.filesDir, "www_ota_old")

    // ------------------------------------------------------------------
    // 설정 / 상태
    // ------------------------------------------------------------------
    fun getManifestUrl(): String {
        val override = prefs.getString(KEY_MANIFEST_OVERRIDE, "")?.trim().orEmpty()
        return if (override.isNotEmpty()) override else BuildConfig.DEFAULT_OTA_MANIFEST_URL.trim()
    }

    fun getManifestOverride(): String = prefs.getString(KEY_MANIFEST_OVERRIDE, "")?.trim().orEmpty()

    /** 고급 설정: 빈 문자열이면 빌드에 자동 주입된 기본 주소로 되돌립니다. */
    fun setManifestOverride(url: String): Boolean {
        val cleaned = url.trim()
        if (cleaned.isNotEmpty() && !cleaned.startsWith("https://")) return false
        prefs.edit().putString(KEY_MANIFEST_OVERRIDE, cleaned).apply()
        return true
    }

    fun appliedVersionCode(): Int = prefs.getInt(KEY_APPLIED_CODE, 0)

    fun isOtaActive(): Boolean = appliedVersionCode() > 0 && File(otaDir, "index.html").isFile

    fun shouldCheckNow(): Boolean {
        val last = prefs.getLong(KEY_LAST_CHECK_AT, 0L)
        return System.currentTimeMillis() - last >= CHECK_INTERVAL_MS
    }

    /** OTA 폴더 안의 파일만 안전하게 반환합니다(경로 탈출 차단). OTA가 비활성이면 null. */
    fun resolveFile(relativePath: String): File? {
        if (!isOtaActive()) return null
        return try {
            val base = otaDir.canonicalFile
            val f = File(base, relativePath).canonicalFile
            if (f.path.startsWith(base.path + File.separator) && f.isFile) f else null
        } catch (_: IOException) {
            null
        }
    }

    fun statusJson(runningVersionCode: Int): String {
        val applied = appliedVersionCode()
        val active = isOtaActive()
        return JSONObject().apply {
            put("enabled", getManifestUrl().isNotEmpty())
            put("manifestUrl", getManifestUrl())
            put("manifestOverride", getManifestOverride())
            put("bundledVersionName", BuildConfig.BUNDLED_VERSION_NAME)
            put("bundledVersionCode", BuildConfig.BUNDLED_VERSION_CODE)
            put("otaActive", active)
            put("appliedVersionCode", applied)
            put(
                "appliedVersionName",
                if (active) prefs.getString(KEY_APPLIED_NAME, "") ?: "" else BuildConfig.BUNDLED_VERSION_NAME
            )
            put("appliedNotes", prefs.getString(KEY_APPLIED_NOTES, "") ?: "")
            put("runningVersionCode", runningVersionCode)
            put("restartNeeded", applied != runningVersionCode)
            put("lastCheckAt", prefs.getLong(KEY_LAST_CHECK_AT, 0L))
            put("lastResult", prefs.getString(KEY_LAST_RESULT, "") ?: "")
        }.toString()
    }

    // ------------------------------------------------------------------
    // 앱 시작 시 안전 점검 (APK 교체 / 부팅 실패 자동 복구)
    // ------------------------------------------------------------------
    fun prepareOnLaunch() {
        // 1) APK가 새로 설치되면 내장 www 가 최신이므로 OTA 캐시를 비웁니다.
        val installedApk = prefs.getInt(KEY_APK_CODE, -1)
        if (installedApk != BuildConfig.BUNDLED_VERSION_CODE) {
            clearOtaFiles()
            prefs.edit()
                .putInt(KEY_APK_CODE, BuildConfig.BUNDLED_VERSION_CODE)
                .putInt(KEY_BLOCKED_CODE, 0)
                .apply()
            return
        }
        // 2) 적용된 OTA 폴더가 손상됐다면 내장 버전으로 복구
        if (appliedVersionCode() > 0 && !File(otaDir, "index.html").isFile) {
            rollbackToBundled()
            return
        }
        // 3) 직전 실행에서 OTA 화면이 정상 부팅(markBootOk)하지 못했다면 횟수 누적 → 2회 연속이면 복구
        if (prefs.getBoolean(KEY_BOOT_PENDING, false) && isOtaActive()) {
            val fails = prefs.getInt(KEY_BOOT_FAILS, 0) + 1
            if (fails >= 2) {
                val bad = appliedVersionCode()
                rollbackToBundled()
                prefs.edit().putInt(KEY_BLOCKED_CODE, bad).apply()
                record("error", "새 화면이 정상 실행되지 않아 내장 버전으로 자동 복구했어요.")
            } else {
                prefs.edit().putInt(KEY_BOOT_FAILS, fails).apply()
            }
        }
    }

    fun markBootPendingIfActive() {
        if (isOtaActive()) prefs.edit().putBoolean(KEY_BOOT_PENDING, true).apply()
    }

    fun markBootOk() {
        prefs.edit().putBoolean(KEY_BOOT_PENDING, false).putInt(KEY_BOOT_FAILS, 0).apply()
    }

    fun rollbackToBundled() {
        clearOtaFiles()
        prefs.edit()
            .putInt(KEY_APPLIED_CODE, 0)
            .putString(KEY_APPLIED_NAME, "")
            .putString(KEY_APPLIED_NOTES, "")
            .putString(KEY_APPLIED_HASH, "")
            .putBoolean(KEY_BOOT_PENDING, false)
            .putInt(KEY_BOOT_FAILS, 0)
            .apply()
    }

    // ------------------------------------------------------------------
    // 자동 업데이트 본체
    // ------------------------------------------------------------------
    suspend fun checkAndUpdate(force: Boolean): Result = withContext(Dispatchers.IO) {
        val manifestUrl = getManifestUrl()
        if (manifestUrl.isEmpty()) {
            return@withContext record("disabled", "자동 업데이트 주소가 아직 연결되지 않았어요.")
        }
        if (!manifestUrl.startsWith("https://")) {
            return@withContext record("error", "보안을 위해 https:// 주소만 사용할 수 있어요.")
        }
        if (!force && !shouldCheckNow()) {
            return@withContext Result("up_to_date", currentName(), "", "최근에 이미 확인했어요.")
        }

        val tmpZip = File(context.cacheDir, "ota-bundle.zip")
        try {
            val sep = if (manifestUrl.contains("?")) "&" else "?"
            val manifestText = httpGetText("$manifestUrl${sep}t=${System.currentTimeMillis()}")
            prefs.edit().putLong(KEY_LAST_CHECK_AT, System.currentTimeMillis()).apply()

            val m = JSONObject(manifestText)
            val serverCode = m.optInt("versionCode", 0)
            val serverName = m.optString("version", "")
            val serverSha = m.optString("sha256", "").lowercase()
            val serverHash = m.optString("contentHash", "").lowercase()
            val bundleRel = m.optString("bundleUrl", "")
            val notes = m.optString("notes", "")

            if (serverCode <= 0 || serverSha.length != 64 || bundleRel.isEmpty()) {
                return@withContext record("error", "업데이트 정보(manifest)가 올바르지 않아요.")
            }

            val applied = appliedVersionCode()
            if (serverCode <= applied) {
                return@withContext record("up_to_date", "이미 최신 버전이에요.", currentName())
            }
            if (serverCode <= prefs.getInt(KEY_BLOCKED_CODE, 0)) {
                return@withContext record("up_to_date", "문제가 있었던 버전은 건너뛰었어요.", currentName())
            }
            val bundledHash = BuildConfig.BUNDLED_WWW_HASH.lowercase()
            if (applied == 0 && serverHash.isNotEmpty() && serverHash == bundledHash) {
                return@withContext record("up_to_date", "설치된 앱이 이미 최신 화면이에요.", currentName())
            }
            if (applied > 0 && serverHash.isNotEmpty() &&
                serverHash == (prefs.getString(KEY_APPLIED_HASH, "") ?: "")
            ) {
                prefs.edit().putInt(KEY_APPLIED_CODE, serverCode).apply()
                return@withContext record("up_to_date", "이미 최신 버전이에요.", currentName())
            }

            // 1) 번들 다운로드 + SHA-256 검증
            val bundleUrl = URL(URL(manifestUrl), bundleRel).toString()
            if (!bundleUrl.startsWith("https://")) {
                return@withContext record("error", "번들 주소는 https:// 만 허용돼요.")
            }
            val bSep = if (bundleUrl.contains("?")) "&" else "?"
            val digest = downloadToFile("$bundleUrl${bSep}v=$serverCode", tmpZip)
            if (!digest.equals(serverSha, ignoreCase = true)) {
                return@withContext record("error", "다운로드 무결성(SHA-256) 검증에 실패해서 적용하지 않았어요.")
            }

            // 2) staging 압축 해제 (Zip Slip 차단) + index.html 확인
            unzipSafely(tmpZip, stagingDir)

            // 3) 원자적 교체 후 버전 저장
            atomicSwap()
            prefs.edit()
                .putInt(KEY_APPLIED_CODE, serverCode)
                .putString(KEY_APPLIED_NAME, serverName)
                .putString(KEY_APPLIED_NOTES, notes)
                .putString(KEY_APPLIED_HASH, serverHash)
                .putBoolean(KEY_BOOT_PENDING, false)
                .putInt(KEY_BOOT_FAILS, 0)
                .apply()

            record("updated", "새 버전(v$serverName)을 자동으로 받았어요.", serverName, notes)
        } catch (_: UnknownHostException) {
            Result("offline", currentName(), "", "인터넷이 연결되면 자동으로 확인해요.")
        } catch (_: ConnectException) {
            Result("offline", currentName(), "", "인터넷이 연결되면 자동으로 확인해요.")
        } catch (_: SocketTimeoutException) {
            Result("offline", currentName(), "", "서버 응답이 느려서 다음에 다시 확인해요.")
        } catch (e: SecurityException) {
            deleteRecursively(stagingDir)
            record("error", "보안 검사에서 차단됐어요: ${e.message}")
        } catch (e: Exception) {
            deleteRecursively(stagingDir)
            record("error", "업데이트 확인 중 문제가 생겼어요: ${e.message}")
        } finally {
            tmpZip.delete()
        }
    }

    // ------------------------------------------------------------------
    // 내부 도우미
    // ------------------------------------------------------------------
    private fun currentName(): String =
        if (isOtaActive()) (prefs.getString(KEY_APPLIED_NAME, "") ?: "") else BuildConfig.BUNDLED_VERSION_NAME

    private fun record(
        status: String,
        message: String,
        versionName: String = currentName(),
        notes: String = ""
    ): Result {
        prefs.edit().putString(KEY_LAST_RESULT, message).apply()
        return Result(status, versionName, notes, message)
    }

    private fun openConnection(urlStr: String, readTimeoutMs: Int): HttpURLConnection {
        require(urlStr.startsWith("https://")) { "HTTPS only" }
        val conn = URL(urlStr).openConnection() as HttpURLConnection
        conn.connectTimeout = CONNECT_TIMEOUT_MS
        conn.readTimeout = readTimeoutMs
        conn.instanceFollowRedirects = true
        conn.useCaches = false
        conn.setRequestProperty("User-Agent", "Runnergizer-OTA/${BuildConfig.BUNDLED_VERSION_NAME}")
        conn.setRequestProperty("Cache-Control", "no-cache")
        val code = conn.responseCode
        if (code !in 200..299) {
            conn.disconnect()
            throw IOException("HTTP $code")
        }
        return conn
    }

    private fun httpGetText(urlStr: String): String {
        val conn = openConnection(urlStr, MANIFEST_READ_TIMEOUT_MS)
        try {
            conn.inputStream.use { input ->
                val out = java.io.ByteArrayOutputStream()
                val buf = ByteArray(4096)
                var total = 0
                while (true) {
                    val n = input.read(buf)
                    if (n == -1) break
                    total += n
                    if (total > MAX_MANIFEST_BYTES) throw IOException("manifest too large")
                    out.write(buf, 0, n)
                }
                return out.toString(Charsets.UTF_8.name())
            }
        } finally {
            conn.disconnect()
        }
    }

    /** 파일로 저장하면서 SHA-256(소문자 hex)을 함께 계산해 반환합니다. */
    private fun downloadToFile(urlStr: String, dest: File): String {
        val conn = openConnection(urlStr, BUNDLE_READ_TIMEOUT_MS)
        val md = MessageDigest.getInstance("SHA-256")
        try {
            conn.inputStream.use { input ->
                FileOutputStream(dest).use { out ->
                    val buf = ByteArray(16 * 1024)
                    var total = 0L
                    while (true) {
                        val n = input.read(buf)
                        if (n == -1) break
                        total += n
                        if (total > MAX_BUNDLE_BYTES) throw IOException("bundle too large")
                        md.update(buf, 0, n)
                        out.write(buf, 0, n)
                    }
                }
            }
        } finally {
            conn.disconnect()
        }
        return md.digest().joinToString("") { "%02x".format(it) }
    }

    private fun unzipSafely(zip: File, dest: File) {
        deleteRecursively(dest)
        if (!dest.mkdirs()) throw IOException("staging mkdir failed")
        val destCanonical = dest.canonicalPath
        var totalBytes = 0L
        var entries = 0

        ZipInputStream(BufferedInputStream(FileInputStream(zip))).use { zis ->
            var entry = zis.nextEntry
            while (entry != null) {
                entries++
                if (entries > MAX_ENTRIES) throw IOException("too many entries")

                val name = entry.name.replace('\\', '/')
                val target = File(dest, name)
                val targetCanonical = target.canonicalPath
                // Zip Slip 보안 차단: 압축 해제 경로가 staging 폴더를 벗어나면 즉시 중단
                if (targetCanonical != destCanonical &&
                    !targetCanonical.startsWith(destCanonical + File.separator)
                ) {
                    throw SecurityException("Zip Slip 차단: $name")
                }

                if (entry.isDirectory) {
                    target.mkdirs()
                } else {
                    target.parentFile?.mkdirs()
                    FileOutputStream(target).use { out ->
                        val buf = ByteArray(16 * 1024)
                        while (true) {
                            val n = zis.read(buf)
                            if (n == -1) break
                            totalBytes += n
                            if (totalBytes > MAX_UNZIPPED_BYTES) throw IOException("unzipped size too large")
                            out.write(buf, 0, n)
                        }
                    }
                }
                zis.closeEntry()
                entry = zis.nextEntry
            }
        }

        if (!File(dest, "index.html").isFile) {
            throw IOException("번들에 index.html 이 없어요")
        }
    }

    private fun atomicSwap() {
        deleteRecursively(oldDir)
        val hadOld = otaDir.exists()
        if (hadOld && !otaDir.renameTo(oldDir)) {
            deleteRecursively(otaDir)
        }
        if (!stagingDir.renameTo(otaDir)) {
            // 교체 실패 시 이전 버전 복원
            if (oldDir.exists()) oldDir.renameTo(otaDir)
            throw IOException("atomic swap failed")
        }
        deleteRecursively(oldDir)
    }

    private fun clearOtaFiles() {
        deleteRecursively(otaDir)
        deleteRecursively(stagingDir)
        deleteRecursively(oldDir)
    }

    private fun deleteRecursively(file: File) {
        if (!file.exists()) return
        file.deleteRecursively()
    }
}
