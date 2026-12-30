package com.vtp.shotcamera.camera

/**
 * Một ống kính. [ratio] là độ phóng so với ống chính cùng phía (tele 3× → 3).
 * [minFocus] là khoảng lấy nét gần nhất tính bằng đi-ốp (1/mét); 0 = không rõ hoặc nét cố định.
 */
data class LensInfo(val id: String, val front: Boolean, val label: String, val eqFocal: Float?, val focalMm: Float? = null, val ratio: Float = 1f, val minFocus: Float = 0f)

object LensPicker {
    private const val TELE = 1.3f

    /**
     * Chọn ống kính cho mức zoom tính theo ống chính.
     *
     * Nhiều máy tự đổi ống kính bên trong khi zoom, khi đó [observed] (độ phóng quang học đang thật sự dùng) đã bằng
     * ống tele và không cần làm gì. Máy tách ống tele thành camera riêng thì ứng dụng phải tự chuyển, nếu không ảnh
     * chỉ là cắt nhỏ từ ống chính rồi phóng to nên mờ.
     *
     * @param open các ống cùng phía mà máy mở cho ứng dụng, gồm cả ống chính.
     * @param focus khoảng lấy nét hiện tại (đi-ốp), null nếu không biết.
     */
    fun pick(zoom: Float, open: List<LensInfo>, main: LensInfo, mainMinZoom: Float, current: LensInfo, observed: Float, focus: Float?): LensInfo {
        if (zoom < mainMinZoom * 0.98f) return open.filter { it.ratio < 0.9f }.minByOrNull { it.ratio } ?: main
        val tele = open.filter { it.ratio >= TELE && it.ratio <= zoom * 1.02f }.maxByOrNull { it.ratio } ?: return main
        if (current.id == main.id && observed >= tele.ratio * 0.85f) return main
        if (focus != null && tele.minFocus > 0f) {
            // Vật quá gần, ống tele không lấy nét được. Hai ngưỡng khác nhau để không nhảy qua lại.
            val limit = if (current.id == tele.id) tele.minFocus * 0.98f else tele.minFocus * 0.85f
            if (focus >= limit) return main
        }
        return tele
    }
}
