package com.vtp.shotcamera.jpeg

/** Bảng Huffman JPEG: [counts] gồm 16 phần tử (số mã theo độ dài 1..16), [symbols] theo thứ tự mã. */
internal class HuffmanTable(val counts: IntArray, val symbols: IntArray) {
    // Bộ mã hóa
    val code = IntArray(256)
    val size = IntArray(256)

    // Bộ giải mã: tra nhanh 10 bit, phần dài hơn dùng maxCode
    val fast = IntArray(1 shl FAST_BITS) // (len shl 8) or symbol, 0 = không có
    val maxCode = IntArray(18)
    val valOffset = IntArray(17)

    init {
        var c = 0
        var k = 0
        for (len in 1..16) {
            valOffset[len] = k - c
            repeat(counts[len - 1]) {
                val sym = symbols[k]
                if (c >= (1 shl len)) throw UnsupportedJpegException("Bảng Huffman không hợp lệ")
                code[sym] = c
                size[sym] = len
                if (len <= FAST_BITS) {
                    val shift = FAST_BITS - len
                    for (i in 0 until (1 shl shift)) fast[(c shl shift) or i] = (len shl 8) or sym
                }
                c++
                k++
            }
            maxCode[len] = if (counts[len - 1] > 0) c - 1 else -1
            c = c shl 1
        }
        maxCode[17] = Int.MAX_VALUE
    }

    fun contains(sym: Int) = size[sym] != 0

    companion object {
        const val FAST_BITS = 10

        val DC_SYMBOLS = IntArray(12) { it }
        val AC_SYMBOLS: IntArray = buildList {
            add(0x00); add(0xF0)
            for (run in 0..15) for (s in 1..10) add((run shl 4) or s)
        }.toIntArray()

        /**
         * Khối bị watermark che có thể cần ký hiệu mà bảng tối ưu của máy ảnh không có.
         * Suy ngược tần suất từ độ dài mã cũ rồi dựng lại bảng đủ ký hiệu, gần tối ưu như cũ.
         */
        fun completed(table: HuffmanTable, required: IntArray): HuffmanTable {
            if (required.all(table::contains)) return table
            val freq = LongArray(257)
            for (s in 0 until 256) if (table.contains(s)) freq[s] = 1L shl (24 - table.size[s])
            for (s in required) if (freq[s] == 0L) freq[s] = 1
            return fromFrequencies(freq)
        }

        /** Phụ lục K.2 của ITU-T T.81: mã Huffman tối ưu, giới hạn 16 bit, không dùng mã toàn bit 1. */
        fun fromFrequencies(input: LongArray): HuffmanTable {
            val freq = input.copyOf(257)
            freq[256] = 1
            val codeSize = IntArray(257)
            val others = IntArray(257) { -1 }
            while (true) {
                var c1 = -1
                var c2 = -1
                for (i in 0..256) if (freq[i] > 0 && (c1 < 0 || freq[i] <= freq[c1])) c1 = i
                for (i in 0..256) if (i != c1 && freq[i] > 0 && (c2 < 0 || freq[i] <= freq[c2])) c2 = i
                if (c2 < 0) break
                freq[c1] += freq[c2]
                freq[c2] = 0
                var a = c1
                codeSize[a]++
                while (others[a] >= 0) { a = others[a]; codeSize[a]++ }
                others[a] = c2
                var b = c2
                codeSize[b]++
                while (others[b] >= 0) { b = others[b]; codeSize[b]++ }
            }
            val bits = IntArray(258)
            for (i in 0..256) if (codeSize[i] > 0) bits[codeSize[i]]++
            for (i in 257 downTo 17) {
                while (bits[i] > 0) {
                    var j = i - 2
                    while (bits[j] == 0) j--
                    bits[i] -= 2
                    bits[i - 1]++
                    bits[j + 1] += 2
                    bits[j]--
                }
            }
            var i = 16
            while (bits[i] == 0) i--
            bits[i]--
            val symbols = buildList {
                for (len in 1..257) for (s in 0..255) if (codeSize[s] == len) add(s)
            }.toIntArray()
            return HuffmanTable(IntArray(16) { bits[it + 1] }, symbols)
        }

        private fun hex(s: String) = IntArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16) }

        val STD_DC_LUMA = HuffmanTable(intArrayOf(0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0), DC_SYMBOLS)
        val STD_DC_CHROMA = HuffmanTable(intArrayOf(0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0), DC_SYMBOLS)
        val STD_AC_LUMA = HuffmanTable(
            intArrayOf(0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d),
            hex(
                "01020300041105122131410613516107227114328191a1082342b1c11552d1f0" +
                    "2433627282090a161718191a25262728292a3435363738393a43444546474849" +
                    "4a535455565758595a636465666768696a737475767778797a83848586878889" +
                    "8a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5" +
                    "c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8" +
                    "f9fa",
            ),
        )
        val STD_AC_CHROMA = HuffmanTable(
            intArrayOf(0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77),
            hex(
                "0001020311040521310612415107617113223281081442" + "91a1b1c109233352f0" +
                    "156272d10a162434e125f11718191a262728292a35363738393a434445464748" +
                    "494a535455565758595a636465666768696a737475767778797a828384858687" +
                    "88898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3" +
                    "c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8" +
                    "f9fa",
            ),
        )
    }
}
