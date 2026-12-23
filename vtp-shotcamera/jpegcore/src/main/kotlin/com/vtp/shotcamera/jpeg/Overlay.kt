package com.vtp.shotcamera.jpeg

/**
 * Lớp phủ (watermark) trong hệ tọa độ pixel ĐÃ LƯU của file, tức là trước khi áp dụng hướng xoay EXIF.
 * Được vẽ theo từng dải ngang để ảnh 200MP không bao giờ phải nằm trọn trong RAM.
 */
interface Overlay {
    /** false nếu chắc chắn không có pixel nào trong dải [y0, y1) – cho phép bỏ qua cả dải. */
    fun intersects(y0: Int, y1: Int): Boolean

    /** Ghi ARGB không nhân trước (non-premultiplied) cho dải [y0, y0+h), rộng [width], vào [out]. */
    fun render(y0: Int, h: Int, width: Int, out: IntArray)
}

class UnsupportedJpegException(message: String) : Exception(message)

class CancelledTranscodeException : Exception("Đã hủy")

/** Trả về false để hủy tác vụ. */
fun interface Progress {
    fun update(fraction: Float): Boolean
}
