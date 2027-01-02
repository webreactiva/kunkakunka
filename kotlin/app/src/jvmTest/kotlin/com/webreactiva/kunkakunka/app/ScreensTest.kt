// The screens as they are drawn, by day and at night, without a window. They are left in app/build/shots.
package com.webreactiva.kunkakunka.app

import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.InternalComposeUiApi
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEvent
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.use
import com.webreactiva.kunkakunka.NoteData
import com.webreactiva.kunkakunka.Word
import java.io.File
import java.nio.file.Files
import kotlin.math.abs
import kotlin.math.sin
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.serialization.json.Json

@OptIn(InternalComposeUiApi::class)
class ScreensTest {
    private val out = File(System.getProperty("shots")).apply { mkdirs() }
    private fun shot(name: String, store: Store, device: Device, w: Int, h: Int, night: Boolean, tabs: Int = 0) = ImageComposeScene(w * 2, h * 2, androidx.compose.ui.unit.Density(2f)) { App(store, device, {}, night) }.use { scene ->
        var img = scene.render()
        repeat(tabs) { Thread.sleep(30); scene.render(); for (type in listOf(KeyEventType.KeyDown, KeyEventType.KeyUp)) scene.sendKeyEvent(KeyEvent(Key.Tab, type)) }
        // Fonts come a moment later
        for (i in 1..20) { Thread.sleep(30); img = scene.render(i * 33_000_000L) }
        val bytes = img.encodeToData()!!.bytes
        File(out, "$name.png").writeBytes(bytes)
        assertTrue(bytes.size > 5000)
    }

    @Test fun `draws every screen`() {
        val dir = Files.createTempDirectory("kunkakunka-shots").toFile()
        val empty = Files.createTempDirectory("kunkakunka-shots").toFile()
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        val words = "And so, my fellow Americans: ask not what your country can do for you. Ask what you can do for your country.".split(" ").mapIndexed { i, w -> Word(w, i * 0.5, i * 0.5 + 0.4) }
        for ((i, title) in listOf("Shopping", "", "Ideas for the workshop").withIndex()) {
            val n = NoteData(title, 1767312000000 + i, 1, listOf(11.0, 754.0, 4210.0)[i], "en".takeIf { i != 1 }, List(80) { (abs(sin(it * 0.7 + i)) * 100).toInt() }, if (i == 1) null else List(3) { words })
            dir.resolve("176731200000$i-0000000$i.json").writeText(Json.encodeToString(n))
            WavWriter(dir.resolve("176731200000$i-0000000$i.wav").path).use { it.write(speech) }
        }
        val device = Fake(dir.path)
        val store = Store(device, scope)
        while (store.notes.value == null) Thread.sleep(10)
        shot("empty", Store(Fake(empty.path), scope).also { while (it.notes.value == null) Thread.sleep(10); it.speak(LOCALES[1]) }, device, 390, 780, false)
        shot("list", store, device, 390, 780, false)
        shot("keyboard-night", store, device, 390, 780, true, tabs = 2)
        store.record(); while (!device.heard) Thread.sleep(10); store.pause(true)
        shot("recording", store, device, 390, 780, false)
        shot("recording-sideways", store, device, 740, 312, true)
        store.discard(); while (store.recording.value != null) Thread.sleep(10)
        store.chosen.value = store.notes.value!!.last().id
        shot("note", store, device, 390, 780, false)
        shot("wide-night", store, device, 1080, 760, true)
        store.speak(LOCALES[1]); store.chosen.value = store.notes.value!![1].id
        shot("wide-es", store, device, 1080, 760, false)
        dir.deleteRecursively(); empty.deleteRecursively()
    }
}
