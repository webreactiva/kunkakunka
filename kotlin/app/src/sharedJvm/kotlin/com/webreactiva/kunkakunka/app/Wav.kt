// WAV, mono, 16 kHz and 16 bits: it can be written as it comes, and after a cut only its sizes are wrong.
package com.webreactiva.kunkakunka.app

import com.webreactiva.kunkakunka.RATE
import com.webreactiva.kunkakunka.Resampler
import java.io.File
import java.io.IOException
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.text.DateFormat
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.concurrent.thread

const val WAV_HEADER = 44

class WavWriter(path: String) : AutoCloseable {
    private val f = RandomAccessFile(path, "rw").apply { setLength(0); write(header(0)) }
    fun write(pcm: FloatArray) {
        val b = ByteBuffer.allocate(pcm.size * 2).order(ByteOrder.LITTLE_ENDIAN)
        for (v in pcm) b.putShort((v * 32768).toInt().coerceIn(-32768, 32767).toShort())
        f.write(b.array())
    }
    override fun close() { f.use { it.seek(0); it.write(header(it.length() - WAV_HEADER)) } }
}
fun repairWav(path: String) { if (File(path).length() > WAV_HEADER) RandomAccessFile(path, "rw").use { it.write(header(it.length() - WAV_HEADER)) } }

private fun header(bytes: Long) = ByteBuffer.allocate(WAV_HEADER).order(ByteOrder.LITTLE_ENDIAN).apply {
    put("RIFF".toByteArray()); putInt((bytes + 36).toInt()); put("WAVEfmt ".toByteArray()); putInt(16); putShort(1); putShort(1)
    putInt(RATE); putInt(RATE * 2); putShort(2); putShort(16); put("data".toByteArray()); putInt(bytes.toInt())
}.array()

/** Five minutes of sound would not fit. */
fun noSpace(folder: String) = File(folder).usableSpace < 10_000_000

/** A microphone that is open. */
interface Mic : AutoCloseable {
    val rate: Int
    /** How many samples there are in `to`. Below zero, it has gone. */
    fun read(to: ShortArray): Int
}

class WavRecorder(private val mic: Mic, to: String, private val hear: Hear, private val onEnd: () -> Unit = {}) : Recorder {
    @Volatile override var paused = false
    @Volatile private var on = true
    private val out = try { WavWriter(to) } catch (e: IOException) { mic.close(); onEnd(); throw Trouble(Say::noRoom, e) }
    private val work = thread(name = "recorder", priority = Thread.MAX_PRIORITY) {
        var why: Trouble? = null
        try {
            val resample = Resampler(mic.rate)
            val b = ShortArray(mic.rate / 20)
            fun keep(pcm: FloatArray) { out.write(pcm); hear.pcm(pcm) }
            while (on) {
                val n = mic.read(b)
                if (n < 0) { why = Trouble({ it.t.micMissing }); break }
                if (n > 0 && !paused) keep(resample.push(FloatArray(n) { b[it] / 32768f }))
            }
            keep(resample.flush())
        } catch (e: IOException) { why = Trouble(Say::noRoom, e) } finally {
            try { out.close() } catch (e: IOException) { e.printStackTrace() }
            mic.close()
            onEnd()
        }
        if (on) why?.let(hear::cut)
    }
    override fun stop() { on = false; if (Thread.currentThread() != work) work.join() }
}

actual fun langName(code: String, locale: String): String = Locale.forLanguageTag(locale).let { l -> Locale.forLanguageTag(code).getDisplayLanguage(l).replaceFirstChar { it.titlecase(l) } }
actual fun day(ms: Long, locale: String): String {
    val l = Locale.forLanguageTag(locale)
    val (then, now) = Calendar.getInstance().apply { timeInMillis = ms } to Calendar.getInstance()
    val sameYear = then[Calendar.YEAR] == now[Calendar.YEAR]
    if (sameYear && then[Calendar.DAY_OF_YEAR] == now[Calendar.DAY_OF_YEAR]) return DateFormat.getTimeInstance(DateFormat.SHORT, l).format(Date(ms))
    return if (sameYear) SimpleDateFormat("d MMM", l).format(Date(ms)) else DateFormat.getDateInstance(DateFormat.MEDIUM, l).format(Date(ms))
}
