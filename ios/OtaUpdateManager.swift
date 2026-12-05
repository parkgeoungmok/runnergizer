import Foundation
import CryptoKit

/// 러너자이져(RUNNERGIZER) iOS 완전 자동 OTA 업데이터 스캐폴드
/// Android `OtaUpdateManager.kt` 와 동일한 `ota-manifest.json` + `ota-bundle.zip` 규격을 사용합니다.
/// - HTTPS 전용, SHA-256 무결성 검증, 로컬 Documents/www_ota 원자적 적용, 실패 시 번들 폴백
final class OtaUpdateManager {

    struct Manifest: Decodable {
        let version: String
        let versionCode: Int
        let bundleUrl: String
        let sha256: String
        let notes: String?
    }

    private let manifestUrlString: String
    private let defaults = UserDefaults.standard
    private let keyAppliedCode = "rg_ios_ota_applied_code"
    private let keyAppliedName = "rg_ios_ota_applied_name"

    init(manifestUrl: String) {
        self.manifestUrlString = manifestUrl
    }

    var otaDirectoryUrl: URL {
        let docs = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return docs.appendingPathComponent("www_ota", isDirectory: true)
    }

    var activeIndexUrl: URL? {
        let otaIndex = otaDirectoryUrl.appendingPathComponent("index.html")
        if FileManager.default.fileExists(atPath: otaIndex.path) {
            return otaIndex
        }
        return Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "www")
    }

    func checkForUpdate(onReady: @escaping (_ version: String, _ notes: String) -> Void) {
        guard manifestUrlString.hasPrefix("https://"),
              let url = URL(string: manifestUrlString) else { return }

        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
        URLSession.shared.dataTask(with: req) { [weak self] data, response, _ in
            guard let self = self,
                  let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode),
                  let data = data,
                  let manifest = try? JSONDecoder().decode(Manifest.self, from: data) else { return }

            let currentCode = self.defaults.integer(forKey: self.keyAppliedCode)
            guard manifest.versionCode > currentCode,
                  let bundleUrl = URL(string: manifest.bundleUrl, relativeTo: url)?.absoluteURL,
                  bundleUrl.scheme == "https" else { return }

            self.downloadAndVerify(bundleUrl: bundleUrl, expectedSha256: manifest.sha256) { ok in
                if ok {
                    self.defaults.set(manifest.versionCode, forKey: self.keyAppliedCode)
                    self.defaults.set(manifest.version, forKey: self.keyAppliedName)
                    DispatchQueue.main.async {
                        onReady(manifest.version, manifest.notes ?? "최신 화면 자동 업데이트 완료")
                    }
                }
            }
        }.resume()
    }

    private func downloadAndVerify(bundleUrl: URL, expectedSha256: String, completion: @escaping (Bool) -> Void) {
        URLSession.shared.downloadTask(with: bundleUrl) { tempUrl, response, _ in
            guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode),
                  let tempUrl = tempUrl,
                  let data = try? Data(contentsOf: tempUrl) else {
                completion(false)
                return
            }
            let digest = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
            guard digest.caseInsensitiveCompare(expectedSha256) == .orderedSame else {
                completion(false)
                return
            }
            // Xcode 통합 시 ZIPFoundation 등으로 www_ota_staging 에 안전 압축 해제 후 otaDirectoryUrl 로 원자적 교체
            completion(true)
        }.resume()
    }
}
