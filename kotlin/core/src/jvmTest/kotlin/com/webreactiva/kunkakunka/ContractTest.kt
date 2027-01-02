// The cases of contract/cases, which the web runs too: tests/contract.test.ts
package com.webreactiva.kunkakunka

import java.io.File
import kotlin.math.PI
import kotlin.math.sin
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.encodeToJsonElement

private fun cases(name: String) = File(System.getProperty("cases"), name).readText()

class ContractTest {
    @Serializable private class Written(val name: String, val fn: String, val `in`: JsonArray, val out: JsonElement)
    @Test fun `writes as the web`() {
        for (c in Json.decodeFromString<List<Written>>(cases("transcript.json"))) {
            val ps = Json.decodeFromJsonElement<List<Paragraph>>(c.`in`[0])
            val out = when (c.fn) {
                "append" -> Json.encodeToJsonElement(trimEmpty(appendRaw(ps, Json.decodeFromJsonElement(c.`in`[1]))))
                "text" -> JsonPrimitive(plainText(ps))
                "timed" -> JsonPrimitive(toTimed(ps))
                "srt" -> JsonPrimitive(toSrt(ps))
                else -> error("There is nothing here for ${c.fn}")
            }
            assertEquals(numbers(c.out), numbers(out), c.name)
        }
    }

    @Serializable private class Sounds(val about: String, val cases: List<Sound>)
    @Serializable private class Sound(val name: String, val fn: String, val rate: Int, val samples: Int, val piece: Int, val length: Int = 0, val every: Int = 1, val out: List<Double>)
    @Test fun `hears as the web`() {
        for (c in Json.decodeFromString<Sounds>(cases("sound.json")).cases) {
            val pcm = FloatArray(c.samples) { (sin(2 * PI * 440 * it / c.rate) * (it % c.rate) / c.rate).toFloat() }
            val pieces = (pcm.indices step c.piece).map { pcm.copyOfRange(it, minOf(it + c.piece, pcm.size)) }
            if (c.fn == "peaks") { assertEquals(c.out.map { it.toInt() }, PeakMeter().apply { pieces.forEach(::push) }.result(), c.name); continue }
            val r = Resampler(c.rate)
            val out = pieces.flatMap { r.push(it).asList() } + r.flush().asList()
            assertEquals(c.length, out.size, c.name)
            c.out.forEachIndexed { i, v -> assertEquals(v, out[i * c.every].toDouble(), 5e-5, "${c.name}, $i") }
        }
    }

    @Test fun `a note is the same there and back`() {
        val notes = Json.parseToJsonElement(cases("note.json"))
        assertEquals(numbers(notes), numbers(Json.encodeToJsonElement(Json.decodeFromJsonElement<List<NoteData>>(notes))))
    }
    /** 3 and 3.0 are the same number, but not the same JSON. */
    private fun numbers(e: JsonElement): Any? = when (e) {
        is JsonArray -> e.map(::numbers)
        is JsonObject -> e.mapValues { numbers(it.value) }
        is JsonPrimitive -> if (e.isString) e.content else e.doubleOrNull ?: e.content
    }

    @Test fun `knows all of the contract`() {
        assertEquals(listOf("en", "es", "it", "pt"), Contract.texts.keys.toList())
        assertEquals(1, Contract.texts.values.map { it.errors.keys }.distinct().size)
        assertEquals(4, Contract.look.cell)
        assertTrue(Contract.tools.isNotEmpty() && Contract.ffmpeg.args.any { "{path}" in it } && VERSION.isNotEmpty())
    }
}
