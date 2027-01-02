// The notes, what is being recorded and what is being transcribed. The screens only read from here and ask for things.
// Each note is two files: `<id>.json`, in the shape of contract/cases/note.json, and `<id>.wav`, mono at 16 kHz.
package com.webreactiva.kunkakunka.app

import com.webreactiva.kunkakunka.Contract
import com.webreactiva.kunkakunka.NoteData
import com.webreactiva.kunkakunka.PeakMeter
import com.webreactiva.kunkakunka.RATE
import com.webreactiva.kunkakunka.Transcriber
import kotlin.math.log10
import kotlin.random.Random
import kotlin.time.Clock
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.IO
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.getAndUpdate
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.io.buffered
import kotlinx.io.files.Path
import kotlinx.io.files.SystemFileSystem
import kotlinx.io.readString
import kotlinx.io.writeString
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

data class Note(val id: String, val data: NoteData)
/** Loudness of the last moments, in decibels: 0 is the most there can be. */
data class Recording(val seconds: Double = 0.0, val paused: Boolean = false, val levels: List<Float> = emptyList())
/** What a note is waiting for. `percent` is null until it starts. */
data class Work(val queued: Boolean, val percent: Int? = null)

class Store(private val device: Device, private val scope: CoroutineScope) {
    private val _notes = MutableStateFlow<List<Note>?>(null)
    /** The newest first. Null until they are read. */
    val notes: StateFlow<List<Note>?> = _notes.asStateFlow()
    private val _recording = MutableStateFlow<Recording?>(null)
    val recording: StateFlow<Recording?> = _recording.asStateFlow()
    private val _work = MutableStateFlow<Map<String, Work>>(emptyMap())
    val work: StateFlow<Map<String, Work>> = _work.asStateFlow()
    private val _opening = MutableStateFlow(0)
    /** Files that are being opened. */
    val opening: StateFlow<Int> = _opening.asStateFlow()
    /** Something to tell the person, until they have read it. */
    val message = MutableStateFlow<((Say) -> String)?>(null)
    /** The note on the screen. */
    val chosen = MutableStateFlow<String?>(null)
    private val _say = MutableStateFlow(LOCALES.first())
    val say: StateFlow<Say> = _say.asStateFlow()

    private val dir = Path(device.folder)
    private fun file(name: String) = Path(dir, name)
    private fun wav(id: String) = file("$id.wav")
    private fun has(p: Path) = SystemFileSystem.exists(p)
    /** One change of the files at a time. */
    private val files = Mutex()

    init {
        scope.launch(Dispatchers.IO) {
            try { read() } catch (e: Exception) { e.printStackTrace(); _notes.update { it ?: emptyList() }; message.value = Say::openingFailed }
        }
    }

    private suspend fun read() {
        SystemFileSystem.createDirectories(dir)
        runCatching { Json.decodeFromString<Settings>(text(file(SETTINGS))) }.onSuccess { s -> LOCALES.find { it.locale == s.locale }?.let { _say.value = it } }
        val names = SystemFileSystem.list(dir).map { it.name }
        for (n in names) if (n.endsWith(".opening") || n.endsWith(".new")) SystemFileSystem.delete(file(n), false)
        // A note that cannot be read stays where it is, in case someone can repair it
        val kept = names.filter { it.endsWith(".json") && it != SETTINGS }.mapNotNull { n ->
            try { Note(n.removeSuffix(".json"), Json.decodeFromString(text(file(n)))) } catch (e: Exception) { println("$n: $e"); null }
        }
        _notes.value = kept.sorted()
        // What the app was recording when it was closed, or when the battery ended
        for (id in names.filter { it.endsWith(".wav") }.map { it.removeSuffix(".wav") }) {
            // Another audio in this folder is not ours to touch
            if (!OURS.matches(id) || "$id.json" in names && (SystemFileSystem.metadataOrNull(file("$id.json"))?.size ?: 0) > 0) continue
            // One that fails, as with no space left, waits for the next time, and does not hide the rest
            try {
                device.repair(wav(id).toString())
                if (add(id, "")) message.value = { it.t.recovered }
            } catch (e: CancellationException) { throw e } catch (e: Exception) { failed(e) }
        }
    }
    private fun text(p: Path) = SystemFileSystem.source(p).buffered().use { it.readString() }
    private fun List<Note>.sorted() = sortedByDescending { it.data.createdAt }

