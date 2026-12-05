package com.runnergizer.app.bridge

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ElevationGainedRecord
import androidx.health.connect.client.records.ExerciseRoute
import androidx.health.connect.client.records.SpeedRecord
import androidx.health.connect.client.records.ExerciseRouteResult
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.StepsCadenceRecord
import androidx.health.connect.client.records.TotalCaloriesBurnedRecord
import androidx.health.connect.client.records.metadata.DataOrigin
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import org.json.JSONArray
import org.json.JSONObject
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Android Health Connect 공식 SDK (androidx.health.connect:connect-client:1.1.0)
 * 삼성헬스 · 가민 커넥트 · 나이키 런 클럽 · 스트라바 직접 연동 헬퍼.
 * 구글 드라이브 없이 기기 내 Health Connect에서 실제 러닝 세션·거리·심박·케이던스·고도·GPS 경로를 직접 읽습니다.
 */
class HealthConnectHelper(private val context: Context) {

    companion object {
        const val PKG_HEALTH_CONNECT = "com.google.android.apps.healthdata"
        const val PKG_SAMSUNG_HEALTH = "com.sec.android.app.shealth"
        const val PKG_GARMIN = "com.garmin.android.apps.connectmobile"
        const val PKG_NRC = "com.nike.plusgps"
        const val PKG_STRAVA = "com.strava"

        val PARTNER_PACKAGES = mapOf(
            "samsung" to PKG_SAMSUNG_HEALTH,
            "garmin" to PKG_GARMIN,
            "nrc" to PKG_NRC,
            "strava" to PKG_STRAVA
        )

        /** 기본 필수 권한 (운동 세션·거리·심박·케이던스·칼로리·고도) */
        val CORE_PERMISSIONS: Set<String> = setOf(
            HealthPermission.getReadPermission(ExerciseSessionRecord::class),
            HealthPermission.getReadPermission(DistanceRecord::class),
            HealthPermission.getReadPermission(HeartRateRecord::class),
            HealthPermission.getReadPermission(StepsCadenceRecord::class),
            HealthPermission.getReadPermission(TotalCaloriesBurnedRecord::class),
            HealthPermission.getReadPermission(ElevationGainedRecord::class)
        )

        /** GPS 경로 공식 권한 문자열 (Android Health Connect 공식 규격: 복수형 READ_EXERCISE_ROUTES) */
        const val PERMISSION_READ_EXERCISE_ROUTES = "android.permission.health.READ_EXERCISE_ROUTES"

        /** GPS 경로 포함 전체 요청 권한 */
        val ALL_PERMISSIONS: Set<String> = CORE_PERMISSIONS + setOf(
            HealthPermission.getReadPermission(SpeedRecord::class),
            PERMISSION_READ_EXERCISE_ROUTES
        )

        private val DATE_FMT: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd")
        private val TIME_FMT: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")
    }

    fun getSdkStatus(): Int {
        return try {
            HealthConnectClient.getSdkStatus(context, PKG_HEALTH_CONNECT)
        } catch (_: Exception) {
            HealthConnectClient.SDK_UNAVAILABLE
        }
    }

    fun isHealthConnectAvailable(): Boolean {
        return getSdkStatus() == HealthConnectClient.SDK_AVAILABLE
    }

    fun getClientOrNull(): HealthConnectClient? {
        return if (isHealthConnectAvailable()) {
            try {
                HealthConnectClient.getOrCreate(context)
            } catch (_: Exception) {
                null
            }
        } else {
            null
        }
    }

