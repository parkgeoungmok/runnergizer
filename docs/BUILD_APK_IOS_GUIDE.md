
# 러너자이져 (RUNNERGIZER) 안드로이드 APK 설치 · 무삭제 업데이트 · 삼성헬스 직접 연결 가이드

내 PC에 안드로이드 스튜디오나 Java(자바)가 없어도, **GitHub(깃허브) 자동 빌드**로 최신 갤럭시(Android 14/15/16 · One UI 6/7)에서 바로 설치·실행되는 `.apk` 파일을 만들고, **매번 지웠다 깔지 않고 덮어쓰기 업데이트**까지 할 수 있습니다.

---

## 1. 최신 갤럭시폰(Android 14/15/16)에서 APK 설치가 막힐 때 (10초 해결)

러너자이져 APK는 **HTTPS 전용 보안 통신**, **민감 위험 권한(SMS·접근성 등) 0개**, **Android 14+ Health Connect 공식 규격**을 모두 준수합니다. 다만 Play 스토어 밖에서 직접 설치하는 개인 APK이므로 최신 갤럭시폰 기본 보안 기능이 한 번 확인을 요청할 수 있습니다.

### ① 갤럭시 「보안 위험 자동 차단 (Auto Blocker)」 10초 해제 → 설치 → 다시 켜기
갤럭시 One UI 6/7에서는 이 기능이 켜져 있으면 개인 APK 설치 버튼 자체가 비활성화될 수 있습니다.
1. 스마트폰 **설정** → **보안 및 개인정보 보호** → **보안 위험 자동 차단** 선택
2. **잠시 끄기** (설치하는 10초 동안만!)
3. `Runnergizer-release.apk` (또는 `Runnergizer-debug.apk`) 파일을 터치해 **설치 완료**
4. 설치가 끝나면 방금 껐던 **보안 위험 자동 차단을 다시 켜 주세요!** (이미 설치된 앱은 그대로 정상 실행됩니다.)

### ② Google Play Protect 경고가 뜰 때
스토어에 정식 등록되지 않은 개인 서명 APK를 처음 설치할 때 구글 보호 팝업이 뜰 수 있습니다.
1. 팝업에서 **`세부정보 더보기`** (또는 **`자세히 보기`**)를 누릅니다.
2. 아래쪽에 나타나는 **`무시하고 설치`** 를 선택하면 바로 설치됩니다.

### ③ 출처 알 수 없는 앱 허용 (최초 1회)
카카오톡이나 내 파일 앱에서 APK를 처음 열 때 *"이 출처 허용"* 팝업이 뜨면 **설정 → 이 출처의 앱 허용**을 한 번만 켜 주세요.

---

## 2. 업데이트할 때마다 지웠다 깔지 않는 법 (고정 서명키 1회 설정 · 복붙 3단계)

안드로이드 앱은 **① 서명 열쇠(Keystore)가 매번 같고**, **② 버전 번호(`versionCode`)가 이전보다 크면** 기존 앱을 지우지 않고 **그대로 덮어쓰기 업데이트**가 됩니다!
러너자이져는 이미 매 빌드마다 `versionCode`가 자동 증가하도록 설정되어 있으므로, 아래 **고정 서명키 4개 시크릿만 딱 1번** 등록해 두면 평생 지웠다 깔 필요가 없습니다.

### 1단계: 내 PC(또는 GitHub Codespaces)에서 개인 서명키 1회 생성
Java(`keytool`)가 설치된 환경이나 GitHub 웹의 **Codespaces 터미널**에서 아래 2줄을 그대로 복사·실행합니다. (비밀번호 `runnergizer2026`은 원하는 값으로 바꿔도 됩니다!)
```bash
keytool -genkeypair -v -keystore runnergizer-release.p12 -storetype PKCS12 -alias runnergizer -keyalg RSA -keysize 2048 -validity 10000 -storepass runnergizer2026 -keypass runnergizer2026 -dname "CN=Runnergizer, OU=Mobile, O=Runnergizer, L=Seoul, ST=Seoul, C=KR"
base64 -w 0 runnergizer-release.p12 > keystore_base64.txt
```
*(Mac에서는 `base64 -i runnergizer-release.p12 | tr -d '\n' > keystore_base64.txt` 실행)*

### 2단계: GitHub 저장소 Secrets에 4개 값 1회 등록
GitHub 저장소 상단 **`Settings → Secrets and variables → Actions → New repository secret`** 에서 아래 4개를 등록합니다:
1. **`RUNNERGIZER_KEYSTORE_BASE64`**: 위에서 만든 `keystore_base64.txt` 안의 문자열 전체
2. **`RUNNERGIZER_KEYSTORE_PASSWORD`**: `runnergizer2026` (설정한 비밀번호)
3. **`RUNNERGIZER_KEY_ALIAS`**: `runnergizer`
4. **`RUNNERGIZER_KEY_PASSWORD`**: `runnergizer2026`

> ⚠️ **보안 주의:** `runnergizer-release.p12`와 `keystore_base64.txt` 파일은 절대 GitHub 코드에 커밋(업로드)하지 말고, Secrets 등록 후 삭제하거나 내 PC 개인 폴더에만 따로 보관하세요!

