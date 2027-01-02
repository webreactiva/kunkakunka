package com.webreactiva.kunkakunka.mcp

import com.webreactiva.kunkakunka.Contract
import com.webreactiva.kunkakunka.Paragraph
import com.webreactiva.kunkakunka.RATE
import com.webreactiva.kunkakunka.Transcriber
import com.webreactiva.kunkakunka.decode
import com.webreactiva.kunkakunka.desktopEngine
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** One audio at a time. The engine takes less than a second to start, so it is opened for each one. Java keeps part of its memory: build.gradle.kts has the limits. */
class Queue {
    private val turn = Mutex()

    suspend fun transcribe(path: String, lang: String?, onProgress: suspend (seconds: Double) -> Unit): List<Paragraph> = turn.withLock {
        coroutineScope {
            val news = Channel<Double>(Channel.CONFLATED)
            launch { for (s in news) onProgress(s) }
            try { runInterruptible(Dispatchers.IO) { run(path, lang, news) } } finally { news.close() }
        }
    }

    private fun run(path: String, lang: String?, news: Channel<Double>): List<Paragraph> = desktopEngine().use { engine ->
        Transcriber(engine, lang, Contract.model.langs).use { t ->
            var samples = 0L
            var told = 0L
            decode(path) { pcm ->
                t.push(pcm)
                samples += pcm.size
                if (samples - told >= 10 * RATE) { told = samples; news.trySend(samples.toDouble() / RATE) }
            }
            t.finish()
        }
    }
}
