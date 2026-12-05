# 🏃‍♂️ 러너자이져 (RUNNERGIZER) 프로젝트 정리 메모

> 작성일: 2026-12-05  
> 프로젝트 폴더: `c:\은목AI\러너자이져`  
> 앱 의미: 에너자이져에서 영감을 받은 **"지치지 않는 러너"** 전용 AI 러닝 코치 & SNS 공유 모바일 앱 (Android APK + iOS 확장 구조)

---

## 1. 앱 핵심 컨셉 & 디자인
- **브랜드 컬러**: 스트라바(Strava) 스타일의 강렬한 오렌지(`#FC4C02`) + 깔끔한 다크/라이트 카드 UI, 불필요한 장문 텍스트 제거.
- **마스코트 계승**: 기존 앱의 로딩 충전 화면(0→100% 배터리)과 첫 화면("RUN WITHOUT LIMITS") 및 9종의 마스코트 캐릭터(`www/assets/mascots/`)를 앱 곳곳에 자연스럽게 배치.
- **마스코트 앱 아이콘**: 주황 그라데이션 + 3D 러닝 마스코트 아이콘을 Android(Adaptive Icon + 전 해상도 `mdpi`~`xxxhdpi`), iOS(`AppIcon-1024.png`), 웹 파비콘까지 일괄 적용.
- **UI 정리**: 불필요한 `영감보드` 탭은 화면에서 제거해 하단 탭과 `신발·더보기`(`신발장` / `기기연동`) 구조를 심플하게 유지.

---

## 2. 구현된 6대 핵심 기능

| 기능 | 주요 내용 | 핵심 파일 |
|---|---|---|
| **① 실시간 기기연동 (삼성헬스 직접 연결)** | 구글 드라이브 없이 **안드로이드 헬스 커넥트(Health Connect 1.1.0)**로 삼성헬스 기록(거리·페이스·심박·케이던스·고도·GPS 경로) 직접 연동 + 가민/NRC/스트라바/GPX·TCX·CSV 지원 | `android/.../HealthConnectHelper.kt`, `www/js/modules/sync-engine.js` |
| **② AI 러닝 코치** | 형식적인 멘트 대신 실제 코치처럼 5개 축 100점 채점, 솔직한 장단점 3카드, 1km 구간 페이스 분석, Riegel 기록 예측, 대화형 Q&A 제공 | `www/js/modules/ai-coach.js` |
| **③ 대한민국 1~12월 대회 DB (117개)** | 웹 재검수 반영(부산브릿지마라톤 풀·10K, 부산바다·진주남강·고구려·송도·안동 등 117개 최신화), 목표 대회 설정 및 D-Day 자동 연동 | `www/data/korea-races.json`, `www/js/modules/races-db.js` |
| **④ 신발 마일리지 & 신상 DB (87종)** | 나이키·아식스·아디다스·호카·뉴발란스 등 10개 브랜드 87종 탑재, 러닝 기록 동기화 직후 착용 신발 원터치 선택 모달로 마일리지 자동 누적 | `www/data/shoes-catalog.json`, `www/js/modules/shoe-mileage.js` |
| **⑤ D-Day 주간 훈련 계획** | 목표 대회 남은 일수에 맞춰 6단계 주기화(기초→빌드→피크→테이퍼링→레이스→회복) 자동 설계, 요일 바꾸기·페이스/심박 존 안내 | `www/js/modules/weekly-plan.js` |
| **⑥ SNS 스튜디오 & 위성 코스 릴스** | 마스코트 포즈 포함 4종 SNS 카드(1080×1350) + **위성사진(Esri World Imagery) 위를 달리는 GPS 코스 릴스 영상 녹화(MP4/WebM) & 고화질 PNG 스냅샷** | `www/js/modules/sns-studio.js` |

---

## 3. 위성 코스 릴스 & 위치정보 실전 검수 결과
- **GPS 코스 연동**: 삼성헬스(`HealthConnectHelper.kt` `route` 배열) + GPX 파일 직접 불러오기(`[📂 GPX 불러오기]`) + 현재 위치(`[📍 내 위치]`) 모두 지원, `[0,0]`/`NaN` 불량 좌표 자동 필터링.
- **위성사진 CORS 무결성**: `server.arcgisonline.com`(Esri 위성)과 `basemaps.cartocdn.com`(CartoDB) HTTPS 허용 및 `crossOrigin="anonymous"` 선적용 완료. Headless Chrome 실전 테스트에서 위성사진 LIVE 로드 및 `canvas.toDataURL()` 2.51MB PNG 추출(CORS 에러 0건) 확인.
- **3단계 안전 폴백**: 1차 Esri 위성 → 2차 CartoDB → 3차 자체 위성 지형 캔버스로 오프라인/네트워크 불안정 시에도 멈추지 않음.

---

## 4. 설치·보안·완전 자동 업데이트(OTA) 시스템
- **지웠다 깔기 방지**: `versionCode` 자동 증가(`210 + 빌드번호`) + 고정 서명키 지원으로 APK 덮어쓰기 업데이트 가능.
- **최신 갤럭시(Android 14~16 / One UI) 보안 대응**: 위험 권한(문자/알림 접근 등) 0개, HTTPS 전용(`usesCleartextTraffic=false`), Health Connect 필수 권한 액티비티 등록, 앱 내 JSON 백업/복원 지원.
- **완전 자동 업데이트 (OTA)**:
  - GitHub에 `www/` 코드가 푸시되면 `.github/workflows/deploy-ota.yml`이 자동으로 `ota-bundle.zip` + `ota-manifest.json`(SHA-256 체크섬)을 **GitHub Pages**에 배포.
  - APK 빌드(`.github/workflows/build-apk.yml`) 시 본인 GitHub Pages 주소가 앱에 자동 내장되어 **URL 수동 입력 불필요**.
  - 앱 실행 시 백그라운드에서 자동 다운로드 → SHA-256 검증 → Zip Slip 보안 차단 → 안전한 원자적 교체 → 상단 주황 배너(`⚡ 최신 버전 자동 업데이트 완료! [지금 새로고침]`) 표시. 오프라인 실행 100% 보장 및 오류 시 초기 내장 버전 자동 복구.

---

## 5. APK 생성 및 평생 자동 업데이트 시작 방법 (최초 1회)
1. **GitHub 저장소 연결 & 푸시**: `c:\은목AI\러너자이져` 폴더를 본인 GitHub 저장소(`main` 브랜치)에 푸시.
2. **GitHub Pages 딱 1번 켜기**: GitHub 저장소 → `Settings` → `Pages` → Source를 **`GitHub Actions`**로 선택.
3. **APK 다운로드 및 설치**: GitHub 저장소 → `Actions` 탭 → **`Build Runnergizer Android APK`** 완료 후 Artifacts에서 APK 다운로드 → 휴대폰 설치 (갤럭시 '보안 위험 자동 차단' 안내 시 설치 허용 1회).
4. **이후부터는 끝!**: 화면·대회·신발·AI코치 등 `www/` 수정 후 GitHub에 푸시만 하면 **휴대폰에서 앱을 켤 때 자동으로 최신 버전이 반영**됨.

---

## 6. 로컬 미리보기 & 주요 문서 경로
- 로컬 PC 미리보기 주소: `http://localhost:8080/`
- 빌드·설치·자동업데이트 상세 가이드: `docs/BUILD_APK_IOS_GUIDE.md`
- 최종 품질 검수 리포트 (ALL PASS, 결함 0건): `docs/QA_REPORT.md`
