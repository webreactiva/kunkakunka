// The engine and the files of a computer.
package com.webreactiva.kunkakunka

import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import kotlin.concurrent.thread

private val loaded by lazy {
    val (os, arch) = System.getProperty("os.name").lowercase() to System.getProperty("os.arch")
    val system = if ("mac" in os) "mac" else if ("win" in os) "windows" else "linux"
    val folder = "engine/$system-${if (arch in listOf("aarch64", "arm64")) "arm64" else "x64"}"
    val name = System.mapLibraryName("kunkakunka_engine")
    val lib = resource("$folder/$name") ?: error("This copy was not built for this system ($folder).")
    // A library can only be loaded from a file. In Windows it cannot be deleted while it is in use: the next start of the system does it
    val dir = Files.createTempDirectory("kunkakunka-engine")
    val file = dir.resolve(name)
    lib.use { Files.copy(it, file, StandardCopyOption.REPLACE_EXISTING) }
    System.load(file.toString())
    Files.deleteIfExists(file.takeIf { system != "windows" } ?: dir.resolve("none")); if (system != "windows") Files.deleteIfExists(dir)
}
private fun resource(name: String) = Contract::class.java.classLoader.getResourceAsStream(name)

fun desktopEngine(): Engine { loaded; return Tinyasr { name -> resource("model/$name")!!.use { it.readBytes() } } }

/** An audio that cannot be read, or that has no sound. The message is for a person. */
class BadAudio(message: String) : IOException(message)
class NoFfmpeg : IOException(Contract.says.noFfmpeg)

/** Gives the sound of any audio or video, in pieces, mono at 16 kHz. Interrupting the thread stops it. */
fun decode(path: String, onPcm: (FloatArray) -> Unit) {
    val p = try { ProcessBuilder(listOf("ffmpeg") + decodeArgs(path)).start() } catch (_: IOException) { throw NoFfmpeg() }
    try {
        p.outputStream.close()
        var said = ""
        val listener = thread(isDaemon = true) { try { p.errorStream.bufferedReader().forEachLine { said = (said + it + "\n").takeLast(500) } } catch (_: IOException) {} }
        var any = false
        val sound = p.inputStream
        while (true) {
            val b = sound.readNBytes(PIECE)
            if (b.size >= 4) {
                any = true
                onPcm(FloatArray(b.size / 4).also { ByteBuffer.wrap(b).order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer().get(it) })
            }
            if (Thread.interrupted()) throw InterruptedException()
            if (b.size < PIECE) break
        }
        val code = p.waitFor()
        listener.join(1000)
        // 128 and the number of a signal: something killed it, and what there is would be a cut text. The errors of ffmpeg itself can be above
        if (code in 129..159) throw IOException("ffmpeg was stopped before the end")
        if (code != 0) throw BadAudio(if ("matches no streams" in said) Contract.says.noSound else said.trim().replace(path, "the file").ifEmpty { Contract.says.unreadable })
        if (!any) throw BadAudio(Contract.says.noSound)
    } finally { p.destroyForcibly() }
}
private const val PIECE = RATE * 4
fun hasFfmpeg() = try { ProcessBuilder("ffmpeg", "-version").redirectErrorStream(true).start().run { inputStream.readAllBytes(); waitFor() == 0 } } catch (_: IOException) { false }
