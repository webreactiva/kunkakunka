import java.io.ByteArrayOutputStream
import java.net.URI
import java.security.MessageDigest

plugins {
    alias(libs.plugins.multiplatform)
    alias(libs.plugins.serialization)
    alias(libs.plugins.android.library)
}

/** The files of contract/, and the version of the project, as constants: that way they are the same in every system. */
abstract class ContractTask : DefaultTask() {
    @get:InputDirectory @get:PathSensitive(PathSensitivity.RELATIVE) abstract val from: DirectoryProperty
    @get:InputFile @get:PathSensitive(PathSensitivity.NONE) abstract val pkg: RegularFileProperty
    @get:OutputDirectory abstract val to: DirectoryProperty
    @TaskAction fun write() {
        val version = Regex("\"version\": \"([^\"]+)\"").find(pkg.get().asFile.readText())!!.groupValues[1]
        val files = from.get().asFile.let { d -> listOf(d, d.resolve("texts")) }.flatMap { d -> d.listFiles()!!.filter { it.extension == "json" } }.sortedBy { it.name }
        val consts = files.joinToString("\n") { f ->
            val text = f.readText().replace("\\", "\\\\").replace("\"", "\\\"").replace("$", "\\$").replace("\r", "").replace("\n", "\\n")
            "    const val ${f.nameWithoutExtension.uppercase().replace('-', '_')} = \"$text\""
        }
        to.get().file("ContractFiles.kt").asFile.writeText("// Made by the build from contract/\npackage com.webreactiva.kunkakunka\n\nconst val VERSION = \"$version\"\n\ninternal object ContractFiles {\n$consts\n}\n")
    }
}
tasks.register<ContractTask>("contract") {
    from = rootDir.resolve("../contract"); pkg = rootDir.resolve("../package.json"); to = layout.buildDirectory.dir("contract")
}

/** The models, each checked with its hash. The web downloads the same ones: if it has already, they are taken from there. */
abstract class ModelTask : DefaultTask() {
    @get:InputFile @get:PathSensitive(PathSensitivity.NONE) abstract val manifest: RegularFileProperty
    @get:Internal abstract val web: DirectoryProperty
    @get:OutputDirectory abstract val to: DirectoryProperty
    @TaskAction fun get() {
        val m = groovy.json.JsonSlurper().parse(manifest.get().asFile) as Map<*, *>
        val dir = to.get().dir("model").asFile.apply { mkdirs() }
        val used = mutableSetOf<String>()
        for ((name, v) in (m["files"] as Map<*, *>).filterKeys { !it.toString().endsWith(".wasm") }) {
            val f = v as Map<*, *>
            fun good(b: ByteArray) = MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it) } == f["sha256"]
            // Android opens what ends in .gz by itself, and changes its name
            val out = dir.resolve(name.toString().removeSuffix(".gz") + ".z")
            used += out.name
            if (out.exists() && good(out.readBytes())) continue
            val had = web.get().asFile.resolve("${m["version"]}/$name")
            val bytes = (if (had.exists()) had.readBytes().takeIf(::good) else null) ?: URI("${m["source"]}${f["from"]}").toURL().readBytes()
            check(good(bytes)) { "$name: the hash does not match" }
            out.writeBytes(bytes)
        }
        for (f in dir.listFiles()!!) if (f.name !in used) f.delete()
    }
}
tasks.register<ModelTask>("speechModel") {
    manifest = rootDir.resolve("../contract/asr-assets.json"); web = rootDir.resolve("../public/asr"); to = layout.buildDirectory.dir("speech")
}

