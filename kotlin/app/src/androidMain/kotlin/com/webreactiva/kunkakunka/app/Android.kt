package com.webreactiva.kunkakunka.app

import android.Manifest.permission.POST_NOTIFICATIONS
import android.Manifest.permission.RECORD_AUDIO
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import com.webreactiva.kunkakunka.Engine
import com.webreactiva.kunkakunka.RATE
import com.webreactiva.kunkakunka.Resampler
import com.webreactiva.kunkakunka.Tinyasr
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runInterruptible

class Android(private val context: Context) : Device {
    override val folder: String = context.filesDir.resolve("notes").path
    override fun full() = noSpace(context.filesDir.path)
    override fun engine(): Engine { System.loadLibrary("kunkakunka_engine"); return Tinyasr { name -> context.assets.open("model/$name").use { it.readBytes() } } }

    override suspend fun open(source: Source, to: String) = runInterruptible(Dispatchers.IO) { WavWriter(to).use { decode(context, source.at as Uri, it) } }
    override fun repair(wav: String) = repairWav(wav)
    override fun player(wav: String): Player = FilePlayer(wav)

    override fun record(to: String, hear: Hear): Recorder {
        if (ContextCompat.checkSelfPermission(context, RECORD_AUDIO) != PERMISSION_GRANTED) throw Trouble(Say::micDenied)
        // With it, the system lets the recording go on with the screen locked, or from another app
        val service = Intent(context, RecordingService::class.java)
        ContextCompat.startForegroundService(context, service)
        fun end() { context.stopService(service) }
        val mic = try { Microphone() } catch (e: Exception) { end(); throw Trouble(if (e is SecurityException) Say::micDenied else { { it.t.micMissing } }, e) }
        return WavRecorder(mic, to, hear, ::end)
    }

    @Composable override fun files(onChosen: (List<Source>) -> Unit): () -> Unit {
        val context = LocalContext.current
        val pick = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { all -> if (all.isNotEmpty()) onChosen(all.map { source(context, it) }) }
        return { pick.launch(arrayOf("audio/*", "video/*", "application/ogg")) }
    }
    @Composable override fun microphone(onAnswer: (allowed: Boolean) -> Unit): () -> Unit {
        val answer by rememberUpdatedState(onAnswer)
        val context = LocalContext.current
        // The one of the notifications can be refused: the recording goes on, without its notice
        val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { answer(it[RECORD_AUDIO] ?: (ContextCompat.checkSelfPermission(context, RECORD_AUDIO) == PERMISSION_GRANTED)) }
        return {
            if (ContextCompat.checkSelfPermission(context, RECORD_AUDIO) == PERMISSION_GRANTED) answer(true)
            else ask.launch(listOfNotNull(RECORD_AUDIO, POST_NOTIFICATIONS.takeIf { Build.VERSION.SDK_INT >= 33 }).toTypedArray())
        }
    }
    @Composable override fun Back(enabled: Boolean, onBack: () -> Unit) = BackHandler(enabled, onBack)
}
private operator fun <T> androidx.compose.runtime.State<T>.getValue(a: Any?, b: Any?) = value

fun source(context: Context, uri: Uri): Source {
    val name = try { context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null } } catch (_: Exception) { null }
    return Source(name ?: uri.lastPathSegment.orEmpty().substringAfterLast('/'), uri)
}

/** 16 kHz is one of the rates that every Android has to give. */
private class Microphone : Mic {
    override val rate = RATE
    private val size = maxOf(AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT), rate * 2)
    private val record = AudioRecord(MediaRecorder.AudioSource.MIC, rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, size)
    init {
        if (record.state == AudioRecord.STATE_INITIALIZED) record.startRecording()
        if (record.recordingState != AudioRecord.RECORDSTATE_RECORDING) { record.release(); throw IOException("the microphone did not start") }
    }
    override fun read(to: ShortArray) = record.read(to, 0, to.size)
    override fun close() { record.stop(); record.release() }
}