    /** It takes its place at once: a cut halfway leaves the one there was. The text is made in its turn, so an old one never goes over a new one. */
    private suspend fun write(name: String, make: () -> String?) = withContext(Dispatchers.IO) {
        files.withLock {
            val text = make() ?: return@withLock
            SystemFileSystem.sink(file("$name.new")).buffered().use { it.writeString(text) }
            SystemFileSystem.atomicMove(file("$name.new"), file(name))
        }
    }
    private suspend fun save(id: String) = write("$id.json") { _notes.value?.find { it.id == id }?.let { Json.encodeToString(it.data) } }
    /** What goes wrong with the files is said. */
    private fun withFiles(f: suspend () -> Unit) = scope.launch(Dispatchers.IO) { try { f() } catch (e: CancellationException) { throw e } catch (e: Exception) { failed(e, Say::openingFailed) } }
    private fun now() = Clock.System.now().toEpochMilliseconds()
    private fun newId() = "${now()}-${Random.nextInt().toUInt().toString(16).padStart(8, '0')}"

    /** A note from its audio, which is already in its place. False, and nothing is left, if nothing was recorded. */
    private suspend fun add(id: String, title: String): Boolean {
        val meter = PeakMeter()
        val seconds = listen(wav(id).toString()) { pcm, _ -> meter.push(pcm) }
        if (seconds < 0.5) { SystemFileSystem.delete(wav(id), false); return false }
        val at = id.substringBefore('-').toLongOrNull() ?: now()
        val note = Note(id, NoteData(title, at, at, kotlin.math.round(seconds * 1000) / 1000, null, meter.result(), null))
        write("$id.json") { Json.encodeToString(note.data) }
        _notes.update { (it.orEmpty() + note).sorted() }
        return true
    }

    /** Gives the audio of a note in pieces of a second, and how much there is. */
    private suspend fun listen(path: String, each: suspend (pcm: FloatArray, seconds: Double) -> Unit): Double = withContext(Dispatchers.IO) {
        var samples = 0L
        SystemFileSystem.source(Path(path)).buffered().use { s ->
            if (!s.request(HEADER)) return@use
            s.skip(HEADER)
            val b = ByteArray(RATE * 2)
            while (true) {
                ensureActive()
                var got = 0
                while (got < b.size) got += s.readAtMostTo(b, got, b.size).takeIf { it > 0 } ?: break
                val n = got / 2
                if (n == 0) break
                samples += n
                each(FloatArray(n) { ((b[2 * it].toInt() and 255) or (b[2 * it + 1].toInt() shl 8)) / 32768f }, samples.toDouble() / RATE)
            }
        }
        samples.toDouble() / RATE
    }

    // Recording

    private var recorder: Recorder? = null
    private var recordingId = ""

    fun record() {
        // Until the notes are read, this would look like a recording that was cut
        if (_recording.value != null || _notes.value == null) return
        recordingId = newId()
        _recording.value = Recording()
        try {
            SystemFileSystem.createDirectories(dir)
            recorder = device.record(wav(recordingId).toString(), object : Hear {
                var samples = 0L
                var sum = 0.0
                var n = 0
                override fun pcm(pcm: FloatArray) {
                    val levels = mutableListOf<Float>()
                    for (v in pcm) {
                        sum += v.toDouble() * v
                        if (++n == LEVEL) { levels += (10 * log10(sum / n + 1e-12)).toFloat(); sum = 0.0; n = 0 }
                    }
                    samples += pcm.size
                    _recording.update { it?.copy(seconds = samples.toDouble() / RATE, levels = (it.levels + levels).takeLast(BARS)) }
                }
                override fun cut(why: Trouble) { message.value = why.say; finish() }
            })
        } catch (e: Trouble) { _recording.value = null; message.value = e.say }
    }
    fun pause(on: Boolean) { recorder?.paused = on; _recording.update { it?.copy(paused = on) } }

    /** Ends the recording, makes its note and transcribes it. */
    fun finish() = end { id -> if (add(id, "")) { chosen.value = id; transcribe(id) } else message.value = { it.t.tooShort } }
    fun discard() = end { id -> SystemFileSystem.delete(wav(id), false) }
    private fun end(then: suspend (id: String) -> Unit) {
        val r = recorder ?: return
        val id = recordingId
        recorder = null
        withFiles {
            r.stop()
            _recording.value = null
            then(id)
        }
    }
    /** Before the app ends: what was being recorded is a note, and the last title is written. */
    suspend fun close() {
        val r = recorder
        recorder = null
        try { if (r != null) { r.stop(); add(recordingId, "") } } catch (e: Exception) { failed(e) }
        for ((id, job) in writing.toMap()) if (job.isActive) { job.cancel(); try { save(id) } catch (e: Exception) { failed(e) } }
    }

