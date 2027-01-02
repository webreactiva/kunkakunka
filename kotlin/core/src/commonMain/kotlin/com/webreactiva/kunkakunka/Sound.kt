// Sound, as in src/engine/resample.ts and peaks.ts, with the same cases (contract/cases/sound.json).
package com.webreactiva.kunkakunka

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

const val RATE = 16000

/** Streaming resampler to 16 kHz (windowed sinc, polyphase). Keeps the tail between pieces; flush() returns it. */
class Resampler(private val rate: Int) {
    private val g = gcd(rate, RATE)
    private val up = RATE / g
    private val down = rate / g
    private val cut = min(1.0, up.toDouble() / down) * 0.95
    private val half = ceil(16 / cut).toInt()
    private val phases = Array(up) { f ->
        val k = DoubleArray(2 * half + 1) { j ->
            val t = j - half - f.toDouble() / up
            val a = PI * t * cut
            (if (abs(a) < 1e-9) 1.0 else sin(a) / a) * (0.5 + 0.5 * cos(PI * t / (half + 1)))
        }
        val sum = k.sum()
        FloatArray(k.size) { (k[it] / sum).toFloat() }
    }
    private var buf = FloatArray(half)
    private var base = -half.toLong()
    private var n = 0L

    fun push(pcm: FloatArray): FloatArray {
        if (rate == RATE) return pcm
        val b = buf + pcm
        // Outputs whose whole filter fits in what we have
        val last = b.size - (2 * half + 1) + half + base
        val out = FloatArray(max(0L, ((last + 1) * up - 1).floorDiv(down.toLong()) - n + 1).toInt()) {
            val from = (n * down / up - half - base).toInt()
            val k = phases[(n * down % up).toInt()]
            var s = 0.0
            for (j in k.indices) s += k[j].toDouble() * b[from + j]
            n++
            s.toFloat()
        }
        val used = max(0L, n * down / up - half - base).toInt()
        buf = b.copyOfRange(min(used, b.size), b.size)
        base += used
        return out
    }
    fun flush(): FloatArray = if (rate == RATE) FloatArray(0) else push(FloatArray(half))

    private companion object { tailrec fun gcd(a: Int, b: Int): Int = if (b == 0) a else gcd(b, a % b) }
}

/** Loudness of the recording in a fixed number of bars, without knowing its length in advance. */
class PeakMeter(private val bars: Int = 80) {
    private var per = 1600
    private var cur = 0.0
    private var count = 0
    private var out = mutableListOf<Double>()

    fun push(pcm: FloatArray) {
        for (v in pcm) {
            cur += v.toDouble() * v
            if (++count < per) continue
            out += cur / per; cur = 0.0; count = 0
            if (out.size < bars * 2) continue
            out = MutableList(bars) { (out[2 * it] + out[2 * it + 1]) / 2 }
            per *= 2
        }
    }
    /** 0 to 100, relative to the loudest bar. */
    fun result(): List<Int> {
        val rms = out.map(::sqrt)
        val loudest = max(rms.maxOrNull() ?: 0.0, 1e-4)
        return rms.map { floor(it / loudest * 100 + 0.5).toInt() }
    }
}
