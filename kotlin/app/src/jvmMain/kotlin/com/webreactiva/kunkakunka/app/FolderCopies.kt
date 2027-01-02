// A copy of each note in a folder that the person chooses: `2027-01-02 09.09 Title.mp3` and `.txt`. It can be one that Google Drive or
// another service syncs: the app only writes files. It goes in one direction, and never deletes or writes over what it did not write.
package com.webreactiva.kunkakunka.app

import androidx.compose.runtime.Composable
import com.webreactiva.kunkakunka.paragraphText
import com.webreactiva.kunkakunka.plainText
import com.webreactiva.kunkakunka.toMp3
import java.awt.FileDialog
import java.awt.Frame
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Date
import javax.swing.JFileChooser
import javax.swing.UIManager
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** `wait`: after a change, in case there are more, as when someone writes a title. `retry`: after a failure. */
class FolderCopies(private val dir: File, private val store: Store, private val scope: CoroutineScope, private val wait: Long = 1000, private val retry: Long = 60_000) : Copies {
    /** What was written of a note. `name` is the one it asked for, without the (2) that it may have needed, and `hash`, that of the text. */
    @Serializable private data class Copy(val day: String, val name: String, val audio: String? = null, val text: String? = null, val hash: String? = null)
    @Serializable private data class Kept(val folder: String? = null, val notes: Map<String, Copy> = emptyMap())

    private val own = dir.resolve("copies")
    private val list = own.resolve("list.json")
    private var kept = try { if (list.exists()) Json.decodeFromString<Kept>(list.readText()) else Kept() } catch (e: Exception) { e.printStackTrace(); Kept() }
    private val turn = Mutex()
    private val _folder = MutableStateFlow(kept.folder)
    override val folder = _folder.asStateFlow()
    private val _state = MutableStateFlow(Copies.State.Done)
    override val state = _state.asStateFlow()
    private val again = MutableStateFlow(0)
    /** A failure is said once, and not with each try. */
    private var told = false

    init {
        scope.launch(Dispatchers.IO) {
            combine(store.notes, store.work.map { it.keys }.distinctUntilChanged(), _folder, again) { _, _, _, _ -> }.collect { delay(wait); pass() }
        }
        scope.launch { while (true) { delay(retry); if (_state.value == Copies.State.Failed) again.value++ } }
    }

    override fun use(folder: String?) { told = false; _folder.value = folder; if (folder != null) busy(); again.value++ }

    @Composable override fun chooser(): () -> Unit = {
        val title = store.say.value.copies.choose
        if (System.getProperty("os.name").startsWith("Mac")) {
            System.setProperty("apple.awt.fileDialogForDirectories", "true")
            try { FileDialog(null as Frame?, title, FileDialog.LOAD).apply { isVisible = true }.files.firstOrNull()?.let { use(it.absolutePath) } }
            finally { System.setProperty("apple.awt.fileDialogForDirectories", "false") }
        } else {
            try { UIManager.setLookAndFeel(UIManager.getSystemLookAndFeelClassName()) } catch (e: Exception) { e.printStackTrace() }
            val d = JFileChooser(_folder.value).apply { fileSelectionMode = JFileChooser.DIRECTORIES_ONLY; dialogTitle = title }
            if (d.showDialog(null, title) == JFileChooser.APPROVE_OPTION) use(d.selectedFile.absolutePath)
        }
    }

    /** Before the app ends, what there is time for. The rest, the next time it opens. */
    suspend fun close() { withTimeoutOrNull(5000) { pass() } }

    private suspend fun pass() = turn.withLock {
        val to = _folder.value
        try {
            // Another folder starts from nothing: what there is in the old one stays there
            if (to != kept.folder) keep(Kept(to))
            if (to == null) { _state.value = Copies.State.Done; return@withLock }
            // It is not made if it is not there: it can be a disk, or a Drive, that is not connected now
            if (!File(to).isDirectory) throw IOException("$to is not there")
            val notes = store.notes.value ?: return@withLock
            var wrong: Exception? = null
            var later = false
            for (note in notes) {
                // One that is being transcribed is about to have its text, and perhaps its name
                if (note.id in store.work.value) { later = true; continue }
                if (_folder.value != to) return@withLock
                try { runInterruptible(Dispatchers.IO) { copy(note, File(to)) } } catch (e: CancellationException) { throw e } catch (e: Exception) { if (store.notes.value.orEmpty().any { it.id == note.id }) wrong = e }
            }
            wrong?.let { throw it }
            told = false
            _state.value = if (later) Copies.State.Busy else Copies.State.Done
        } catch (e: CancellationException) { throw e } catch (e: Exception) {
            e.printStackTrace()
            if (!told) store.message.value = { it.copies.failed }
            told = true
            _state.value = Copies.State.Failed
        }
    }

