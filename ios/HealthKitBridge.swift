import Foundation
import HealthKit
import WebKit

/// 러너자이져(RUNNERGIZER) iOS Apple HealthKit <-> WKWebView 브릿지
/// JS 측에서 `window.webkit.messageHandlers.RunnergizerNative.postMessage({ action, platform })`
/// 또는 자동 주입된 `window.RunnergizerNative` 객체를 통해 호출합니다.
final class HealthKitBridge: NSObject, WKScriptMessageHandler {

    static let handlerName = "RunnergizerNative"

    private let healthStore = HKHealthStore()
    private weak var webView: WKWebView?

    init(webView: WKWebView) {
        self.webView = webView
        super.init()
    }

    /// iOS WKWebView에 Android와 동일한 window.RunnergizerNative API를 노출하는 주입 스크립트
    static func makeBridgeUserScript() -> WKUserScript {
        let js = """
        (function () {
          if (window.RunnergizerNative) return;
          const post = (payload) => {
            try {
              window.webkit.messageHandlers.RunnergizerNative.postMessage(payload);
            } catch (e) {
              console.warn('[Runnergizer iOS Bridge]', e);
            }
          };
          window.RunnergizerNative = {
            isNativeAndroid: () => false,
            isNativeIOS: () => true,
            getPlatform: () => 'ios',
            getAppVersion: () => '2.1.0',
            getHealthConnectStatusJson: () => JSON.stringify({
              platform: 'ios',
              healthKitAvailable: true,
              installedApps: { apple: true, nrc: true, strava: true, garmin: true }
            }),
            requestHealthPermissions: () => post({ action: 'requestPermissions' }),
            openHealthConnectSettings: () => post({ action: 'openHealthSettings' }),
            syncTodayRuns: (platform) => {
              post({ action: 'syncTodayRuns', platform: platform || 'apple' });
              return JSON.stringify({ ok: true, async: true, platform: platform || 'apple' });
            },
            openPartnerApp: (appId) => {
              post({ action: 'openPartnerApp', appId: appId });
              return true;
            },
            showToast: (msg) => post({ action: 'toast', message: String(msg || '') })
          };
        })();
        """
        return WKUserScript(source: js, injectionTime: .atDocumentStart, forForMainFrameOnly: true)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == Self.handlerName,
              let body = message.body as? [String: Any],
              let action = body["action"] as? String else { return }

        switch action {
        case "requestPermissions":
            requestAuthorization { [weak self] granted, errorMessage in
                self?.sendStatusToWeb(authorized: granted, error: errorMessage)
            }
        case "syncTodayRuns":
            let platform = (body["platform"] as? String) ?? "apple"
            fetchLatestRunningWorkout(platform: platform)
        case "openHealthSettings":
            if let url = URL(string: "x-apple-health://") {
                DispatchQueue.main.async {
                    UIApplication.shared.open(url, options: [:], completionHandler: nil)
                }
            }
        case "openPartnerApp":
            if let appId = body["appId"] as? String {
                openPartnerApp(appId: appId)
            }
        default:
            break
        }
    }

    func requestAuthorization(completion: @escaping (Bool, String?) -> Void) {
        guard HKHealthStore.isHealthDataAvailable() else {
            completion(false, "이 기기에서는 Apple 건강(HealthKit)을 사용할 수 없습니다.")
            return
        }

        var readTypes = Set<HKObjectType>([
            HKObjectType.workoutType(),
            HKSeriesType.workoutRoute()
        ])
        let quantityIds: [HKQuantityTypeIdentifier] = [
            .distanceWalkingRunning,
            .heartRate,
            .activeEnergyBurned,
            .runningSpeed,
            .stepCount
        ]
        for id in quantityIds {
            if let qt = HKObjectType.quantityType(forIdentifier: id) {
                readTypes.insert(qt)
            }
        }

        healthStore.requestAuthorization(toShare: nil, read: readTypes) { success, error in
            completion(success, error?.localizedDescription)
        }
    }

    private func fetchLatestRunningWorkout(platform: String) {
        guard HKHealthStore.isHealthDataAvailable() else {
            dispatchSyncError("Apple 건강(HealthKit)을 사용할 수 없습니다.")
            return
        }

        let predicate = HKQuery.predicateForWorkouts(with: .running)
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)

