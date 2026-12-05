# 러너자이져 (RUNNERGIZER) iOS 확장 가이드

iOS 앱(`.ipa`) 빌드는 **macOS + Xcode 15 이상** 환경이 필요합니다.
이 폴더에는 추후 맥(Mac) 또는 GitHub Actions `macos-latest` 환경에서 바로 iOS 앱으로 패키징할 수 있도록 핵심 파일이 준비되어 있습니다.

## 포함된 파일
- `HealthKitBridge.swift` — Apple HealthKit(거리·심박·GPS `HKWorkoutRoute`)과 웹앱(`window.RunnergizerNative`)을 연결하는 Swift 브릿지
- `OtaUpdateManager.swift` — Android와 동일한 `ota-manifest.json` + `ota-bundle.zip` (SHA-256 검증) 자동 OTA 업데이터 스캐폴드
- `RunnergizerWebViewController.swift` — 로컬 `www/index.html`을 실행하는 `WKWebView` 화면 컨트롤러
- `Info.plist` — HealthKit, 사진 앨범, 카메라, 위치 권한 문구 템플릿
- `Assets.xcassets/AppIcon.appiconset/` — 1024×1024 러너자이져 마스코트 앱 아이콘

## 빠른 시작 (Mac + Xcode)
1. Node.js 설치 후 프로젝트 루트에서 실행:
   ```bash
   npm install
   npx cap add ios
   npx cap sync ios
   ```
2. `npx cap open ios`로 Xcode 실행
3. `Signing & Capabilities` 탭 → `+ Capability` → **HealthKit** 추가
4. `ios/Info.plist`의 권한 항목(`NSHealthShareUsageDescription` 등)을 Xcode 타겟 `Info.plist`에 반영
5. `ios/HealthKitBridge.swift`를 App 타겟에 추가하고 연결
6. iPhone 연결 후 `▶ Run` 클릭!
