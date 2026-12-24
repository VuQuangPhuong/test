package com.vtp.music.audio

import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.util.Base64

/** Đọc/ghi OpusTags trong file Ogg Opus (RFC 7845). MediaMuxer không ghi được thẻ nên phải tự dựng lại trang. */
object OggOpusTags {
    private class Page(val flags: Int, val granule: ByteArray, val serial: ByteArray, var seq: Int, val lacing: ByteArray, val body: ByteArray)

    private val crcTable = IntArray(256) { i ->
        var r = i shl 24
        repeat(8) { r = if (r < 0) (r shl 1) xor 0x04C11DB7 else r shl 1 }
        r
    }

    private fun InputStream.readPage(): Page? {
        val h = ByteArray(27)
        val got = readNBytesCompat(h)
        if (got == 0) return null
        if (got < 27 || h[0] != 'O'.code.toByte() || h[1] != 'g'.code.toByte() || h[2] != 'g'.code.toByte() || h[3] != 'S'.code.toByte())
            throw IOException("Trang Ogg không hợp lệ")
        val lacing = ByteArray(h[26].toInt() and 255).also { if (readNBytesCompat(it) < it.size) throw IOException("Ogg cụt") }
        val body = ByteArray(lacing.sumOf { it.toInt() and 255 }).also { if (readNBytesCompat(it) < it.size) throw IOException("Ogg cụt") }
        val seq = (h[18].toInt() and 255) or ((h[19].toInt() and 255) shl 8) or ((h[20].toInt() and 255) shl 16) or ((h[21].toInt() and 255) shl 24)
        return Page(h[5].toInt(), h.copyOfRange(6, 14), h.copyOfRange(14, 18), seq, lacing, body)
    }

    private fun InputStream.readNBytesCompat(b: ByteArray): Int {
        var n = 0
        while (n < b.size) { val r = read(b, n, b.size - n); if (r < 0) break; n += r }
        return n
    }

    private fun Page.bytes(): ByteArray {
        val b = ByteArray(27 + lacing.size + body.size)
        "OggS".toByteArray().copyInto(b)
        b[5] = flags.toByte(); granule.copyInto(b, 6); serial.copyInto(b, 14)
        le32(seq).copyInto(b, 18)
        b[26] = lacing.size.toByte(); lacing.copyInto(b, 27); body.copyInto(b, 27 + lacing.size)
        var crc = 0
        for (x in b) crc = (crc shl 8) xor crcTable[((crc ushr 24) xor x.toInt()) and 255]
        le32(crc).copyInto(b, 22)
        return b
    }

    private fun le32(v: Int) = byteArrayOf(v.toByte(), (v shr 8).toByte(), (v shr 16).toByte(), (v shr 24).toByte())

    fun read(input: InputStream): Map<String, String> {
        input.readPage() ?: return emptyMap()
        val packet = ByteArrayOutputStream()
        while (true) {
            val p = input.readPage() ?: break
            packet.write(p.body)
            if (p.lacing.any { it != 255.toByte() }) break
        }
        val b = packet.toByteArray()
        if (b.size < 16 || String(b, 0, 8) != "OpusTags") return emptyMap()
        fun i(o: Int) = (b[o].toInt() and 255) or ((b[o + 1].toInt() and 255) shl 8) or ((b[o + 2].toInt() and 255) shl 16) or ((b[o + 3].toInt() and 255) shl 24)
        var o = 12 + i(8)
        val count = i(o); o += 4
        val out = LinkedHashMap<String, String>()
        repeat(count) {
            val n = i(o); o += 4
            val s = String(b, o, n, Charsets.UTF_8); o += n
            out[s.substringBefore('=').uppercase()] = s.substringAfter('=', "")
        }
        return out
    }

    fun write(file: File, tags: Map<String, String>) {
        val tmp = File(file.path + ".tags")
        try {
            file.inputStream().buffered().use { input ->
                tmp.outputStream().buffered().use { out ->
                    val head = input.readPage() ?: throw IOException("File Ogg rỗng")
                    if (head.body.size < 8 || String(head.body, 0, 8) != "OpusHead") throw IOException("Không phải Ogg Opus")
                    out.write(head.bytes())
                    while (true) {
                        val p = input.readPage() ?: throw IOException("Thiếu OpusTags")
                        if (p.lacing.any { it != 255.toByte() }) break
                    }
                    var seq = 1
                    for (p in paginate(packet(tags), head.serial)) { p.seq = seq++; out.write(p.bytes()) }
                    while (true) { val p = input.readPage() ?: break; p.seq = seq++; out.write(p.bytes()) }
                }
            }
            if (!tmp.renameTo(file)) throw IOException("Không ghi được thẻ Opus")
        } finally { tmp.delete() }
    }

    private fun packet(tags: Map<String, String>): ByteArray = ByteArrayOutputStream().apply {
        write("OpusTags".toByteArray())
        val vendor = "VTP Music".toByteArray()
        write(le32(vendor.size)); write(vendor); write(le32(tags.size))
        for ((k, v) in tags) { val e = "$k=$v".toByteArray(); write(le32(e.size)); write(e) }
    }.toByteArray()

    private fun paginate(packet: ByteArray, serial: ByteArray): List<Page> {
        val lacing = ByteArray(packet.size / 255 + 1) { if (it < packet.size / 255) 255.toByte() else (packet.size % 255).toByte() }
        return (lacing.indices step 255).map { s ->
            val e = minOf(s + 255, lacing.size)
            val body = packet.copyOfRange(s * 255, minOf(e * 255, packet.size))
            val last = e == lacing.size
            Page(if (s == 0) 0 else 1, if (last) ByteArray(8) else ByteArray(8) { -1 }, serial, 0, lacing.copyOfRange(s, e), body)
        }
    }

    /** Khối METADATA_BLOCK_PICTURE dạng base64 cho ảnh bìa. */
    fun picture(jpeg: ByteArray, mime: String): String {
        val bos = ByteArrayOutputStream()
        DataOutputStream(bos).apply {
            writeInt(3); writeInt(mime.length); write(mime.toByteArray()); writeInt(0)
            writeInt(0); writeInt(0); writeInt(0); writeInt(0); writeInt(jpeg.size); write(jpeg)
        }
        return Base64.getEncoder().encodeToString(bos.toByteArray())
    }

    fun pictureData(base64: String): ByteArray? = runCatching {
        val b = java.nio.ByteBuffer.wrap(Base64.getDecoder().decode(base64))
        b.int; b.position(b.position() + 4 + b.getInt(b.position())); b.position(b.position() + 4 + b.getInt(b.position()))
        b.position(b.position() + 16); ByteArray(b.int).also { b.get(it) }
    }.getOrNull()
}
