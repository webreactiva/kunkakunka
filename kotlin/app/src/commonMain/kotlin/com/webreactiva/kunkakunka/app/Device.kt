// What each system does in its own way. A new one, such as iOS, has to give this and the engine of Speech.kt.
package com.webreactiva.kunkakunka.app

import androidx.compose.runtime.Composable
import com.webreactiva.kunkakunka.Engine
import kotlinx.coroutines.flow.StateFlow

interface Device {
    /** Where the notes are. */
    val folder: String
    /** There is no space left to write. */
    fun full(): Boolean
    fun engine(): Engine
    /** Writes down in `to`, as WAV, the sound of any audio or video. Fails with a `Trouble`. */
    suspend fun open(source: Source, to: String)
    /** Starts to record in `to`. Fails with a `Trouble`. */
    fun record(to: String, hear: Hear): Recorder
    /** The sizes that a WAV says it has, after a recording that was cut short. */
    fun repair(wav: String)
    fun player(wav: String): Player

    /** Choosing files. */
    @Composable fun files(onChosen: (List<Source>) -> Unit): () -> Unit
    /** Asks for the microphone, if it has to be asked for. */
    @Composable fun microphone(onAnswer: (allowed: Boolean) -> Unit): () -> Unit
    /** The key or the gesture to go back. */
    @Composable fun Back(enabled: Boolean, onBack: () -> Unit)
}

/** A file that someone has chosen. What `at` is, only the device knows. */
class Source(val name: String, val at: Any)

/** They come from the thread that records. */
interface Hear {
    fun pcm(pcm: FloatArray)
    /** It has ended by itself: there is no more room, or the microphone has gone. */
    fun cut(why: Trouble)
}
interface Recorder {
    var paused: Boolean
    /** When it returns, the file is whole. */
    fun stop()
}
/** The sound of a note, in seconds. */
interface Player : AutoCloseable {
    val playing: Boolean
    var position: Double
    fun play()
    fun pause()
}

/** A copy of each note in a folder of the person, as files that any program opens. Only on computers. */
interface Copies {
    /** Null if they have not chosen one. */
    val folder: StateFlow<String?>
    val state: StateFlow<State>
    fun use(folder: String?)
    /** Choosing it. */
    @Composable fun chooser(): () -> Unit
    enum class State { Done, Busy, Failed }
}

/** Something that has to be said to the person, in their language. */
class Trouble(val say: (Say) -> String, cause: Throwable? = null) : Exception(cause)

/** The name of a language, from its code, in the language of the app. */
expect fun langName(code: String, locale: String): String
/** When a note is from: the time if it is of today, and if not, the day. */
expect fun day(ms: Long, locale: String): String
