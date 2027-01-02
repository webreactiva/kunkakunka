// tinyasr behind the interface of Speech.kt. The other side is in Rust: kotlin/engine/src/lib.rs
package com.webreactiva.kunkakunka

import java.io.DataInputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.zip.GZIPInputStream
import kotlinx.serialization.json.Json

internal object Native {
    external fun load(asr: ByteArray, vad: ByteArray, para: ByteArray, lid: ByteArray, threads: Int): Long
    external fun detect(engine: Long, pcm: FloatArray, langs: String): String?
    external fun open(engine: Long, lang: String, beam: Int): Long
    external fun push(file: Long, pcm: FloatArray?): String
    external fun close(file: Long)
    external fun free(engine: Long)
}

/** `read` gives each file of the model as it is in the web, compressed. The library has to be loaded before. */
class Tinyasr(read: (String) -> ByteArray) : Engine {
    private val langs = Contract.model.langs
    private var at = run {
        // The end of a gzip says how much there is inside. Without it, the array grows by copying itself, and a phone with little memory has no room
        fun file(name: String) = read("$name.z").let { z ->
            val size = ByteBuffer.wrap(z, z.size - 4, 4).order(ByteOrder.LITTLE_ENDIAN).getInt()
            ByteArray(size).also { all -> DataInputStream(GZIPInputStream(z.inputStream(), 1 shl 16)).use { it.readFully(all) } }
        }
        Native.load(file("en-es-it-pt.tzf"), file("silero_vad.onnx"), file("tinypar.tpar"), file("tinylid.bin"), THREADS)
    }
    private fun here() = at.also { check(it != 0L) { "the engine is closed" } }

    @Synchronized override fun detect(pcm: FloatArray) = Native.detect(here(), pcm, langs.joinToString(","))?.split(" ")?.let { Heard(it[0], it[1].toDouble()) }
    @Synchronized override fun transcribe(lang: String): Transcription = File(Native.open(here(), lang, BEAM))
    /** What is being transcribed can go on: it keeps what it needs. */
    @Synchronized override fun close() { if (at != 0L) Native.free(at); at = 0 }

    private class File(private var at: Long) : Transcription {
        private fun words(pcm: FloatArray?): List<RawWord> { check(at != 0L) { "this transcription has ended" }; return Json.decodeFromString(Native.push(at, pcm)) }
        @Synchronized override fun push(pcm: FloatArray) = words(pcm)
        @Synchronized override fun finish() = words(null)
        @Synchronized override fun close() { if (at != 0L) Native.close(at); at = 0 }
    }
    private companion object {
        const val BEAM = 4
        val THREADS = Runtime.getRuntime().availableProcessors().coerceIn(1, 4)
    }
}
