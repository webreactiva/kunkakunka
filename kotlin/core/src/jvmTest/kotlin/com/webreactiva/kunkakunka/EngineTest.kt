package com.webreactiva.kunkakunka

import java.io.ByteArrayOutputStream
import java.util.zip.GZIPOutputStream
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull

class EngineTest {
    private val langs = Contract.model.langs
    private fun Engine.write(lang: String?, pcm: List<FloatArray>) = Transcriber(this, lang, langs).use { t -> pcm.forEach(t::push); t.finish() to t.lang }

    @Test fun `transcribes with the real model`() = desktopEngine().use { engine ->
        val pcm = mutableListOf<FloatArray>().also { decode(System.getProperty("speech"), it::add) }
        val (known, _) = engine.write("en", pcm)
        assertContains(plainText(known), "what your country can do for you")
        val (found, lang) = engine.write(null, pcm)
        assertEquals("en", lang)
        assertEquals(known, found)
        // Longer than what is heard to know the language
        val (long, _) = engine.write(null, List(7) { pcm }.flatten())
        assertEquals(7, Regex("your country can do for you").findAll(plainText(long).replace("\n\n", " ")).count())
        val (nothing, none) = engine.write(null, List(3) { FloatArray(RATE) })
        assertEquals(emptyList(), nothing)
        assertNull(none)
    }

    @Test fun `an error there is an exception here`() {
        val engine = desktopEngine()
        val broken = ByteArrayOutputStream().also { o -> GZIPOutputStream(o).use { it.write(7) } }.toByteArray()
        assertFailsWith<IllegalStateException> { Tinyasr { broken } }
        assertFailsWith<IllegalStateException> { engine.transcribe("xx") }
        val open = engine.transcribe("en")
        engine.close()
        assertFailsWith<IllegalStateException> { engine.transcribe("en") }
        // The one that was open keeps what it needs
        open.push(FloatArray(RATE)); assertEquals(emptyList(), open.finish())
        open.close(); open.close()
        assertFailsWith<IllegalStateException> { open.finish() }
    }
}
