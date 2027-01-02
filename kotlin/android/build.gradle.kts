plugins { alias(libs.plugins.android.application) }

val version = Regex("\"version\": \"([^\"]+)\"").find(providers.fileContents(layout.projectDirectory.file("../../package.json")).asText.get())!!.groupValues[1]
val core = rootDir.resolve("core/build")

android {
    namespace = "com.webreactiva.kunkakunka"
    compileSdk { version = release(37) { minorApiLevel = 1 } }
    defaultConfig {
        applicationId = "com.webreactiva.kunkakunka"
        minSdk = 26
        targetSdk = 37
        versionName = version
        versionCode = version.split(".").fold(0) { n, p -> n * 1000 + p.toInt() }
        ndk { abiFilters += listOf("arm64-v8a", "x86_64") }
    }
    // The models are compressed already
    androidResources { noCompress += "z" }
    sourceSets["main"].apply { assets.directories += core.resolve("speech").path; jniLibs.directories += core.resolve("engine-android").path }
}
dependencies { implementation(project(":app")) }
tasks.named("preBuild") { dependsOn(":core:speechModel", ":core:androidEngine") }
