import org.jetbrains.compose.desktop.application.dsl.TargetFormat

plugins {
    alias(libs.plugins.multiplatform)
    alias(libs.plugins.android.library)
    alias(libs.plugins.compose)
    alias(libs.plugins.compose.compiler)
    alias(libs.plugins.serialization)
}

kotlin {
    jvmToolchain(21)
    jvm()
    android {
        namespace = "com.webreactiva.kunkakunka.app"
        compileSdk { version = release(37) { minorApiLevel = 1 } }
        minSdk = 26
        androidResources { enable = true }
    }
    sourceSets {
        commonMain.dependencies {
            api(project(":core"))
            api(libs.compose.foundation)
            implementation(libs.compose.resources)
        }
        val sharedJvm = create("sharedJvm") { dependsOn(commonMain.get()) }
        jvmMain { dependsOn(sharedJvm) }
        androidMain { dependsOn(sharedJvm) }
        jvmMain.dependencies { implementation(libs.coroutines.swing) }
        androidMain.dependencies { implementation(libs.activity.compose); implementation(libs.androidx.core); implementation(libs.coroutines.android) }
        jvmTest.dependencies { implementation(kotlin("test")); implementation(libs.compose.ui.test) }
    }
}
compose.resources { packageOfResClass = "com.webreactiva.kunkakunka.app.resources" }

compose.desktop.application {
    mainClass = "com.webreactiva.kunkakunka.app.MainKt"
    jvmArgs += "--enable-native-access=ALL-UNNAMED"
    nativeDistributions {
        targetFormats(TargetFormat.Dmg, TargetFormat.Msi, TargetFormat.Deb)
        packageName = "kunkakunka"
        // The installers of macOS do not take a version that starts with 0
        packageVersion = "1.0.0"
        description = "Voice notes, transcribed on your device"
        licenseFile = rootDir.resolve("../LICENSE")
        macOS { bundleID = "com.webreactiva.kunkakunka"; infoPlist { extraKeysRawXml = "<key>NSMicrophoneUsageDescription</key><string>To record your voice notes. They do not leave this computer.</string>" } }
    }
}
tasks.withType<Test>().configureEach {
    // Without it, Java cannot write names with accents where the system has no language, as in a container
    environment("LC_ALL", "C.UTF-8")
    systemProperty("speech", rootDir.resolve("../e2e/speech.wav").path)
    systemProperty("shots", layout.buildDirectory.dir("shots").get().asFile.path)
}