### 3단계: 끝! 이제부터 평생 정식 Release APK 자동 빌드 & 덮어쓰기 업데이트
- 코드를 푸시하거나 Actions에서 **`Run workflow`** 를 누르면 자동으로 **`Runnergizer-release.apk`** (고정 서명 + 자동 버전 증가)가 생성됩니다!
- 아직 시크릿을 등록하지 않았더라도 빌드가 실패하지 않고 **`Runnergizer-debug.apk`** 로 안전하게 빌드됩니다.

---

## 3. GitHub Pages 딱 1번 켜면 평생 완전 자동 업데이트 (OTA)!

이제부터 새 기능·디자인·대회 일정·신발 DB를 고칠 때마다 **APK를 다시 다운로드해 깔 필요가 없습니다!**
GitHub Pages만 딱 1번 켜 두면, 코드를 푸시할 때 `ota-bundle.zip`이 자동 배포되고 **스마트폰에서 앱을 켜면 백그라운드에서 자동으로 내려받아 적용**됩니다.

### 딱 2단계로 평생 자동 업데이트 켜기
1. **GitHub Pages 켜기 (최초 1회)**
   - GitHub 저장소 상단 **`Settings` → 왼쪽 메뉴 `Pages`** 클릭
   - `Build and deployment`의 **Source**를 **`GitHub Actions`** 로 선택!
2. **끝! 이제부터 완전 자동 업데이트**
   - `www/` 폴더를 수정하고 GitHub에 푸시하면 **`Deploy Automatic OTA Web Bundle`** 작업이 자동으로 `ota-manifest.json`과 `ota-bundle.zip`을 배포합니다.
   - APK 빌드 시 내 GitHub 주소(`https://<내아이디>.github.io/<저장소>/ota-manifest.json`)가 앱 안에 **자동 주입**되므로, 앱에 주소를 따로 입력할 필요조차 없습니다!
   - 앱을 켜면 백그라운드에서 SHA-256 무결성 검사 후 자동 다운로드되며, 화면 상단에 **`⚡ 새 버전 자동 업데이트 완료! [지금 새로고침]`** 배너가 뜹니다. (안 눌러도 다음 실행 시 자동 적용, 오프라인에서도 0.1초 만에 로컬 실행!)

### 1초 JSON 백업/복원 (내 기록 영구 보호)
- 앱 하단 **신발·더보기 → 기기연동 → `💾 앱 데이터 JSON 백업 / 복원`** 카드에서 **`💾 지금 백업 저장`** 을 누르면 내 러닝 기록·신발·목표 대회가 `.json` 파일 1개로 저장됩니다.
- 폰을 바꾸더라도 **`📥 백업 파일 복원`** 한 번이면 모든 기록이 그대로 살아납니다!

---

## 4. 구글 드라이브 없이 삼성헬스 직접 연결하는 법 (헬스 커넥트 1회 허용)

러너자이져 APK에는 Google 공식 **Health Connect(헬스 커넥트) SDK `1.1.0`** 과 Android 14/15/16 필수 `ViewPermissionUsageActivity` 규격이 모두 적용되어 있습니다.

1. **삼성헬스 앱** 열기 → 오른쪽 위 메뉴(⋮) → **설정 → 헬스 커넥트** 켜기
   *(앱 내 `⚙️ 삼성헬스 연동 켜기` 버튼으로 바로 이동 가능!)*
2. 러너자이져 → **신발·더보기 → 기기연동** → 맨 위 초록색 카드 **`💚 삼성헬스 권한 허용 & 직접 연결`** 클릭
3. 공식 헬스 커넥트 권한 창에서 **모두 허용** 선택 → 완료!
4. **가민 · 나이키(NRC) · 스트라바**도 각 앱의 설정에서 **헬스 커넥트(안드로이드)** 또는 **Apple 건강(아이폰)** 연동을 켜면 동일하게 자동 동기화됩니다.

---

## 5. GitHub에서 APK 다운로드 & PC 웹 미리보기

### GitHub 자동 빌드 실행
1. 프로젝트(`c:\은목AI\러너자이져`)를 GitHub `main` 브랜치로 푸시
2. GitHub **`Actions`** 탭 → **`Build Android APK (RUNNERGIZER)`** 완료 확인 (약 2~3분)
3. 하단 **Artifacts**에서 **`Runnergizer-release-apk`** (또는 `Runnergizer-debug-apk`) 다운로드 → 압축 해제 후 스마트폰 설치

### PC 웹 미리보기
```powershell
cd c:\은목AI\러너자이져
python -m http.server 8080 --directory www
```
브라우저에서 **`http://localhost:8080`** 을 열면 바로 미리보기할 수 있습니다.

---

## 6. 추후 아이폰(iOS) 앱으로 확장하기

아이폰은 Mac + Xcode 15 이상 환경에서 `ios/HealthKitBridge.swift`와 `ios/Info.plist`를 연결해 빌드할 수 있습니다:
```bash
npm install
npx cap add ios
npx cap sync ios
npx cap open ios
```
Xcode에서 **HealthKit** Capability를 추가하고 `▶ Run`을 누르면 아이폰에 설치됩니다.