    private fun copy(note: Note, to: File) {
        val n = note.data
        val old = kept.notes[note.id]
        val day = old?.day ?: SimpleDateFormat("yyyy-MM-dd HH.mm").format(Date(n.createdAt))
        val name = "$day ${clean(n.title.ifBlank { n.paragraphs?.firstOrNull()?.let(::paragraphText)?.let(::start).orEmpty() })}".trim()
        var c = old ?: Copy(day, name)
        val others = (kept.notes - note.id).values.flatMap { listOfNotNull(it.audio, it.text) }.toSet()
        fun done(new: Copy) { if (new != kept.notes[note.id]) keep(kept.copy(notes = kept.notes + (note.id to new))); c = new }
        if (c.name != name) {
            // One that is not there any more has been moved or deleted by someone: it is theirs
            fun move(file: String?) = file?.let { to.resolve(it) }?.takeIf { it.exists() }?.let { put(it, to, name, it.extension, others) } ?: file
            done(c.copy(name = name, audio = move(c.audio), text = move(c.text)))
        }
        val wav = dir.resolve("${note.id}.wav")
        if (c.audio == null && wav.exists()) {
            busy()
            val made = own.resolve("made")
            try {
                // Without ffmpeg there is no mp3, but there is an audio
                val mp3 = toMp3(wav.path, made.path)
                if (!mp3) Files.copy(wav.toPath(), made.toPath(), REPLACE_EXISTING)
                done(c.copy(audio = bring(made, to, name, if (mp3) "mp3" else "wav", others)))
            } finally { made.delete() }
        }
        val text = n.paragraphs?.takeIf { it.isNotEmpty() }?.let(::plainText)?.plus("\n") ?: return
        val hash = hash(text.toByteArray())
        if (hash == c.hash) return
        busy()
        // If someone has corrected the file, it is left as it is, and the new text goes beside it
        c.text?.let { to.resolve(it) }?.takeIf { it.exists() && hash(it.readBytes()) == c.hash }?.delete()
        val made = own.resolve("made").apply { writeText(text) }
        try { done(c.copy(text = bring(made, to, name, "txt", others), hash = hash)) } finally { made.delete() }
    }
    private fun busy() { _state.value = Copies.State.Busy }

    /** With another name until it is whole, so that nobody finds half a file. */
    private fun bring(made: File, to: File, name: String, type: String, others: Set<String>): String {
        val half = to.resolve(".kunkakunka.part")
        try { Files.copy(made.toPath(), half.toPath(), REPLACE_EXISTING); return put(half, to, name, type, others) } finally { half.delete() }
    }
    /** Gives a file its name, or the next one that is free. If the same file is already there, as after choosing this folder again, that one is enough, unless it is of another note. */
    private fun put(file: File, to: File, name: String, type: String, others: Set<String>): String {
        for (i in generateSequence(1) { it + 1 }) {
            val free = to.resolve(if (i == 1) "$name.$type" else "$name ($i).$type")
            if (free.name in others) continue
            // The second case is a change of capitals, where the system does not tell them apart
            if (!free.exists() || Files.isSameFile(free.toPath(), file.toPath())) { Files.move(file.toPath(), free.toPath(), ATOMIC_MOVE); return free.name }
            if (free.isFile && Files.mismatch(free.toPath(), file.toPath()) == -1L) { file.delete(); return free.name }
        }
        error("no end")
    }
    private fun keep(new: Kept) {
        own.mkdirs()
        val next = own.resolve("list.new").apply { writeText(Json.encodeToString(new)) }
        Files.move(next.toPath(), list.toPath(), ATOMIC_MOVE, REPLACE_EXISTING)
        kept = new
    }
    private companion object {
        fun hash(b: ByteArray) = MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it) }
        /** What Windows, which is the one that refuses the most, takes as a name. */
        fun clean(s: String) = s.replace(Regex("""[\\/:*?"<>|\p{Cntrl}]"""), " ").replace(Regex("""\s+"""), " ").trim().take(70).let { if (it.lastOrNull()?.isHighSurrogate() == true) it.dropLast(1) else it }.trimEnd('.', ' ')
        /** The first words. */
        fun start(s: String) = if (s.length <= 50) s else s.take(50).substringBeforeLast(' ')
    }
}