        let query = HKSampleQuery(
            sampleType: HKObjectType.workoutType(),
            predicate: predicate,
            limit: 1,
            sortDescriptors: [sort]
        ) { [weak self] _, samples, error in
            guard let self = self else { return }
            if let error = error {
                self.dispatchSyncError(error.localizedDescription)
                return
            }
            guard let workout = samples?.first as? HKWorkout else {
                self.dispatchSyncError("최근 Apple 건강 러닝 기록이 없습니다. 먼저 야외 러닝을 기록해 주세요.")
                return
            }

            let distanceKm = (workout.totalDistance?.doubleValue(for: .meter()) ?? 0.0) / 1000.0
            let durationSec = Int(workout.duration)
            let calories = Int(workout.totalEnergyBurned?.doubleValue(for: .kilocalorie()) ?? (distanceKm * 65.0))
            let avgPaceSec = distanceKm > 0.05 ? Int(Double(durationSec) / distanceKm) : 330

            self.fetchHeartRateAndRoute(for: workout) { avgHr, maxHr, gpsTrack in
                let dfDate = DateFormatter()
                dfDate.dateFormat = "yyyy-MM-dd"
                let dfTime = DateFormatter()
                dfTime.dateFormat = "HH:mm"

                let payload: [String: Any] = [
                    "ok": true,
                    "native": true,
                    "workout": [
                        "id": "hk_\(Int(workout.endDate.timeIntervalSince1970 * 1000))",
                        "date": dfDate.string(from: workout.startDate),
                        "time": dfTime.string(from: workout.startDate),
                        "title": "Apple Watch 러닝",
                        "location": "Apple HealthKit",
                        "source": platform,
                        "sourceName": "애플건강 (HealthKit)",
                        "distance": round(distanceKm * 100) / 100,
                        "durationSec": durationSec,
                        "avgPaceSec": avgPaceSec,
                        "avgHr": avgHr,
                        "maxHr": maxHr,
                        "cadence": 176,
                        "elevationGain": 0,
                        "calories": calories,
                        "gpsTrack": gpsTrack
                    ]
                ]
                self.dispatchJsonCallback("window.onRunnergizerNativeSync", object: payload)
            }
        }
        healthStore.execute(query)
    }

    private func fetchHeartRateAndRoute(
        for workout: HKWorkout,
        completion: @escaping (Int, Int, [[String: Any]]) -> Void
    ) {
        let group = DispatchGroup()
        var avgHr = 150
        var maxHr = 172
        var track: [[String: Any]] = []

        // 1. 심박수 조회
        if let hrType = HKObjectType.quantityType(forIdentifier: .heartRate) {
            group.enter()
            let pred = HKQuery.predicateForSamples(withStart: workout.startDate, end: workout.endDate, options: .strictStartDate)
            let hrQuery = HKStatisticsQuery(
                quantityType: hrType,
                quantitySamplePredicate: pred,
                options: [.discreteAverage, .discreteMax]
            ) { _, stats, _ in
                let unit = HKUnit.count().unitDivided(by: .minute())
                if let avg = stats?.averageQuantity()?.doubleValue(for: unit) {
                    avgHr = Int(avg.rounded())
                }
                if let maxVal = stats?.maximumQuantity()?.doubleValue(for: unit) {
                    maxHr = Int(maxVal.rounded())
                }
                group.leave()
            }
            healthStore.execute(hrQuery)
        }

        // 2. GPS 경로(HKWorkoutRoute) 조회
        group.enter()
        let routePred = HKQuery.predicateForObjects(from: workout)
        let routeSampleQuery = HKSampleQuery(
            sampleType: HKSeriesType.workoutRoute(),
            predicate: routePred,
            limit: 1,
            sortDescriptors: nil
        ) { [weak self] _, samples, _ in
            guard let self = self, let route = samples?.first as? HKWorkoutRoute else {
                group.leave()
                return
            }
            let routeQuery = HKWorkoutRouteQuery(route: route) { _, locations, done, _ in
                if let locations = locations {
                    for loc in locations {
                        track.append([
                            "lat": loc.coordinate.latitude,
                            "lng": loc.coordinate.longitude,
                            "ele": loc.altitude,
                            "t": Int(loc.timestamp.timeIntervalSince(workout.startDate))
                        ])
                    }
                }
                if done {
                    group.leave()
                }
            }
            self.healthStore.execute(routeQuery)
        }
        healthStore.execute(routeSampleQuery)

        group.notify(queue: .main) {
            completion(avgHr, maxHr, track)
        }
    }

    private func openPartnerApp(appId: String) {
        let schemes: [String: String] = [
            "apple": "x-apple-health://",
            "strava": "strava://",
            "nrc": "nikerunclub://",
            "garmin": "gcm://"
        ]
        guard let scheme = schemes[appId], let url = URL(string: scheme) else { return }
        DispatchQueue.main.async {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
        }
    }

    private func sendStatusToWeb(authorized: Bool, error: String?) {
        var payload: [String: Any] = [
            "platform": "ios",
            "healthKitAvailable": HKHealthStore.isHealthDataAvailable(),
            "authorized": authorized
        ]
        if let error = error {
            payload["error"] = error
        }
        dispatchJsonCallback("window.onRunnergizerNativeReady", object: payload)
    }

    private func dispatchSyncError(_ message: String) {
        let payload: [String: Any] = [
            "ok": false,
            "native": true,
            "error": message
        ]
        dispatchJsonCallback("window.onRunnergizerNativeSync", object: payload)
    }

    private func dispatchJsonCallback(_ fnName: String, object: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: object),
              let jsonStr = String(data: data, encoding: .utf8),
              let escapedData = try? JSONSerialization.data(withJSONObject: [jsonStr]),
              let escapedArr = String(data: escapedData, encoding: .utf8) else { return }
        let quoted = String(escapedArr.dropFirst().dropLast())
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript("\(fnName) && \(fnName)(\(quoted));", completionHandler: nil)
        }
    }
}
