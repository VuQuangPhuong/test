package com.vtp.music

import com.vtp.music.audio.OggOpusTags
import com.vtp.music.audio.Tagger
import com.vtp.music.audio.Tags
import com.vtp.music.domain.Codec
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

/** Ghi thẻ lên file âm thanh thật rồi đọc lại. */
class AudioFilesTest {
    @get:Rule val dir = TemporaryFolder()
    private fun res(n: String) = javaClass.getResourceAsStream("/$n")!!.readBytes()
    private fun file(n: String): File = dir.newFile(n).apply { writeBytes(res(n)) }
    private val full get() = Tags("Có Chắc Yêu Là Đây - Sơn Tùng M-TP (Official MV)", "Sơn Tùng M-TP", "Đĩa đơn", "Nghệ sĩ Việt", "2020", "Ballad", "https://a.vn/n%E1%BA%A1c.mp3", "Lời tiếng Việt", res("cover.jpg"))

    private fun check(name: String, codec: Codec) {
        val f = file(name); Tagger.write(f, codec, full); val t = Tagger.read(f, codec)!!
        assertEquals(full.title, t.title); assertEquals(full.artist, t.artist); assertEquals(full.album, t.album); assertEquals(full.albumArtist, t.albumArtist)
        assertEquals("2020", t.year); assertEquals("Ballad", t.genre); assertEquals(full.sourceUrl, t.sourceUrl); assertEquals(full.lyrics, t.lyrics); assertArrayEquals(full.cover, t.cover)
        // Sửa lần hai: trường null giữ nguyên, chuỗi rỗng thì xóa.
        Tagger.write(f, codec, Tags(title = "Tên mới", album = "")); val u = Tagger.read(f, codec)!!
        assertEquals("Tên mới", u.title); assertNull(u.album); assertEquals(full.artist, u.artist); assertArrayEquals(full.cover, u.cover)
        System.getProperty("vtp.out")?.let { f.copyTo(File(it, name), true) }
    }
    @Test fun mp3() = check("tone.mp3", Codec.MP3)
    @Test fun m4a() = check("tone.m4a", Codec.AAC)
    @Test fun flac() = check("tone.flac", Codec.FLAC)
    @Test fun opus() = check("tone.opus", Codec.OPUS)
    @Test fun file_hong_khong_bi_ghi_de() { val f = dir.newFile("x.opus").apply { writeText("hỏng") }; assertThrows(Exception::class.java) { OggOpusTags.write(f, mapOf("A" to "b")) }; assertEquals("hỏng", f.readText()) }
}