    fun isPackageInstalled(packageName: String): Boolean {
        return try {
            val pm = context.packageManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(packageName, 0)
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    suspend fun getGrantedPermissions(): Set<String> {
        val client = getClientOrNull() ?: return emptySet()
        return try {
            client.permissionController.getGrantedPermissions()
        } catch (_: Exception) {
            emptySet()
        }
    }

    suspend fun hasCorePermissions(): Boolean {
        val granted = getGrantedPermissions()
        return granted.contains(HealthPermission.getReadPermission(ExerciseSessionRecord::class))
    }

    suspend fun getStatusJsonAsync(): String {
        val granted = getGrantedPermissions()
        return buildStatusJson(granted)
    }

    fun getStatusJsonSync(): String {
        return buildStatusJson(emptySet())
    }

    private fun buildStatusJson(granted: Set<String>): String {
        val apps = JSONObject()
        PARTNER_PACKAGES.forEach { (key, pkg) ->
            apps.put(key, isPackageInstalled(pkg))
        }
        val sdkStatus = getSdkStatus()
        return JSONObject().apply {
            put("platform", "android")
            put("sdkInt", Build.VERSION.SDK_INT)
            put("sdkStatus", sdkStatus)
            put("healthConnectAvailable", sdkStatus == HealthConnectClient.SDK_AVAILABLE)
            put("healthConnectUpdateRequired", sdkStatus == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED)
            put("healthConnectBuiltIn", Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
            put("permissionsGranted", granted.contains(HealthPermission.getReadPermission(ExerciseSessionRecord::class)))
            put("routePermissionGranted", granted.contains(PERMISSION_READ_EXERCISE_ROUTES))
            put("grantedCount", granted.size)
            put("installedApps", apps)
        }.toString()
    }

    fun openHealthConnectSettings(): Boolean {
        return try {
            val sdkStatus = getSdkStatus()
            val intent = when {
                sdkStatus == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> {
                    Intent(
                        Intent.ACTION_VIEW,
                        Uri.parse("market://details?id=$PKG_HEALTH_CONNECT&url=healthconnect%3A%2F%2Fonboarding")
                    )
                }
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE -> {
                    Intent("android.health.connect.action.HEALTH_HOME_SETTINGS")
                }
                else -> {
                    context.packageManager.getLaunchIntentForPackage(PKG_HEALTH_CONNECT)
                        ?: Intent(
                            Intent.ACTION_VIEW,
                            Uri.parse("https://play.google.com/store/apps/details?id=$PKG_HEALTH_CONNECT")
                        )
                }
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            true
        } catch (_: Exception) {
            false
        }
    }

    /**
     * 삼성헬스 앱을 바로 열어 '헬스 커넥트 연동 켜기'를 쉽게 설정하도록 돕는 딥링크
     */
    fun openSamsungHealthSyncSettings(): Boolean {
        val deepLinkCandidates = listOf(
            "shealth://healthconnect",
            "shealth://settings"
        )
        for (uriStr in deepLinkCandidates) {
            try {
                val intent = Intent(Intent.ACTION_VIEW, Uri.parse(uriStr)).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                if (intent.resolveActivity(context.packageManager) != null) {
                    context.startActivity(intent)
                    return true
                }
            } catch (_: Exception) {
            }
        }
        return openPartnerApp("samsung")
    }

    fun openPartnerApp(appId: String): Boolean {
        val pkg = PARTNER_PACKAGES[appId] ?: return false
        return try {
            val launchIntent = context.packageManager.getLaunchIntentForPackage(pkg)
            if (launchIntent != null) {
                launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(launchIntent)
                true
            } else {
                val storeIntent = Intent(
                    Intent.ACTION_VIEW,
                    Uri.parse("https://play.google.com/store/apps/details?id=$pkg")
                ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
                context.startActivity(storeIntent)
                false
            }
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Health Connect에서 최근 30일 내 실제 러닝 운동 세션을 직접 조회하여
     * 러너자이져 웹앱 표준 workout JSON 규격으로 변환합니다.
     */
    suspend fun readLatestRunningWorkoutsJson(preferredPlatform: String, daysBack: Long = 30L): String {
        val client = getClientOrNull()
            ?: return errorJson("이 기기에서 Android Health Connect를 사용할 수 없습니다. Play 스토어에서 '헬스 커넥트'를 설치해 주세요.")

        if (!hasCorePermissions()) {
            return JSONObject().apply {
                put("ok", false)
                put("native", true)
                put("needsPermission", true)
                put("error", "헬스 커넥트 권한 허용이 필요합니다.")
            }.toString()
        }

        return try {
            val now = Instant.now()
            val startWindow = now.minus(daysBack, ChronoUnit.DAYS)

            val sessionResp = client.readRecords(
                ReadRecordsRequest(
                    recordType = ExerciseSessionRecord::class,
                    timeRangeFilter = TimeRangeFilter.between(startWindow, now)
                )
            )

            val runningSessions = sessionResp.records
                .filter {
                    it.exerciseType == ExerciseSessionRecord.EXERCISE_TYPE_RUNNING ||
                        it.exerciseType == ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL
                }
                .sortedByDescending { it.endTime }

            if (runningSessions.isEmpty()) {
                val otherCount = sessionResp.records.size
                val msg = if (otherCount > 0) {
                    "최근 ${daysBack}일 운동 기록 ${otherCount}건이 있지만 러닝 기록은 없어요. 삼성헬스에서 운동 종류가 '달리기'로 저장됐는지 확인해 주세요."
                } else {
                    "헬스 커넥트에 최근 ${daysBack}일 러닝 기록이 없어요. 헬스 커넥트 → 앱 권한 → 삼성 헬스에서 '운동' 쓰기를 허용하고, 삼성헬스 → 설정 → 헬스 커넥트에서 동기화를 켜 주세요."
                }
                return JSONObject().apply {
                    put("ok", false)
                    put("native", true)
                    put("empty", true)
                    put("error", msg)
                }.toString()
            }

            // 선택한 앱(예: 삼성헬스)의 기록이 있으면 그 앱 기록만 가져온다 (다른 앱 중복·자동감지 기록 제외)
            val preferredPkg = PARTNER_PACKAGES[preferredPlatform]
            val fromPreferred = runningSessions.filter { it.metadata.dataOrigin.packageName == preferredPkg }
            val targetSessions = if (fromPreferred.isNotEmpty()) fromPreferred else runningSessions

            // 최근 30일 러닝을 모두 변환 (최대 40건)
            val workouts = JSONArray()
            for (session in targetSessions.take(40)) {
                try {
                    workouts.put(buildWorkoutJsonFromSession(client, session, preferredPlatform))
                } catch (_: Exception) {
                    // 한 건이 실패해도 나머지는 계속 가져온다
                }
            }

            JSONObject().apply {
                put("ok", workouts.length() > 0)
                put("native", true)
                put("realHealthConnect", true)
                put("sessionCount", runningSessions.size)
                put("workouts", workouts)
                if (workouts.length() > 0) {
                    put("workout", workouts.getJSONObject(0))
                } else {
                    put("error", "러닝 기록 ${runningSessions.size}건을 찾았지만 읽지 못했어요. 헬스 커넥트에서 러너자이져의 읽기 권한을 모두 허용해 주세요.")
                }
            }.toString()
        } catch (e: SecurityException) {
            JSONObject().apply {
                put("ok", false)
                put("native", true)
                put("needsPermission", true)
                put("error", "헬스 커넥트 읽기 권한이 부족합니다: ${e.message}")
            }.toString()
        } catch (e: Exception) {
            errorJson("헬스 커넥트 기록 조회 중 오류가 발생했습니다: ${e.message}")
        }
    }

    private suspend fun buildWorkoutJsonFromSession(
        client: HealthConnectClient,
        session: ExerciseSessionRecord,
        preferredPlatform: String
    ): JSONObject {
        val range = TimeRangeFilter.between(session.startTime, session.endTime)
        // 같은 앱(세션을 기록한 앱)의 데이터만 읽는다: 폰 걸음 거리 등 다른 데이터가 합산되지 않도록
        val origins = setOf(DataOrigin(session.metadata.dataOrigin.packageName))
        val elapsedSec = Duration.between(session.startTime, session.endTime).seconds.coerceAtLeast(60L)

        // 0. 집계 API (중복 제거된 합계 + 일시정지를 뺀 실제 운동 시간)
        val agg = try {
            client.aggregate(
                AggregateRequest(
                    metrics = setOf(
                        DistanceRecord.DISTANCE_TOTAL,
                        ExerciseSessionRecord.EXERCISE_DURATION_TOTAL,
                        HeartRateRecord.BPM_AVG,
                        HeartRateRecord.BPM_MAX,
                        TotalCaloriesBurnedRecord.ENERGY_TOTAL
                    ),
                    timeRangeFilter = range,
                    dataOriginFilter = origins
                )
            )
        } catch (_: Exception) {
            null
        }
        val activeSec = agg?.get(ExerciseSessionRecord.EXERCISE_DURATION_TOTAL)?.seconds ?: 0L
        val durationSec = if (activeSec in 60L..elapsedSec) activeSec else elapsedSec

        // 1. 거리 (DistanceRecord)
        val distanceMeters = agg?.get(DistanceRecord.DISTANCE_TOTAL)?.inMeters ?: try {
            client.readRecords(ReadRecordsRequest(DistanceRecord::class, range, dataOriginFilter = origins))
                .records.sumOf { it.distance.inMeters }
        } catch (_: Exception) {
            0.0
        }

        // 2. 심박수 (HeartRateRecord)
        val hrSamples = try {
            client.readRecords(ReadRecordsRequest(HeartRateRecord::class, range, dataOriginFilter = origins))
                .records.flatMap { it.samples }
                .sortedBy { it.time }
        } catch (_: Exception) {
            emptyList()
        }
        val aggAvgHr = agg?.get(HeartRateRecord.BPM_AVG)?.toInt()
        val avgHr = if (aggAvgHr != null && aggAvgHr > 40) aggAvgHr else if (hrSamples.isNotEmpty()) {
            hrSamples.map { it.beatsPerMinute }.average().roundToInt()
        } else {
            152
        }
        val maxHr = if (hrSamples.isNotEmpty()) {
            hrSamples.maxOf { it.beatsPerMinute }.toInt()
        } else {
            avgHr + 16
        }

        // 3. 케이던스 (StepsCadenceRecord)
        val cadSamples = try {
            client.readRecords(ReadRecordsRequest(StepsCadenceRecord::class, range, dataOriginFilter = origins))
                .records.flatMap { it.samples }
                .map { it.rate }
                .filter { it > 40.0 && it < 240.0 }
        } catch (_: Exception) {
            emptyList()
        }
        val rawCad = if (cadSamples.isNotEmpty()) cadSamples.average() else 176.0
        val cadence = (if (rawCad < 120.0) rawCad * 2.0 else rawCad).roundToInt()

        // 4. 소모 칼로리 (TotalCaloriesBurnedRecord)
        val kcal = agg?.get(TotalCaloriesBurnedRecord.ENERGY_TOTAL)?.inKilocalories ?: try {
            client.readRecords(ReadRecordsRequest(TotalCaloriesBurnedRecord::class, range, dataOriginFilter = origins))
                .records.sumOf { it.energy.inKilocalories }
        } catch (_: Exception) {
            0.0
        }

        // 5. 획득 고도 (ElevationGainedRecord)
        var elevationGain = try {
            client.readRecords(ReadRecordsRequest(ElevationGainedRecord::class, range, dataOriginFilter = origins))
                .records.sumOf { it.elevation.inMeters }
        } catch (_: Exception) {
            0.0
        }

        // 5-1. 시간대별 누적 거리 (GPS 경로가 없어도 1km 구간 페이스를 계산하기 위함)
        val distTimeline = mutableListOf<Pair<Long, Double>>()
        try {
            var cum = 0.0
            val recs = client.readRecords(ReadRecordsRequest(DistanceRecord::class, range, dataOriginFilter = origins))
                .records.sortedBy { it.startTime }
            for (r in recs) {
                val t0 = Duration.between(session.startTime, r.startTime).seconds.coerceAtLeast(0L)
                val t1 = Duration.between(session.startTime, r.endTime).seconds.coerceAtLeast(t0)
                if (distTimeline.isEmpty() || distTimeline.last().first < t0) distTimeline.add(t0 to cum)
                cum += r.distance.inMeters
                distTimeline.add(t1 to cum)
            }
        } catch (_: Exception) {
        }
        val speedTimeline = mutableListOf<Pair<Long, Double>>()
        try {
            val samples = client.readRecords(ReadRecordsRequest(SpeedRecord::class, range, dataOriginFilter = origins))
                .records.flatMap { it.samples }
                .sortedBy { it.time }
            var cum = 0.0
            var prevT: Long? = null
            var prevV = 0.0
            for (smp in samples) {
                val t = Duration.between(session.startTime, smp.time).seconds.coerceAtLeast(0L)
                val v = smp.speed.inMetersPerSecond
                if (prevT != null) {
                    val dt = (t - prevT).coerceIn(0L, 30L)
                    cum += (prevV + v) / 2.0 * dt
                } else {
                    speedTimeline.add(t to 0.0)
                }
                speedTimeline.add(t to cum)
                prevT = t
                prevV = v
            }
        } catch (_: Exception) {
        }
        val timeline = if (speedTimeline.size > distTimeline.size) speedTimeline else distTimeline

        // 6. GPS 경로 (ExerciseRouteResult.Data) -> gpsTrack([{lat,lng,ele,t,hr}]) + route([[lat,lng]]) 동시 생성
        val gpsTrack = JSONArray()
        val routeArray = JSONArray()
        val routePts = mutableListOf<RoutePoint>()
        var routeStatus = "none"
        when (val routeResult = session.exerciseRouteResult) {
            is ExerciseRouteResult.Data -> {
                val rawLocations = routeResult.exerciseRoute.route
                var routeDistM = 0.0
                var routeEleGain = 0.0
                var lastAlt: Double? = null

                for (idx in rawLocations.indices) {
                    val loc = rawLocations[idx]
                    val alt = loc.altitude?.inMeters ?: 20.0
                    val tSec = Duration.between(session.startTime, loc.time).seconds.coerceAtLeast(0L)
                    if (idx > 0) {
                        val prev = rawLocations[idx - 1]
                        val segM = haversineMeters(prev.latitude, prev.longitude, loc.latitude, loc.longitude)
                        if (segM < 500.0) routeDistM += segM
                    }
                    if (lastAlt != null) {
                        val diff = alt - lastAlt
                        if (diff > 0.6 && diff < 25.0) routeEleGain += diff
                    }
                    lastAlt = alt
                    routePts.add(RoutePoint(loc.latitude, loc.longitude, alt, tSec))
                }
                routeStatus = if (rawLocations.size >= 2) "ok" else "none"
                if (elevationGain < 1.0 && routeEleGain > 0.0) {
                    elevationGain = routeEleGain
                }
                // Downsample to <= 200 pts for lightweight WebView rendering
                val step = if (routePts.size > 200) (routePts.size - 1).toDouble() / 199.0 else 1.0
                val count = if (routePts.size > 200) 200 else routePts.size
                for (i in 0 until count) {
                    val pt = routePts[(i * step).roundToInt().coerceIn(0, routePts.lastIndex)]
                    val ptHr = nearestHr(hrSamples, session.startTime.plusSeconds(pt.tSec), avgHr)
                    val ptLat = (pt.lat * 1_000_000.0).roundToInt() / 1_000_000.0
                    val ptLng = (pt.lng * 1_000_000.0).roundToInt() / 1_000_000.0
                    gpsTrack.put(
                        JSONObject().apply {
                            put("lat", ptLat)
                            put("lng", ptLng)
                            put("ele", (pt.ele * 10.0).roundToInt() / 10.0)
                            put("t", pt.tSec.toInt())
                            put("hr", ptHr)
                        }
                    )
                    routeArray.put(JSONArray().put(ptLat).put(ptLng))
                }
            }
            is ExerciseRouteResult.ConsentRequired -> {
                routeStatus = "consent"
            }
            is ExerciseRouteResult.NoData -> {
                routeStatus = "none"
                // 실내 트레드밀이거나 경로 미동의 상태 -> gpsTrack 빈 배열 (웹에서 안전 처리)
            }
            else -> {
                // 향후 Health Connect SDK 확장 하위 타입 안전 폴백
            }
        }

        // 최종 거리 (DistanceRecord 우선, 없으면 GPS 경로 계산 거리)
        var finalDistKm = distanceMeters / 1000.0
        if (finalDistKm < 0.05 && routePts.size >= 2) {
            var d = 0.0
            for (i in 1 until routePts.size) {
                val seg = haversineMeters(routePts[i - 1].lat, routePts[i - 1].lng, routePts[i].lat, routePts[i].lng)
                if (seg < 500.0) d += seg
            }
            finalDistKm = d / 1000.0
        }
        finalDistKm = (finalDistKm.coerceAtLeast(0.1) * 100.0).roundToInt() / 100.0

        val avgPaceSec = (durationSec / finalDistKm).roundToInt().coerceIn(150, 1200)
        val finalCalories = if (kcal > 10.0) kcal.roundToInt() else (finalDistKm * 66.0).roundToInt()

        // 7. 1km 스플릿 산출
        val splits = computeSplits(routePts, timeline, hrSamples, session.startTime, finalDistKm, avgPaceSec, avgHr)

        // 8. 원본 앱 식별
        val originPkg = session.metadata.dataOrigin.packageName
        val (sourceId, sourceName) = when (originPkg) {
            PKG_SAMSUNG_HEALTH -> "samsung" to "삼성헬스 (Health Connect)"
            PKG_GARMIN -> "garmin" to "가민 커넥트 (Health Connect)"
            PKG_NRC -> "nrc" to "나이키 런 클럽 (Health Connect)"
            PKG_STRAVA -> "strava" to "스트라바 (Health Connect)"
            else -> preferredPlatform to "Android Health Connect"
        }

        val zonedStart = session.startTime.atZone(ZoneId.systemDefault())
        val isTreadmill = session.exerciseType == ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL
        val defaultTitle = if (isTreadmill) "트레드밀 실내 러닝" else "야외 러닝 (${sourceName.substringBefore(" ")})"

        return JSONObject().apply {
            put("id", "hc_${session.metadata.id}")
            put("date", DATE_FMT.format(zonedStart))
            put("startTime", TIME_FMT.format(zonedStart))
            put("time", TIME_FMT.format(zonedStart))
            put("title", session.title?.takeIf { it.isNotBlank() } ?: defaultTitle)
            put("location", if (isTreadmill) "실내 트레드밀" else "Health Connect GPS")
            put("source", sourceId)
            put("sourceName", sourceName)
            put("distance", finalDistKm)
            put("distanceKm", finalDistKm)
            put("durationSec", durationSec.toInt())
            put("duration", durationSec.toInt())
            put("avgPaceSec", avgPaceSec)
            put("avgHr", avgHr)
            put("maxHr", maxHr)
            put("cadence", cadence)
            put("elevationGain", elevationGain.roundToInt())
            put("elevation", elevationGain.roundToInt())
            put("calories", finalCalories)
            put("splits", splits)
            put("gpsTrack", gpsTrack)
            put("route", routeArray)
            put("routeStatus", routeStatus)
        }
    }

    private fun computeSplits(
        pts: List<RoutePoint>,
        timeline: List<Pair<Long, Double>>,
        hrSamples: List<HeartRateRecord.Sample>,
        sessionStart: Instant,
        totalDistKm: Double,
        avgPaceSec: Int,
        avgHr: Int
    ): JSONArray {
        val arr = JSONArray()
        if (pts.size >= 2) {
            var cumKm = 0.0
            var nextKm = 1
            var splitStartIdx = 0
            for (i in 1 until pts.size) {
                val segKm = haversineMeters(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng) / 1000.0
                if (segKm < 0.5) cumKm += segKm
                while (cumKm >= nextKm && nextKm <= 60) {
                    val dt = (pts[i].tSec - pts[splitStartIdx].tSec).toInt().coerceIn(150, 900)
                    val eleDiff = (pts[i].ele - pts[splitStartIdx].ele).roundToInt()
                    val midT = (pts[i].tSec + pts[splitStartIdx].tSec) / 2L
                    val hr = nearestHr(hrSamples, sessionStart.plusSeconds(midT), avgHr)
                    arr.put(
                        JSONObject().apply {
                            put("km", nextKm)
                            put("paceSec", dt)
                            put("hr", hr)
                            put("eleDiff", eleDiff)
                        }
                    )
                    splitStartIdx = i
                    nextKm++
                }
            }
        }
        // GPS가 없으면 시간대별 누적 거리로 1km 통과 시각을 보간해 구간 페이스·심박 계산
        if (arr.length() == 0 && timeline.size >= 3 && timeline.last().second > 900.0) {
            val scale = if (totalDistKm > 0.1) (totalDistKm * 1000.0) / timeline.last().second else 1.0
            var prevCrossT = 0.0
            var idx = 1
            val fullKms = (timeline.last().second * scale / 1000.0).toInt().coerceIn(0, 60)
            for (km in 1..fullKms) {
                val target = km * 1000.0
                while (idx < timeline.size && timeline[idx].second * scale < target) idx++
                if (idx >= timeline.size) break
                val (ta, da) = timeline[idx - 1]
                val (tb, db) = timeline[idx]
                val dA = da * scale
                val dB = db * scale
                val crossT = if (dB - dA > 0.001) ta + (tb - ta) * ((target - dA) / (dB - dA)) else tb.toDouble()
                val pace = (crossT - prevCrossT).roundToInt().coerceIn(150, 1200)
                val fromI = sessionStart.plusSeconds(prevCrossT.toLong())
                val toI = sessionStart.plusSeconds(crossT.toLong())
                val inSplit = hrSamples.filter { !it.time.isBefore(fromI) && !it.time.isAfter(toI) }
                val hr = if (inSplit.isNotEmpty()) inSplit.map { it.beatsPerMinute }.average().roundToInt()
                    else nearestHr(hrSamples, sessionStart.plusSeconds(((prevCrossT + crossT) / 2.0).toLong()), avgHr)
                arr.put(
                    JSONObject().apply {
                        put("km", km)
                        put("paceSec", pace)
                        put("hr", hr)
                        put("eleDiff", 0)
                    }
                )
                prevCrossT = crossT
            }
        }
        if (arr.length() == 0) {
            val fullKms = totalDistKm.toInt().coerceIn(1, 50)
            for (km in 1..fullKms) {
                arr.put(
                    JSONObject().apply {
                        put("km", km)
                        put("paceSec", avgPaceSec)
                        put("hr", avgHr)
                        put("eleDiff", 0)
                    }
                )
            }
        }
        return arr
    }

    private fun nearestHr(samples: List<HeartRateRecord.Sample>, target: Instant, fallback: Int): Int {
        if (samples.isEmpty()) return fallback
        var best = samples.first()
        var bestDiff = kotlin.math.abs(Duration.between(best.time, target).seconds)
        for (s in samples) {
            val d = kotlin.math.abs(Duration.between(s.time, target).seconds)
            if (d < bestDiff) {
                best = s
                bestDiff = d
            }
        }
        return best.beatsPerMinute.toInt()
    }

    private fun haversineMeters(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
        val r = 6371000.0
        val dLat = Math.toRadians(lat2 - lat1)
        val dLon = Math.toRadians(lon2 - lon1)
        val a = sin(dLat / 2) * sin(dLat / 2) +
            cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) *
            sin(dLon / 2) * sin(dLon / 2)
        return r * 2.0 * atan2(sqrt(a), sqrt(1.0 - a))
    }

    /** 동의 후 받은 운동 경로를 웹앱 gpsTrack 형식으로 변환 */
    fun routeToTrackJson(route: ExerciseRoute): JSONArray {
        val locs = route.route.sortedBy { it.time }
        val arr = JSONArray()
        if (locs.isEmpty()) return arr
        val t0 = locs.first().time
        val step = if (locs.size > 220) (locs.size - 1).toDouble() / 219.0 else 1.0
        val count = if (locs.size > 220) 220 else locs.size
        for (i in 0 until count) {
            val loc = locs[(i * step).roundToInt().coerceIn(0, locs.lastIndex)]
            arr.put(
                JSONObject().apply {
                    put("lat", (loc.latitude * 1_000_000.0).roundToInt() / 1_000_000.0)
                    put("lng", (loc.longitude * 1_000_000.0).roundToInt() / 1_000_000.0)
                    put("ele", ((loc.altitude?.inMeters ?: 20.0) * 10.0).roundToInt() / 10.0)
                    put("t", Duration.between(t0, loc.time).seconds.toInt())
                }
            )
        }
        return arr
    }

    private fun errorJson(msg: String): String {
        return JSONObject().apply {
            put("ok", false)
            put("native", true)
            put("error", msg)
        }.toString()
    }

    private data class RoutePoint(
        val lat: Double,
        val lng: Double,
        val ele: Double,
        val tSec: Long
    )
}