private class FilePlayer(private val wav: String) : Player {
    private var ready: MediaPlayer? = null
    private fun player() = ready ?: try { MediaPlayer().apply { setDataSource(wav); prepare() }.also { ready = it } } catch (e: IOException) { throw Trouble(Say::noPlayer, e) }
    override val playing get() = ready?.isPlaying == true
    override var position: Double
        get() = (ready?.currentPosition ?: 0) / 1000.0
        set(s) { player().seekTo((s * 1000).toLong(), MediaPlayer.SEEK_CLOSEST) }
    override fun play() { player().start() }
    override fun pause() { if (playing) ready?.pause() }
    override fun close() { ready?.release(); ready = null }
}

/** The sound of any file that the phone can read. Silence where it has none, so the times are those of the video. */
private fun decode(context: Context, uri: Uri, out: WavWriter) {
    val ex = MediaExtractor()
    var codec: MediaCodec? = null
    try {
        try { ex.setDataSource(context, uri, null) } catch (e: IOException) { throw Trouble(Say::format, e) }
        val track = (0 until ex.trackCount).firstOrNull { ex.getTrackFormat(it).getString(MediaFormat.KEY_MIME)!!.startsWith("audio/") } ?: throw Trouble({ it.t.errors.getValue("no-audio") })
        ex.selectTrack(track)
        val input = ex.getTrackFormat(track)
        val c = MediaCodec.createDecoderByType(input.getString(MediaFormat.KEY_MIME)!!).also { codec = it }
        c.configure(input, null, null, 0)
        c.start()
        var format = input
        var resample = Resampler(input.getInteger(MediaFormat.KEY_SAMPLE_RATE))
        var samples = 0L
        fun write(pcm: FloatArray) { out.write(pcm); samples += pcm.size }
        val info = MediaCodec.BufferInfo()
        var all = false
        while (true) {
            if (Thread.interrupted()) throw InterruptedException()
            if (!all) {
                val i = c.dequeueInputBuffer(10_000)
                if (i >= 0) {
                    val n = ex.readSampleData(c.getInputBuffer(i)!!, 0)
                    all = n < 0
                    c.queueInputBuffer(i, 0, maxOf(n, 0), if (all) 0 else ex.sampleTime, if (all) MediaCodec.BUFFER_FLAG_END_OF_STREAM else 0)
                    ex.advance()
                }
            }
            val o = c.dequeueOutputBuffer(info, 10_000)
            if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                val rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
                format = c.outputFormat
                if (format.getInteger(MediaFormat.KEY_SAMPLE_RATE) != rate) { write(resample.flush()); resample = Resampler(format.getInteger(MediaFormat.KEY_SAMPLE_RATE)) }
            }
            if (o < 0) continue
            if (info.size > 0) {
                val late = info.presentationTimeUs * RATE / 1_000_000 - samples
                if (late > RATE / 5) { var left = late; while (left > 0) { val n = minOf(left, RATE.toLong()); write(FloatArray(n.toInt())); left -= n } }
                write(resample.push(mono(c.getOutputBuffer(o)!!.apply { position(info.offset); limit(info.offset + info.size) }, format)))
            }
            c.releaseOutputBuffer(o, false)
            if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) break
        }
        write(resample.flush())
    } catch (e: IllegalStateException) { throw Trouble(Say::format, e) } catch (e: IllegalArgumentException) { throw Trouble(Say::format, e) } finally { codec?.release(); ex.release() }
}
private fun mono(b: java.nio.ByteBuffer, f: MediaFormat): FloatArray {
    val channels = f.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
    b.order(java.nio.ByteOrder.nativeOrder())
    if (f.containsKey(MediaFormat.KEY_PCM_ENCODING) && f.getInteger(MediaFormat.KEY_PCM_ENCODING) == AudioFormat.ENCODING_PCM_FLOAT) {
        val s = b.asFloatBuffer()
        return FloatArray(s.remaining() / channels) { var v = 0f; repeat(channels) { v += s.get() }; v / channels }
    }
    val s = b.asShortBuffer()
    return FloatArray(s.remaining() / channels) { var v = 0f; repeat(channels) { v += s.get() }; v / channels / 32768f }
}
