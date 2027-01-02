package com.webreactiva.kunkakunka.app

import com.webreactiva.kunkakunka.NoteData
import com.webreactiva.kunkakunka.RATE
import com.webreactiva.kunkakunka.decode
import com.webreactiva.kunkakunka.plainText
import java.io.File
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json

val SPEECH: String = System.getProperty("speech")
val speech by lazy { mutableListOf<Float>().also { all -> decode(SPEECH) { all += it.asList() } }.toFloatArray() }

/** A computer whose microphone says what is in e2e/speech.wav, ten times faster. Then, silence, or `after`. */
class Fake(folder: String, private val rate: Int = 48000, private val after: () -> Int = { Thread.sleep(5); 0 }) : Device by Desktop(folder) {
    @Volatile var heard = false
    override fun record(to: String, hear: Hear): Recorder = WavRecorder(object : Mic {
        override val rate = this@Fake.rate
        var at = 0
        override fun read(to: ShortArray): Int {
            val k = rate / RATE
            if (at / k >= speech.size) { heard = true; return after() }
            Thread.sleep(5)
            var n = 0
            while (n < to.size && at / k < speech.size) { to[n++] = (speech[at / k] * 32767).toInt().toShort(); at++ }
            return n
        }
        override fun close() {}
    }, to, hear)
}

class StoreTest {
    private val dir: File = Files.createTempDirectory("kunkakunka-test").toFile()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    @AfterTest fun clean() { scope.cancel(); dir.deleteRecursively() }

    private fun <T> waiting(f: suspend () -> T): T = runBlocking { withTimeout(30_000) { f() } }
    private fun Store.ready() = also { s -> waiting { s.notes.first { it != null } } }
    private fun Store.written(n: Int = 1) = waiting { notes.first { all -> all!!.size == n && all.all { it.data.paragraphs != null } }!!.also { work.first { it.isEmpty() } } }
    private fun wait(f: () -> Boolean) { val end = System.nanoTime() + 20_000_000_000; while (!f()) { assertTrue(System.nanoTime() < end, "it took too long"); Thread.sleep(10) } }
    private val files get() = dir.list()!!.map { it.substringAfterLast('.') }.sorted()

    @Test fun `records, transcribes and keeps it`() {
        val device = Fake(dir.path)
        val store = Store(device, scope).ready()
        store.record()
        wait { device.heard }
        assertTrue(store.recording.value!!.levels.any { it > -30 })
        store.finish()
        val note = store.written().single()
        assertContains(plainText(note.data.paragraphs!!), "what your country can do for you")
        assertEquals("en", note.data.lang)
        assertEquals(11.0, note.data.duration, 0.1)
        assertEquals(note.id, store.chosen.value)
        store.rename(note.id, "Un título"); wait { dir.resolve("${note.id}.json").readText().contains("Un título") }
        // Another start finds the same
        assertEquals(store.notes.value, Store(Desktop(dir.path), scope).ready().notes.value)
        assertEquals(listOf("json", "wav"), files)
        store.delete(note.id)
        wait { files.isEmpty() && store.notes.value!!.isEmpty() }
    }

    @Test fun `what was being recorded when it was closed comes back`() {
        // As it stays when the app is killed: the sizes of the header were never written
        WavWriter(dir.resolve("1767312000000-00000001.wav").path).apply { write(speech) }
        WavWriter(dir.resolve("1767312000001-00000002.wav").path)
        dir.resolve("1767312000002-00000003.opening").writeText("half")
        val store = Store(Desktop(dir.path), scope)
        waiting { store.message.first { it != null } }
        val n = store.notes.value!!.single().data
        assertEquals(1767312000000, n.createdAt); assertEquals(speech.size.toDouble() / RATE, n.duration, 0.01)
        assertEquals(listOf("json", "wav"), files)
        // And any other program can read it
        var samples = 0; decode(dir.listFiles()!!.single { it.extension == "wav" }.path) { samples += it.size }
        assertEquals(speech.size, samples)
    }

    @Test fun `a discarded or empty recording leaves nothing`() {
        val store = Store(Fake(dir.path), scope).ready()
        store.record(); store.discard(); wait { store.recording.value == null && files.isEmpty() }
        store.record(); store.finish(); wait { store.message.value != null }
        assertEquals(LOCALES[0].t.tooShort, store.message.value!!(LOCALES[0]))
        assertEquals(emptyList(), files)
    }

    @Test fun `if the microphone goes, what there was is kept`() {
        val store = Store(Fake(dir.path) { -1 }, scope).ready()
        store.record()
        assertEquals(11.0, store.written().single().data.duration, 0.1)
    }

