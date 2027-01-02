package com.webreactiva.kunkakunka.app

import androidx.compose.runtime.Composable
import com.webreactiva.kunkakunka.BadAudio
import com.webreactiva.kunkakunka.Contract
import com.webreactiva.kunkakunka.NoFfmpeg
import com.webreactiva.kunkakunka.RATE
import com.webreactiva.kunkakunka.decode
import com.webreactiva.kunkakunka.desktopEngine
import java.awt.FileDialog
import java.awt.Frame
import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import javax.sound.sampled.AudioFormat
import javax.sound.sampled.AudioSystem
import javax.sound.sampled.DataLine
import javax.sound.sampled.LineUnavailableException
import javax.sound.sampled.SourceDataLine
import javax.sound.sampled.TargetDataLine
import kotlin.concurrent.thread
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runInterruptible

class Desktop(override val folder: String) : Device {
    override fun full() = noSpace(folder)
    override fun engine() = desktopEngine()
    override suspend fun open(source: Source, to: String) = runInterruptible(Dispatchers.IO) {
        try { WavWriter(to).use { w -> decode(source.at.toString(), w::write) } }
        catch (e: NoFfmpeg) { throw Trouble(Say::noFfmpeg, e) }
        catch (e: BadAudio) { throw Trouble(if (e.message == Contract.says.noSound) { { it.t.errors.getValue("no-audio") } } else Say::format, e) }
    }
    override fun record(to: String, hear: Hear): Recorder = WavRecorder(microphone(), to, hear)
    override fun repair(wav: String) = repairWav(wav)
    override fun player(wav: String): Player = LinePlayer(File(wav))

    @Composable override fun files(onChosen: (List<Source>) -> Unit): () -> Unit = {
        val d = FileDialog(null as Frame?, "kunkakunka", FileDialog.LOAD).apply { isMultipleMode = true; isVisible = true }
        onChosen(d.files.map { Source(it.name, it.absolutePath) })
    }
    @Composable override fun microphone(onAnswer: (allowed: Boolean) -> Unit): () -> Unit = { onAnswer(true) }
    @Composable override fun Back(enabled: Boolean, onBack: () -> Unit) {}
}

private fun format(rate: Int) = AudioFormat(rate.toFloat(), 16, 1, true, false)

/** At 16 kHz if it can, which is what is kept. Many only give their own rate. */
private fun microphone(): Mic {
    for (rate in listOf(RATE, 48000, 44100)) {
        val info = DataLine.Info(TargetDataLine::class.java, format(rate))
        if (!AudioSystem.isLineSupported(info)) continue
        val line = try { (AudioSystem.getLine(info) as TargetDataLine).apply { open(format(rate), rate); start() } }
            catch (_: LineUnavailableException) { continue } catch (e: SecurityException) { throw Trouble(Say::micDenied, e) }
        return object : Mic {
            override val rate = rate
            private var b = ByteArray(0)
            private var idle = 0
            override fun read(to: ShortArray): Int {
                if (b.size != to.size * 2) b = ByteArray(to.size * 2)
                // Java does not say that a microphone has gone: it waits for ever, or gives nothing. So it is only read when there is something,
                // and after 3 s without any sound, not even silence, it has gone. They are counted, because a clock would also count the sleep of a laptop
                if (line.available() < b.size) { Thread.sleep(10); return if (++idle > 300) -1 else 0 }
                idle = 0
                val n = line.read(b, 0, b.size)
                if (n <= 0) return -1
                ByteBuffer.wrap(b, 0, n).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(to, 0, n / 2)
                return n / 2
            }
            override fun close() { line.stop(); line.close() }
        }
    }
    throw Trouble({ it.t.micMissing })
}

/** Plays a WAV of ours from the file: an hour of sound is never in memory. */
private class LinePlayer(private val file: File) : Player {
    private val size = (file.length() - WAV_HEADER).coerceAtLeast(0) / 2
    /** In samples. */
    @Volatile private var at = 0L
    /** The one that plays. Each has its own, so an old one that is ending does not move the new one. */
    @Volatile private var turn: Any? = null
    override val playing get() = turn != null
    override var position: Double
        get() = at.toDouble() / RATE
        set(s) { val again = playing; pause(); at = (s * RATE).toLong().coerceIn(0, size); if (again) play() }

    override fun play() {
        if (playing || size == 0L) return
        if (at >= size) at = 0
        val line = try { (AudioSystem.getLine(DataLine.Info(SourceDataLine::class.java, format(RATE))) as SourceDataLine).apply { open(format(RATE), RATE / 2) } }
            catch (e: LineUnavailableException) { throw Trouble(Say::noPlayer, e) } catch (e: IllegalArgumentException) { throw Trouble(Say::noPlayer, e) }
        val mine = Any()
        turn = mine
        thread(name = "player", isDaemon = true) {
            try {
                RandomAccessFile(file, "r").use { f ->
                    line.start()
                    val from = at
                    f.seek(WAV_HEADER + from * 2)
                    val b = ByteArray(RATE / 10)
                    while (turn === mine) {
                        val n = f.read(b) and 1.inv()
                        if (n <= 0) { line.drain(); break }
                        line.write(b, 0, n)
                        // What has been heard, and not what has been given to it
                        if (turn === mine) at = (from + line.longFramePosition).coerceAtMost(size)
                    }
                    if (turn === mine) at = size
                    line.stop()
                }
            } catch (e: Exception) { e.printStackTrace() } finally { line.close(); if (turn === mine) turn = null }
        }
    }
    override fun pause() { turn = null }
    override fun close() = pause()
}
