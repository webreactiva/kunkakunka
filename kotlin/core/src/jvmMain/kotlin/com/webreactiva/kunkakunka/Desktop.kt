// The engine and the files of a computer.
package com.webreactiva.kunkakunka

import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.file.Files
import java.util.concurrent.ArrayBlockingQueue
import kotlin.concurrent.thread

private val loaded by lazy {
    val (os, arch) = System.getProperty("os.name").lowercase() to System.getProperty("os.arch")
    val system = if ("mac" in os) "mac" else if ("win" in os) "windows" else "linux"
    val folder = "engine/$system-${if (arch in listOf("aarch64", "arm64")) "arm64" else "x64"}"
    val name = System.mapLibraryName("kunkakunka_engine")
    val lib = resource("$folder/$name") ?: error("This copy was not built for this system ($folder).")
    // A library can only be loaded from a file. In Windows it cannot be deleted while it is in use, so the next start does it. One of less than an hour may be of another that is starting
    val dir = Files.createTempDirectory(COPY)
    dir.parent.toFile().listFiles { f -> f.name.startsWith(COPY) && f.lastModified() < System.currentTimeMillis() - 3_600_000 }?.forEach { it.deleteRecursively() }
    try {
        val file = dir.resolve(name)
        lib.use { Files.copy(it, file) }
        System.load(file.toString())
    } finally { dir.toFile().deleteRecursively() }
}
private const val COPY = "kunkakunka-engine"
private fun resource(name: String) = Contract::class.java.classLoader.getResourceAsStream(name)

fun desktopEngine(): Engine { loaded; return Tinyasr { name -> resource("model/$name")!!.use { it.readBytes() } } }

/** An audio that cannot be read, or that has no sound. The message is for a person. */
class BadAudio(message: String) : IOException(message)
class NoFfmpeg : IOException(Contract.says.noFfmpeg)

/** Gives the sound of any audio or video, in pieces, mono at 16 kHz. Interrupting the thread stops it. */
fun decode(path: String, onPcm: (FloatArray) -> Unit) {
    val p = ffmpeg(decodeArgs(path)) ?: throw NoFfmpeg()
    var reader: Thread? = null
    try {
        p.outputStream.close()
        var said = ""
        val listener = thread(isDaemon = true) { try { p.errorStream.bufferedReader().forEachLine { said = (said + it + "\n").takeLast(500) } } catch (_: IOException) {} }
        var any = false
        // Nothing interrupts who waits for ffmpeg, which can be waiting for a disk. So another thread does it, a piece ahead
        val pieces = ArrayBlockingQueue<Result<ByteArray>>(1)
        reader = thread(isDaemon = true) { try { do { val b = runCatching { p.inputStream.readNBytes(PIECE) }; pieces.put(b) } while (b.getOrNull()?.size == PIECE) } catch (_: InterruptedException) {} }
        while (true) {
            val b = pieces.take().getOrThrow()
            if (b.size >= 4) {
                any = true
                onPcm(FloatArray(b.size / 4).also { ByteBuffer.wrap(b).order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer().get(it) })
            }
            if (b.size < PIECE) break
        }
        val code = p.waitFor()
        listener.join(1000)
        // 128 and the number of a signal: something killed it, and what there is would be a cut text. The errors of ffmpeg itself can be above
        if (code in 129..159) throw IOException("ffmpeg was stopped before the end")
        if (code != 0) throw BadAudio(if ("matches no streams" in said) Contract.says.noSound else said.trim().replace(path, "the file").ifEmpty { Contract.says.unreadable })
        if (!any) throw BadAudio(Contract.says.noSound)
    } finally { p.destroyForcibly(); reader?.interrupt() }
}
private const val PIECE = RATE * 4
/** Makes an mp3 of an audio of ours, in `to`. False without ffmpeg, or if it cannot make them. Interrupting the thread stops it. */
fun toMp3(wav: String, to: String): Boolean {
    val p = ffmpeg(listOf("-v", "quiet", "-nostdin", "-y", "-i", "file:$wav", "-c:a", "libmp3lame", "-b:a", "64k", "-f", "mp3", "file:$to"), mix = true) ?: return false
    try { p.inputStream.close(); return p.waitFor() == 0 } finally { p.destroyForcibly() }
}
fun hasFfmpeg() = ffmpeg(listOf("-version"), mix = true)?.run { inputStream.readAllBytes(); waitFor() == 0 } ?: false
/** In a Mac, an app opened from its icon does not see what Homebrew installs, in one of those two places. */
private fun ffmpeg(args: List<String>, mix: Boolean = false): Process? = listOf("ffmpeg", "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg").firstNotNullOfOrNull {
    try { ProcessBuilder(listOf(it) + args).redirectErrorStream(mix).start() } catch (_: IOException) { null }
}