    // Files

    private val opener = Mutex()
    fun open(sources: List<Source>) {
        for (s in sources) {
            _opening.update { it + 1 }
            scope.launch(Dispatchers.IO) {
                val id = newId()
                val meanwhile = file("$id.opening")
                try {
                    // While they are being read, this would be taken for what was left halfway the last time
                    _notes.first { it != null }
                    opener.withLock { SystemFileSystem.createDirectories(dir); device.open(s, meanwhile.toString()) }
                    SystemFileSystem.atomicMove(meanwhile, wav(id))
                    if (add(id, s.name.substringBeforeLast('.').take(500))) { if (sources.size == 1) chosen.value = id; transcribe(id) } else message.value = { it.t.errors.getValue("no-audio") }
                } catch (e: CancellationException) { throw e } catch (e: Exception) {
                    // First the reason: once it is deleted, there is space again
                    failed(e)
                    try { SystemFileSystem.delete(meanwhile, false) } catch (_: Exception) {}
                } finally { _opening.update { it - 1 } }
            }
        }
    }
    private fun failed(e: Throwable, what: (Say) -> String = { it.t.errors.getValue("engine") }) { e.printStackTrace(); message.value = (e as? Trouble)?.say ?: if (device.full()) Say::noRoom else what }

    // Transcribing: one at a time

    private val turn = Mutex()
    private val jobs = MutableStateFlow<Map<String, Job>>(emptyMap())
    /** `lang`: one of the model's, or null to detect it. */
    fun transcribe(id: String, lang: String? = null) {
        if (id in _work.getAndUpdate { if (id in it) it else it + (id to Work(queued = turn.isLocked)) }) return
        val job = scope.launch(Dispatchers.Default) {
            try {
                turn.withLock {
                    _work.update { it + (id to Work(false)) }
                    val whole = _notes.value?.find { it.id == id }?.data?.duration ?: return@withLock
                    device.engine().use { engine ->
                        Transcriber(engine, lang, Contract.model.langs).use { t ->
                            listen(wav(id).toString()) { pcm, at -> t.push(pcm); _work.update { it + (id to Work(false, (at / whole * 100).toInt().coerceIn(0, 99))) } }
                            val paragraphs = t.finish()
                            ensureActive()
                            change(id) { it.copy(paragraphs = paragraphs, lang = t.lang) }
                        }
                    }
                    save(id)
                }
            } catch (e: CancellationException) { throw e } catch (e: Throwable) { failed(e) // also an engine that does not load, or no memory for it
            } finally { _work.update { it - id }; jobs.update { it - id } }
        }
        if (job.isActive) jobs.update { it + (id to job) }
    }

    private fun change(id: String, f: (NoteData) -> NoteData) = _notes.update { all -> all?.map { if (it.id == id) Note(id, f(it.data).copy(updatedAt = now())) else it } }

    private val writing = mutableMapOf<String, Job>()
    fun rename(id: String, title: String) {
        change(id) { it.copy(title = title.take(500)) }
        // When they stop writing for a moment
        writing[id]?.cancel()
        writing[id] = withFiles { delay(400); save(id) }
    }
    fun delete(id: String) {
        writing.remove(id)?.cancel()
        if (chosen.value == id) chosen.value = null
        val job = jobs.value[id]
        withFiles {
            job?.cancel(); job?.join()
            files.withLock {
                // The audio goes first: if this is cut halfway, an audio without its text would come back as a recovered recording
                for (p in listOf(wav(id), file("$id.json"))) for (i in 1..10) {
                    // Windows does not delete what is still sounding: the player takes a moment to let it go
                    try { SystemFileSystem.delete(p, false); break } catch (e: Exception) { if (i == 10) throw e; delay(100) }
                }
                _notes.update { all -> all?.filter { it.id != id } }
            }
        }
    }
    fun player(id: String): Player = device.player(wav(id).toString())

    fun speak(say: Say) { _say.value = say; withFiles { write(SETTINGS) { Json.encodeToString(Settings(say.locale)) } } }

    @Serializable private data class Settings(val locale: String)
    companion object {
        private const val SETTINGS = "settings.json"
        private const val HEADER = 44L
        /** Samples of each bar of the meter. */
        private const val LEVEL = RATE / 15
        const val BARS = 84
        /** What `newId` gives. */
        private val OURS = Regex("""\d+-[0-9a-f]{8}""")
    }
}
