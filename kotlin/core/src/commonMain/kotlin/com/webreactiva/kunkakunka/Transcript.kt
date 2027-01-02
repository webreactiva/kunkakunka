// The transcript, as in shared/transcript.ts: the same names, and the same cases (contract/cases/transcript.json).
package com.webreactiva.kunkakunka

import kotlin.math.abs
import kotlin.math.floor
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonEncoder
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive

/** A word with its place in the audio, in seconds. In JSON, `[text, start, end]`. */
@Serializable(WordSerializer::class)
data class Word(val text: String, val start: Double, val end: Double)
typealias Paragraph = List<Word>

/** What a speech engine returns. `join`: it goes on the word before, without a space. A blank text ends the paragraph. */
@Serializable
data class RawWord(val text: String, val start: Double, val end: Double, val join: Boolean = false)

object WordSerializer : KSerializer<Word> {
    override val descriptor: SerialDescriptor = ListSerializer(JsonPrimitive.serializer()).descriptor
    override fun serialize(encoder: Encoder, value: Word) = (encoder as JsonEncoder).encodeJsonElement(buildJsonArray {
        add(JsonPrimitive(value.text)); add(JsonPrimitive(value.start)); add(JsonPrimitive(value.end))
    })
    override fun deserialize(decoder: Decoder): Word {
        val (text, start, end) = (decoder as JsonDecoder).decodeJsonElement().jsonArray.map { it.jsonPrimitive }
        require(text.isString) { "a word starts with its text" }
        return Word(text.content, start.double, end.double)
    }
}

fun paragraphText(p: Paragraph) = p.joinToString(" ") { it.text }
fun plainText(ps: List<Paragraph>) = ps.joinToString("\n\n", transform = ::paragraphText)

/** Each paragraph with the time it starts. */
fun toTimed(ps: List<Paragraph>) = ps.joinToString("\n\n") { "[${hms(it.first().start)}] ${paragraphText(it)}" }
/** 00:00:00 */
fun hms(s: Double): String = floor(s).toLong().let { "${pad(it / 3600)}:${pad(it / 60 % 60)}:${pad(it % 60)}" }

/** Adds a piece of an engine's output to the paragraphs (the last one may still be open). */
fun appendRaw(ps: List<Paragraph>, words: List<RawWord>): List<Paragraph> {
    val out = ps.mapTo(mutableListOf()) { it.toMutableList() }.ifEmpty { mutableListOf(mutableListOf()) }
    for (w in words) {
        val text = w.text.trim(::blank)
        val last = out.last()
        if (text.isEmpty()) { if (last.isNotEmpty()) out += mutableListOf<Word>(); continue }
        val prev = last.lastOrNull()
        if (w.join && prev != null) last[last.lastIndex] = Word(prev.text + text, prev.start, round(w.end))
        else last += Word(text, round(w.start), round(w.end))
    }
    return out
}
fun trimEmpty(ps: List<Paragraph>) = ps.filter { it.isNotEmpty() }
private fun blank(c: Char) = c.isWhitespace() || c == '\uFEFF'
private fun round(s: Double) = floor(s * 100 + 0.5) / 100

private fun pad(n: Long, length: Int = 2) = n.toString().padStart(length, '0')
private fun stamp(s: Double): String {
    val ms = floor(s * 1000 + 0.5).toLong()
    return "${pad(ms / 3_600_000)}:${pad(ms / 60_000 % 60)}:${pad(ms / 1000 % 60)},${pad(ms % 1000, 3)}"
}

/** Subtitles: up to two lines of 42 characters and 6 seconds, cut at the end of a sentence when there is one. */
fun toSrt(ps: List<Paragraph>): String {
    val cues = mutableListOf<List<Word>>()
    for (p in ps) {
        var cue = mutableListOf<Word>()
        for (w in p) {
            val chars = cue.sumOf { it.text.length + 1 } + w.text.length
            if (cue.isNotEmpty() && (chars > 84 || w.end - cue.first().start > 6)) { cues += cue; cue = mutableListOf() }
            cue += w
            if (w.text.last() in ".?!…") { cues += cue; cue = mutableListOf() }
        }
        if (cue.isNotEmpty()) cues += cue
    }
    return cues.withIndex().joinToString("\n") { (i, c) -> "${i + 1}\n${stamp(c.first().start)} --> ${stamp(c.last().end)}\n${twoLines(paragraphText(c))}\n" }
}

private fun twoLines(s: String): String {
    if (s.length <= 42) return s
    val best = s.indices.filter { it > 0 && s[it] == ' ' }.minByOrNull { abs(it - s.length / 2.0) } ?: return s
    return "${s.take(best)}\n${s.drop(best + 1)}"
}
