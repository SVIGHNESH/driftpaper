import java.util.Properties

plugins {
    id("com.android.application")
}

// DRIFTPAPER_SIGNING names a file outside the repository that describes the release key.
// Without it, release builds come out unsigned.
val signing = providers.environmentVariable("DRIFTPAPER_SIGNING").orNull?.let(::file)

android {
    namespace = "io.github.svighnesh.driftpaper"
    compileSdk = 36

    defaultConfig {
        applicationId = "io.github.svighnesh.driftpaper"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"
    }

    signingConfigs {
        if (signing != null) {
            create("release") {
                val key = Properties().apply { signing.inputStream().use(::load) }
                storeFile = signing.resolveSibling(key.getProperty("storeFile"))
                storePassword = key.getProperty("storePassword")
                keyAlias = key.getProperty("keyAlias")
                keyPassword = key.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.findByName("release")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("androidx.webkit:webkit:1.13.0")
}

// The editor is the same web app the desktop uses, built by `pnpm build:android-web`.
tasks.named("preBuild") {
    val editor = layout.projectDirectory.file("src/main/assets/web/index.html").asFile
    doFirst {
        check(editor.exists()) { "The editor is missing. Run `pnpm build:android-web` in the project root first." }
    }
}
