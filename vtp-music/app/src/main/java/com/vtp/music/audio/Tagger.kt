package com.vtp.music.audio

import com.vtp.music.domain.Codec
import org.jaudiotagger.audio.AudioFileIO
import org.jaudiotagger.tag.FieldKey
import org.jaudiotagger.tag.Tag
import org.jaudiotagger.tag.TagOptionSingleton
import org.jaudiotagger.tag.flac.FlacTag
import org.jaudiotagger.tag.id3.AbstractID3v2Tag
import org.jaudiotagger.tag.id3.ID3v23Frame
import org.jaudiotagger.tag.id3.ID3v23Tag
import org.jaudiotagger.tag.id3.framebody.FrameBodyWOAS
import org.jaudiotagger.tag.images.ArtworkFactory
import java.io.File
import java.util.logging.Level
import java.util.logging.Logger

class Tags(
    val title: String? = null,
    val artist: String? = null,
    val album: String? = null,
    val albumArtist: String? = null,
    val year: String? = null,
    val genre: String? = null,
    val sourceUrl: String? = null,
    val lyrics: String? = null,
    /** Dữ liệu JPEG/PNG. null = giữ nguyên bìa đang có. */
    val cover: ByteArray? = null,
)

/** Ghi thẻ trực tiếp vào file. Trường null được giữ nguyên, chuỗi rỗng thì xóa trường đó. */
object Tagger {
    private val log = Logger.getLogger("org.jaudiotagger").apply { level = Level.OFF }

    init { TagOptionSingleton.getInstance().isAndroid = true }

    fun supports(codec: Codec, ext: String) = when (ext.lowercase()) {
        "mp3", "m4a", "flac" -> true
        "ogg", "opus" -> codec == Codec.OPUS || codec == Codec.VORBIS
        else -> false
    }

    fun mime(b: ByteArray) = if (b.size > 4 && b[0] == 0x89.toByte() && b[1] == 'P'.code.toByte()) "image/png" else "image/jpeg"

    fun write(file: File, codec: Codec, t: Tags) {
        if (codec == Codec.OPUS) return writeOpus(file, t)
        val audio = AudioFileIO.read(file)
        val tag = audio.tagOrCreateAndSetDefault
        fun put(k: FieldKey, v: String?) { if (v != null) if (v.isEmpty()) tag.deleteField(k) else tag.setField(k, v) }
        put(FieldKey.TITLE, t.title); put(FieldKey.ARTIST, t.artist); put(FieldKey.ALBUM, t.album)
        put(FieldKey.ALBUM_ARTIST, t.albumArtist); put(FieldKey.YEAR, t.year); put(FieldKey.GENRE, t.genre)
        put(FieldKey.LYRICS, t.lyrics)
        t.sourceUrl?.takeIf { it.startsWith("http") }?.let { putSource(tag, it) }
        t.cover?.let { putCover(tag, it) }
        audio.commit()
    }

    private fun putSource(tag: Tag, url: String) {
        if (tag is ID3v23Tag) tag.setFrame(ID3v23Frame("WOAS").apply { body = FrameBodyWOAS(url) })
        else tag.setField(FieldKey.URL_OFFICIAL_RELEASE_SITE, url)
    }

    private fun putCover(tag: Tag, data: ByteArray) {
        tag.deleteArtworkField()
        if (tag is FlacTag) {
            tag.setField(tag.createArtworkField(data, 3, mime(data), "", 0, 0, 24, 0))
        } else {
            val a = ArtworkFactory.getNew()
            a.binaryData = data; a.mimeType = mime(data); a.pictureType = 3; a.description = ""
            tag.setField(a)
        }
    }

    private fun writeOpus(file: File, t: Tags) {
        val m = LinkedHashMap(file.inputStream().buffered().use { OggOpusTags.read(it) })
        fun put(k: String, v: String?) { if (v != null) if (v.isEmpty()) m.remove(k) else m[k] = v }
        put("TITLE", t.title); put("ARTIST", t.artist); put("ALBUM", t.album); put("ALBUMARTIST", t.albumArtist)
        put("DATE", t.year); put("GENRE", t.genre); put("LYRICS", t.lyrics); put("WWW", t.sourceUrl)
        t.cover?.let { m["METADATA_BLOCK_PICTURE"] = OggOpusTags.picture(it, mime(it)) }
        OggOpusTags.write(file, m)
    }

    fun read(file: File, codec: Codec): Tags? = runCatching {
        if (codec == Codec.OPUS) {
            val m = file.inputStream().buffered().use { OggOpusTags.read(it) }
            Tags(m["TITLE"], m["ARTIST"], m["ALBUM"], m["ALBUMARTIST"], m["DATE"], m["GENRE"], m["WWW"], m["LYRICS"],
                m["METADATA_BLOCK_PICTURE"]?.let(OggOpusTags::pictureData))
        } else AudioFileIO.read(file).tag?.let { tag ->
            fun get(k: FieldKey) = runCatching { tag.getFirst(k) }.getOrNull()?.ifBlank { null }
            val source = (tag as? AbstractID3v2Tag)?.let { runCatching { it.getFirst("WOAS") }.getOrNull()?.ifBlank { null } }
                ?: get(FieldKey.URL_OFFICIAL_RELEASE_SITE)
            Tags(get(FieldKey.TITLE), get(FieldKey.ARTIST), get(FieldKey.ALBUM), get(FieldKey.ALBUM_ARTIST), get(FieldKey.YEAR),
                get(FieldKey.GENRE), source, get(FieldKey.LYRICS), runCatching { tag.firstArtwork?.binaryData }.getOrNull())
        }
    }.getOrNull()
}
