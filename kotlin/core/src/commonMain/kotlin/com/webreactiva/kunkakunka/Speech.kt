// What a speech engine is for the rest, as in src/engine/speech.ts, and how it is used, as in src/engine/transcriber.ts.
package com.webreactiva.kunkakunka

/** One thread at a time. */
interface Engine : AutoCloseable {
    /** The language of some audio, one of the model's. Null when there is no speech. */
    fun detect(pcm: FloatArray): Heard?
    /** A whole audio, from start to end. */
    fun transcribe(lang: String): Transcription
}
data class Heard(val lang: String, val confidence: Double)
/** Audio comes in pieces of any size, mono at 16 kHz. Times are in seconds from the start. */
interface Transcription : AutoCloseable {
    fun push(pcm: FloatArray): List<RawWord>
    fun finish(): List<RawWord>
}

/** Audio in pieces of any size → paragraphs. `lang`: one of the model's, or null to detect it. */
class Transcriber(private val engine: Engine, lang: String?, private val langs: List<String>) : AutoCloseable {
    private var file: Transcription? = lang?.let(engine::transcribe)
    private var paragraphs = emptyList<Paragraph>()
    private val head = mutableListOf<FloatArray>()
    private val wait = mutableListOf<FloatArray>()
    /** Null when it was not clear. */
    var lang: String? = lang
        private set

    fun push(pcm: FloatArray) {
        wait += pcm
        // Half a second at a time: decoders give tiny pieces, and each call into the engine has a cost
        if (wait.sumOf { it.size } >= RATE / 2) flush()
    }
    fun finish(): List<Paragraph> {
        flush()
        words((file ?: guess()).finish())
        return trimEmpty(paragraphs)
    }
    override fun close() { file?.close() }

    private fun flush() {
        if (wait.isEmpty()) return
        val c = concat(wait)
        wait.clear()
        file?.let { return words(it.push(c)) }
        head += c
        if (head.sumOf { it.size } >= HEAD * RATE) guess()
    }
    private fun guess(): Transcription {
        lang = engine.detect(concat(head))?.lang
        val f = engine.transcribe(lang ?: langs.first())
        file = f
        for (c in head) words(f.push(c))
        head.clear()
        return f
    }
    private fun words(raw: List<RawWord>) { if (raw.isNotEmpty()) paragraphs = appendRaw(paragraphs, raw) }

    private companion object {
        /** What is heard to know the language, in seconds. */
        const val HEAD = 60
        fun concat(parts: List<FloatArray>): FloatArray {
            val out = FloatArray(parts.sumOf { it.size })
            var at = 0
            for (p in parts) { p.copyInto(out, at); at += p.size }
            return out
        }
    }
}
