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
    applicationDefaultJvmArgs = listOf("--enable-native-access=ALL-UNNAMED")
}