/** The engine in Rust, for this computer or for Android. It needs cargo (https://rustup.rs). */
abstract class EngineTask @Inject constructor(private val exec: ExecOperations) : DefaultTask() {
    @get:InputFiles @get:PathSensitive(PathSensitivity.RELATIVE) abstract val sources: ConfigurableFileCollection
    /** Folder → target of Rust. An empty target is this computer. */
    @get:Input abstract val targets: MapProperty<String, String>
    @get:Input @get:Optional abstract val ndk: Property<String>
    @get:Internal abstract val crate: DirectoryProperty
    @get:Internal abstract val work: DirectoryProperty
    @get:OutputDirectory abstract val to: DirectoryProperty
    @TaskAction fun build() {
        for ((folder, asked) in targets.get()) {
            // Always with its name: if not, the settings of cargo can put it in another folder, and the old one would be taken
            val target = asked.ifEmpty { host(folder) }
            exec.exec {
                workingDir = crate.get().asFile
                commandLine(listOf("cargo", "build", "--release", "--locked", "--target-dir", work.get().asFile.path) + listOf("--target", target))
                if (asked.isNotEmpty()) environment("CARGO_TARGET_${target.uppercase().replace('-', '_')}_LINKER", linker(target))
            }
            val made = work.get().asFile.resolve("$target/release")
            val lib = made.listFiles()!!.single { it.nameWithoutExtension.removePrefix("lib") == "kunkakunka_engine" && it.extension in listOf("so", "dylib", "dll") }
            lib.copyTo(to.get().asFile.resolve("$folder/${lib.name}"), overwrite = true)
        }
    }
    private fun host(folder: String): String {
        val said = ByteArrayOutputStream().also { out -> exec.exec { workingDir = crate.get().asFile; commandLine("rustc", "-vV"); standardOutput = out } }.toString()
        return said.lines().first { it.startsWith("host: ") }.removePrefix("host: ").trim().also {
            check(it.startsWith("aarch64") == folder.endsWith("arm64")) { "Java and Rust are for different chips: $folder and $it" }
        }
    }
    private fun linker(target: String): String {
        val bin = File(ndk.orNull ?: error("The NDK of Android is missing: install it with sdkmanager \"ndk;<version>\""), "toolchains/llvm/prebuilt").listFiles()!!.first().resolve("bin")
        return bin.listFiles()!!.first { it.name.startsWith("${target}26-clang") && "++" !in it.name }.path
    }
}
fun EngineTask.common(name: String) {
    crate = rootDir.resolve("engine"); work = layout.buildDirectory.dir("cargo"); to = layout.buildDirectory.dir(name)
    sources.from(rootDir.resolve("engine/src"), rootDir.resolve("engine/Cargo.toml"), rootDir.resolve("engine/Cargo.lock"))
}
val system = System.getProperty("os.name").lowercase().let { if ("mac" in it) "mac" else if ("win" in it) "windows" else "linux" }
val chip = System.getProperty("os.arch").let { if (it in listOf("aarch64", "arm64")) "arm64" else "x64" }
tasks.register<EngineTask>("hostEngine") { common("engine-host"); targets = mapOf("engine/$system-$chip" to "") }
tasks.register<EngineTask>("androidEngine") {
    common("engine-android")
    targets = mapOf("arm64-v8a" to "aarch64-linux-android", "x86_64" to "x86_64-linux-android")
    ndk = providers.environmentVariable("ANDROID_NDK_HOME").orElse(providers.environmentVariable("ANDROID_HOME").map { home ->
        File(home, "ndk").listFiles().orEmpty().maxByOrNull { it.name.substringBefore('.').toIntOrNull() ?: 0 }?.path ?: ""
    }.filter { it.isNotEmpty() })
}

kotlin {
    jvmToolchain(21)
    jvm()
    android {
        namespace = "com.webreactiva.kunkakunka.core"
        compileSdk { version = release(37) { minorApiLevel = 1 } }
        minSdk = 26
    }
    sourceSets {
        commonMain {
            kotlin.srcDir(tasks.named("contract"))
            dependencies {
                api(libs.serialization.json)
                api(libs.coroutines.core)
                api(libs.io.core)
            }
        }
        // What the JVM and Android do the same way: both have java.io and JNI
        val sharedJvm = create("sharedJvm") { dependsOn(commonMain.get()) }
        jvmMain { dependsOn(sharedJvm); resources.srcDir(tasks.named("hostEngine")); resources.srcDir(tasks.named("speechModel")) }
        androidMain { dependsOn(sharedJvm) }
        jvmTest.dependencies { implementation(kotlin("test")) }
    }
}
tasks.named<Test>("jvmTest") {
    val cases = rootDir.resolve("../contract/cases")
    inputs.dir(cases)
    systemProperty("cases", cases.path)
    systemProperty("speech", rootDir.resolve("../e2e/speech.wav").path)
}
