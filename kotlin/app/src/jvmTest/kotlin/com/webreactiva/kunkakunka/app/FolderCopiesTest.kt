package com.webreactiva.kunkakunka.app

import com.webreactiva.kunkakunka.NoteData
import com.webreactiva.kunkakunka.Word
import com.webreactiva.kunkakunka.decode
import java.io.File
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json

class FolderCopiesTest {
    private val dir: File = Files.createTempDirectory("kunkakunka-test").toFile()
    private val drive: File = Files.createTempDirectory("kunkakunka drive ñ").toFile()
    private var scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    @AfterTest fun clean() { scope.cancel(); dir.deleteRecursively(); drive.deleteRecursively() }

    private fun wait(f: () -> Boolean) { val end = System.nanoTime() + 20_000_000_000; while (!f()) { assertTrue(System.nanoTime() < end, "it took too long: $names"); Thread.sleep(20) } }
    private val names get() = drive.list().orEmpty().sorted()
    /** Without the day and the hour, which change with the place. */
    private val short get() = names.map { it.replace(Regex("""^\d{4}-\d\d-\d\d \d\d\.\d\d ?"""), "") }
    private fun note(i: Int, title: String, vararg words: String) {
        val p = words.mapIndexed { k, w -> Word(w, k.toDouble(), k + 0.5) }
        dir.resolve("176731200000$i-0000000$i.json").writeText(Json.encodeToString(NoteData(title, 1767312000000 + i, 1, 11.0, "en", emptyList(), if (p.isEmpty()) null else listOf(p))))
        WavWriter(dir.resolve("176731200000$i-0000000$i.wav").path).use { it.write(speech) }
    }
    private fun start(): Pair<Store, FolderCopies> { val store = Store(Desktop(dir.path), scope); return store to FolderCopies(dir, store, scope, 50, 1000) }
    private fun restart(): Pair<Store, FolderCopies> { scope.cancel(); Thread.sleep(200); scope = CoroutineScope(SupervisorJob() + Dispatchers.Default); return start() }

    @Test fun `an mp3 and a text for each note, the ones there were and the new ones`() {
        note(1, "Call: with/the \"printer\"?", "Hello", "there."); note(2, "Same"); note(3, "Same")
        val (store, copies) = start()
        Thread.sleep(300); assertEquals(emptyList(), names)
        copies.use(drive.path)
        wait { names.size == 4 && copies.state.value == Copies.State.Done }
        assertEquals(listOf("Call with the printer.mp3", "Call with the printer.txt", "Same (2).mp3", "Same.mp3"), short.sorted())
        assertEquals("Hello there.\n", drive.listFiles()!!.single { it.extension == "txt" }.readText())
        var samples = 0; decode(drive.listFiles()!!.first { it.extension == "mp3" }.path) { samples += it.size }
        assertEquals(11.0, samples / 16000.0, 0.2)
        store.open(listOf(Source("new one.wav", SPEECH)))
        wait { "new one.txt" in short && "new one.mp3" in short }
        assertContains(drive.listFiles()!!.single { it.name.endsWith("new one.txt") }.readText(), "what your country can do for you")
    }

    @Test fun `a new title changes the name, and what someone does with the files stays`() {
        note(1, "", "One", "two."); note(2, "Gone", "Three."); note(3, "Deleted", "Four.")
        val (store, copies) = start()
        copies.use(drive.path)
        wait { names.size == 6 }
        assertContains(short, "One two.txt")
        drive.listFiles()!!.filter { "Gone" in it.name }.forEach { it.delete() }
        store.rename("1767312000001-00000001", "Reunión"); store.rename("1767312000002-00000002", "Gone for good"); store.delete("1767312000003-00000003")
        wait { "Reunión.mp3" in short && store.notes.value!!.size == 2 }
        Thread.sleep(300)
        assertEquals(listOf("Deleted.mp3", "Deleted.txt", "Reunión.mp3", "Reunión.txt"), short)
        // A text corrected there is not lost when the note is transcribed again
        drive.listFiles()!!.single { it.name.endsWith("Reunión.txt") }.writeText("mine")
        store.transcribe("1767312000001-00000001", "en")
        wait { "Reunión (2).txt" in short }
        assertEquals("mine", drive.listFiles()!!.single { it.name.endsWith("Reunión.txt") }.readText())
    }

    @Test fun `goes on where it was, and does not repeat`() {
        note(1, "One", "One.")
        var (store, copies) = start()
        copies.use(drive.path)
        wait { names.size == 2 }
        note(2, "Two", "Two.")
        restart().let { store = it.first; copies = it.second }
        assertEquals(drive.path, copies.folder.value)
        wait { names.size == 4 }
        // Chosen again after leaving it: they are the same files
        copies.use(null); Thread.sleep(300)
        store.rename("1767312000001-00000001", "Not copied"); Thread.sleep(600)
        assertEquals(listOf("One.mp3", "One.txt", "Two.mp3", "Two.txt"), short)
        store.rename("1767312000001-00000001", "One"); copies.use(drive.path)
        wait { copies.state.value == Copies.State.Done && dir.resolve("copies/list.json").readText().let { "Two.txt" in it && "One.txt" in it } }
        assertEquals(listOf("One.mp3", "One.txt", "Two.mp3", "Two.txt"), short)
    }

    @Test fun `a folder that is not there is said, and not made, and it is tried again`() {
        note(1, "One", "One.")
        val (store, copies) = start()
        val gone = drive.resolve("not connected")
        copies.use(gone.path)
        wait { copies.state.value == Copies.State.Failed }
        assertEquals(LOCALES[0].copies.failed, store.message.value!!(LOCALES[0])); assertTrue(!gone.exists())
        gone.mkdir()
        wait { gone.list()!!.size == 2 && copies.state.value == Copies.State.Done }
    }

    @Test fun `closing copies the last one`() {
        note(1, "One", "One.")
        val store = Store(Desktop(dir.path), scope); val copies = FolderCopies(dir, store, scope, 60_000)
        wait { store.notes.value != null }
        copies.use(drive.path)
        runBlocking { copies.close() }
        assertEquals(listOf("One.mp3", "One.txt"), short)
    }
}
