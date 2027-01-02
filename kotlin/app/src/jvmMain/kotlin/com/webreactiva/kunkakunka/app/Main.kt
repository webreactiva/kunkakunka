// The app on a computer.
package com.webreactiva.kunkakunka.app

import androidx.compose.ui.graphics.painter.BitmapPainter
import androidx.compose.ui.graphics.toComposeImageBitmap
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.application
import androidx.compose.ui.window.rememberWindowState
import java.awt.Color
import java.awt.Dimension
import java.awt.Toolkit
import java.awt.datatransfer.StringSelection
import java.awt.image.BufferedImage
import java.io.File
import java.io.IOException
import java.nio.channels.FileChannel
import java.nio.file.StandardOpenOption
import javax.swing.JOptionPane
import kotlin.system.exitProcess
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.runBlocking

/** Where each system keeps the data of its apps. KUNKAKUNKA_DIR puts it somewhere else. */
private fun folder(): File {
    val (os, home) = System.getProperty("os.name").lowercase() to System.getProperty("user.home")
    System.getenv("KUNKAKUNKA_DIR")?.takeIf { it.isNotBlank() }?.let { return File(it).absoluteFile }
    return when {
        "mac" in os -> File(home, "Library/Application Support/kunkakunka")
        "win" in os -> File(System.getenv("APPDATA") ?: home, "kunkakunka")
        else -> File(System.getenv("XDG_DATA_HOME")?.takeIf { it.isNotBlank() } ?: "$home/.local/share", "kunkakunka")
    }
}

fun main() {
    val dir = folder()
    // Two at once would take each other's recordings for lost ones. The system opens the lock when this ends
    val lock = try { dir.mkdirs(); FileChannel.open(File(dir, ".lock").toPath(), StandardOpenOption.CREATE, StandardOpenOption.WRITE).tryLock() } catch (e: IOException) { null }
    if (lock == null) { JOptionPane.showMessageDialog(null, LOCALES.first().let { if (dir.canWrite()) it.running else it.openingFailed }, "kunkakunka", JOptionPane.INFORMATION_MESSAGE); exitProcess(1) }
    val device = Desktop(dir.path)
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    val store = Store(device, scope)
    val copies = FolderCopies(dir, store, scope)
    application {
        val state = rememberWindowState(size = DpSize(1080.dp, 760.dp))
        Window(onCloseRequest = { runBlocking { store.close(); copies.close() }; exitApplication() }, state, title = "kunkakunka", icon = icon) {
            window.minimumSize = Dimension(360, 560)
            App(store, device, { Toolkit.getDefaultToolkit().systemClipboard.setContents(StringSelection(it), null) }, copies = copies)
        }
    }
    lock.close()
}

private val icon by lazy {
    val k = BufferedImage(384, 384, BufferedImage.TYPE_INT_ARGB)
    val g = k.createGraphics()
    g.color = Color(0xffd21f); g.fillRect(0, 0, 384, 384)
    g.color = Color(0x17160f)
    for ((x, y, w, h) in LOGO) g.fillRect(x - 64, y - 64, w, h)
    BitmapPainter(k.toComposeImageBitmap())
}