    @Test fun `closing it keeps the recording and the last title`() {
        val device = Fake(dir.path)
        val store = Store(device, scope).ready()
        store.record(); wait { device.heard }; store.finish()
        val id = store.written().single().id
        device.heard = false
        store.record(); wait { device.heard }
        store.rename(id, "the last title")
        waiting { store.close() }
        scope.cancel()
        val again = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        val notes = Store(Desktop(dir.path), again).ready().notes.value!!
        again.cancel()
        assertEquals(listOf("", "the last title"), notes.map { it.data.title })
        assertEquals(11.0, notes[0].data.duration, 0.1)
    }

    @Test fun `a note with an empty file is made again from its audio`() {
        WavWriter(dir.resolve("1767312000000-00000001.wav").path).use { it.write(speech) }
        dir.resolve("1767312000000-00000001.json").writeText("")
        val store = Store(Desktop(dir.path), scope)
        waiting { store.message.first { it != null } }
        assertEquals(11.0, store.notes.value!!.single().data.duration, 0.1)
    }

    @Test fun `opens files, one behind the other, and says which cannot be`() {
        val store = Store(Desktop(dir.path), scope).ready()
        store.open(List(2) { Source("charla.final.wav", SPEECH) })
        val two = store.written(2)
        assertEquals(listOf("charla.final"), two.map { it.data.title }.distinct())
        val bad = File.createTempFile("kunka", ".mp3").apply { writeText("no sound here"); deleteOnExit() }
        store.open(listOf(Source(bad.name, bad.path)))
        waiting { store.message.first { it != null } }
        assertEquals(LOCALES[0].format, store.message.value!!(LOCALES[0]))
        wait { store.opening.value == 0 }
        assertEquals(listOf("json", "json", "wav", "wav"), files)
    }

    @Test fun `a note that cannot be read is not deleted`() {
        dir.resolve("1767312000000-00000001.json").writeText("{")
        dir.resolve("1767312000000-00000001.wav").writeBytes(ByteArray(100_000))
        dir.resolve("1767312000000-00000002.json").writeText(Json.encodeToString(NoteData("otra", 1, 1, 1.0, null, emptyList(), null)))
        val store = Store(Desktop(dir.path), scope).ready()
        assertEquals("otra", store.notes.value!!.single().data.title)
        Thread.sleep(200)
        assertEquals(3, files.size)
    }

    private fun old(n: Int, words: Int = 3) = repeat(n) { i ->
        val p = List(words) { com.webreactiva.kunkakunka.Word("word", it.toDouble(), it + 0.5) }
        dir.resolve("17000000000${10 + i}-0000000a.json").writeText(Json.encodeToString(NoteData("old $i", 1700000000010L + i, 1, words.toDouble(), "en", emptyList(), listOf(p))))
    }

    @Test fun `a recording that cannot be recovered does not hide the notes`() {
        old(3)
        dir.resolve("1767312000000-00000009.wav").mkdir()
        val store = Store(Desktop(dir.path), scope).ready()
        waiting { store.message.first { it != null } }
        assertEquals(3, store.notes.value!!.size)
    }

    @Test fun `a file that arrives while the notes are being read is not lost`() {
        old(40, 8000)
        repeat(4) { i ->
            val store = Store(Desktop(dir.path), scope)
            store.open(listOf(Source("shared $i.wav", SPEECH)))
            waiting { store.notes.first { all -> all.orEmpty().any { it.data.title == "shared $i" && it.data.paragraphs != null } } }
            assertEquals(41 + i, store.notes.value!!.size)
        }
    }

    @Test fun `an engine that does not load is said`() {
        val store = Store(object : Device by Desktop(dir.path) { override fun engine() = throw UnsatisfiedLinkError("no engine") }, scope).ready()
        store.open(listOf(Source("a.wav", SPEECH)))
        waiting { store.message.first { it != null } }
        waiting { store.work.first { it.isEmpty() } }
    }

    @Test fun `the audio of others is not touched`() {
        val mine = dir.resolve("song.wav").apply { writeBytes(File(SPEECH).readBytes().copyOf(9000)) }
        val before = mine.readBytes()
        assertEquals(emptyList(), Store(Desktop(dir.path), scope).ready().notes.value)
        Thread.sleep(300)
        assertTrue(before.contentEquals(mine.readBytes()))
    }

    @Test fun `what cannot be written is said`() {
        val store = Store(Desktop(dir.path), scope).ready()
        store.open(listOf(Source("a.wav", SPEECH)))
        val id = store.written().single().id
        // A folder where the new file goes: it fails for any user
        dir.resolve("$id.json.new").mkdir(); dir.resolve("$id.json.new/x").mkdir()
        store.rename(id, "another")
        waiting { store.message.first { it != null } }
    }

    @Test fun `remembers the language`() {
        val store = Store(Desktop(dir.path), scope).ready()
        assertEquals("en", store.say.value.locale)
        store.speak(LOCALES[1]); wait { files == listOf("json") }
        val again = Store(Desktop(dir.path), scope).ready()
        assertEquals("es", again.say.value.locale)
        assertFalse(again.notes.value!!.isNotEmpty())
        assertNotNull(again.say.value.t)
    }
}
