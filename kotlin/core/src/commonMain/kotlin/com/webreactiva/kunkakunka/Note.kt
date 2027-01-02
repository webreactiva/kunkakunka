package com.webreactiva.kunkakunka

import kotlinx.serialization.Serializable

/** A note, as in shared/api.ts: what is kept here is what the web and its server understand. */
@Serializable
data class NoteData(
    val title: String,
    val createdAt: Long,
    val updatedAt: Long,
    /** Seconds. */
    val duration: Double,
    /** Spoken language, or null if it has not been transcribed. */
    val lang: String?,
    val peaks: List<Int>,
    /** Null until it is transcribed. */
    val paragraphs: List<Paragraph>?,
)
