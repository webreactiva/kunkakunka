plugins { alias(libs.plugins.jvm); application }
kotlin { jvmToolchain(21) }
dependencies {
    implementation(project(":core"))
    implementation(libs.mcp.server)
    // Its log would go to the standard output, where the protocol goes
    runtimeOnly(libs.slf4j.nop)
}
application {
    applicationName = "kunkakunka-mcp"
    mainClass = "com.webreactiva.kunkakunka.mcp.MainKt"
    // The model goes through the memory of Java, and does not fit in 128 MB. Without a limit, after 50 files this kept 1 GB; with the two there are, 440 MB
    applicationDefaultJvmArgs = listOf("--enable-native-access=ALL-UNNAMED", "-Xmx256m")
}
// Clients start it without the language of the system, and then, on Linux, Java cannot open «reunión.wav». No option of Java changes that
tasks.startScripts {
    doLast {
        val run = "exec \"\$JAVACMD\""
        val script = unixScript.readText()
        check(run in script) { "the start script of Gradle has changed" }
        unixScript.writeText(script.replace(run, "[ \"\$(uname)\" = Linux ] && export LC_ALL=C.UTF-8 MALLOC_ARENA_MAX=2\n$run"))
    }
}
