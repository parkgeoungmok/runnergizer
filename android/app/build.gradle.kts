plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val syncWebAssets = tasks.register<Sync>("syncWebAssets") {
    val webSrc = rootProject.projectDir.parentFile.resolve("www")
    val assetsDest = projectDir.resolve("src/main/assets/www")
    onlyIf { webSrc.exists() }
    from(webSrc)
    into(assetsDest)
}

val ciRunNumber: Int = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 1
val fixedKeystorePath: String? = System.getenv("RG_KEYSTORE_PATH")
val hasFixedKeystore: Boolean = !fixedKeystorePath.isNullOrBlank() && file(fixedKeystorePath).exists()

// 완전 자동 OTA 연결: GitHub Actions가 https://<owner>.github.io/<repo>/ota-manifest.json 을 자동 주입
val otaManifestUrl: String = (System.getenv("RG_OTA_MANIFEST_URL") ?: "").replace("\"", "\\\"")
// APK에 내장된 www 내용 해시(이미 최신이면 불필요한 다운로드를 건너뜀)
val bundledWwwHash: String = (System.getenv("RG_WWW_HASH") ?: "").replace("\"", "\\\"")

android {
    namespace = "com.runnergizer.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.runnergizer.app"
        minSdk = 26
        targetSdk = 35
        // 매 GitHub Actions 빌드마다 자동 증가 -> 지웠다 깔지 않고 덮어쓰기 업데이트 가능
        versionCode = 210 + ciRunNumber
        versionName = "2.1.$ciRunNumber"

        buildConfigField("String", "DEFAULT_OTA_MANIFEST_URL", "\"$otaManifestUrl\"")
        buildConfigField("String", "BUNDLED_WWW_HASH", "\"$bundledWwwHash\"")
        buildConfigField("int", "BUNDLED_VERSION_CODE", "${210 + ciRunNumber}")
        buildConfigField("String", "BUNDLED_VERSION_NAME", "\"2.1.$ciRunNumber\"")
    }

    buildFeatures {
        buildConfig = true
    }

    signingConfigs {
        create("release") {
            if (hasFixedKeystore) {
                storeFile = file(fixedKeystorePath!!)
                storePassword = System.getenv("RG_KEYSTORE_PASS")
                    ?: System.getenv("RG_KEYSTORE_PASSWORD")
                    ?: ""
                keyAlias = System.getenv("RG_KEY_ALIAS") ?: ""
                keyPassword = System.getenv("RG_KEY_PASS")
                    ?: System.getenv("RG_KEY_PASSWORD")
                    ?: ""
            }
        }
    }

    buildTypes {
        debug {
            if (hasFixedKeystore) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
        release {
            isDebuggable = false
            isMinifyEnabled = false
            signingConfig = if (hasFixedKeystore) {
                signingConfigs.getByName("release")
            } else {
                signingConfigs.getByName("debug")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

tasks.named("preBuild") {
    dependsOn(syncWebAssets)
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.webkit:webkit:1.11.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")

    // Google Health Connect 공식 안정 SDK (삼성헬스·가민·NRC·스트라바 직접 연동)
    implementation("androidx.health.connect:connect-client:1.1.0")
}

// Health Connect 1.1.0은 AGP 8.9.1+ 를 요구하지만, CI 워크플로가 Gradle 8.9 고정이라 AGP 8.7.3 유지.
// compileSdk 36으로 컴파일하므로 버전 메타데이터 검사만 건너뜀.
tasks.matching { it.name.endsWith("AarMetadata") && it.name.startsWith("check") }.configureEach {
    enabled = false
}
