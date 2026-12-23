package com.vtp.shotcamera.watermark

import kotlinx.serialization.Serializable

enum class FieldKey(val label: String, val group: String) {
    PROJECT("Dự án", "Công trình"),
    SITE("Công trình", "Công trình"),
    INVESTOR("Chủ đầu tư", "Công trình"),
    CONTRACTOR("Tổng thầu", "Công trình"),
    SUBCONTRACTOR("Nhà thầu", "Công trình"),
    CONSULTANT("Tư vấn giám sát", "Công trình"),
    WORK_ITEM("Hạng mục", "Công việc"),
    AREA("Khu vực", "Công việc"),
    DEVICE("Mã thiết bị", "Công việc"),
    TASK("Công việc", "Công việc"),
    UNIT_NAME("Đơn vị", "Công việc"),
    QUANTITY("Khối lượng", "Công việc"),
    STATUS("Tình trạng", "Công việc"),
    NOTE("Ghi chú", "Công việc"),
    PERSON("Người chụp", "Người chụp"),
    TITLE("Chức vụ", "Người chụp"),
    COMPANY("Công ty", "Người chụp"),
    DEPARTMENT("Phòng ban", "Người chụp"),
    ADDRESS("Vị trí", "Vị trí"),
    COORDS("Tọa độ", "Vị trí"),
    COORDS_DMS("Tọa độ (độ phút giây)", "Vị trí"),
    ALTITUDE("Cao độ", "Vị trí"),
    ACCURACY("Sai số GPS", "Vị trí"),
    HEADING("Hướng chụp", "Vị trí"),
    TIMEZONE("Múi giờ", "Khác"),
    SEQ("Số thứ tự", "Khác"),
    CODE("Mã ảnh", "Khác"),
    CUSTOM("Dòng tự gõ", "Khác"),
}

@Serializable
data class FieldItem(
    val key: FieldKey,
    val on: Boolean = true,
    val showLabel: Boolean = true,
    val highlight: Boolean = false,
    /** Nhãn thay thế; với trường CUSTOM đây là tên trường. */
    val label: String = "",
    /** Chữ cố định do người dùng gõ, thay cho dữ liệu tự động; bị bỏ qua với dòng GPS, thời gian, mã ảnh. */
    val value: String = "",
    val uid: Int = 0,
)

/** Người dùng được tự gõ nội dung. Dòng lấy từ GPS, đồng hồ, bộ đếm thì không, để watermark luôn đúng sự thật. */
val FieldKey.editable get() = this == FieldKey.CUSTOM || (group != "Vị trí" && group != "Khác")

data class FieldText(val prefix: String, val text: String)

/**
 * Nội dung thật sự sẽ in của một dòng, null nếu không có gì để in. Bộ vẽ và màn hình thiết kế cùng dùng hàm này
 * nên xem trước luôn giống ảnh chụp. Dòng chỉ có nhãn do người dùng gõ thì in chính nhãn đó.
 */
fun FieldItem.content(v: WatermarkValues): FieldText? {
    val auto = v.fields[key].orEmpty()
    val body = if (key.editable) value.ifBlank { auto } else auto
    return when {
        body.isNotBlank() -> FieldText(if (showLabel) label.ifBlank { if (key == FieldKey.CUSTOM) "" else key.label } else "", body)
        key.editable && label.isNotBlank() -> FieldText("", label)
        else -> null
    }
}

enum class Layout(val label: String) {
    CLOCK("Giờ lớn"), CARD("Thẻ có tiêu đề"), LINE("Một dòng"), BADGE("Nhãn chấm công"),
}

enum class FontChoice(val label: String) { CONDENSED("Roboto Condensed"), NARROW("Barlow Condensed"), WIDE("Be Vietnam Pro") }

@Serializable
data class LogoItem(
    val file: String,
    /** 0 = sát trái/trên, 1 = sát phải/dưới. */
    val x: Float = 0f,
    val y: Float = 0f,
    /** Chiều rộng so với cạnh ngắn của ảnh. */
    val size: Float = 0.24f,
    val alpha: Float = 1f,
)

enum class MarkKind(val label: String) { ARROW("Mũi tên"), RECT("Khung"), OVAL("Khoanh"), PEN("Vẽ tay"), TEXT("Chữ"), COVER("Che") }

/** Chú thích vẽ trên một ảnh cụ thể. [pts] là cặp x, y theo tỉ lệ khung ảnh nên đúng ở mọi độ phân giải. */
@Serializable
data class Mark(
    val kind: MarkKind,
    val pts: List<Float>,
    val color: Long = 0xFFE53935,
    /** Bề dày nét theo phần nghìn cạnh ngắn; với chữ là cỡ chữ. */
    val width: Float = 7f,
    val text: String = "",
)

@Serializable
data class WatermarkConfig(
    val id: String,
    val name: String,
    val layout: Layout = Layout.CLOCK,
    val heading: String = "",
    val subheading: String = "",
    val showTime: Boolean = true,
    val showSeconds: Boolean = false,
    val showDate: Boolean = true,
    val showWeekday: Boolean = true,
    val fields: List<FieldItem> = emptyList(),
    val x: Float = 0f,
    val y: Float = 1f,
    val scale: Float = 1f,
    val maxWidth: Float = 0.62f,
    val font: FontChoice = FontChoice.CONDENSED,
    val textColor: Long = 0xFFFFFFFF,
    val highlightColor: Long = 0xFFFFC400,
    val accentColor: Long = 0xFFFF8A00,
    val bgColor: Long = 0xFF000000,
    val bgAlpha: Float = 0.4f,
    val corner: Float = 10f,
    val shadow: Boolean = true,
    val outline: Boolean = false,
    /** 0 trái, 1 giữa, 2 phải */
    val align: Int = 0,
    val lineSpacing: Float = 1.15f,
    val logos: List<LogoItem> = emptyList(),
    val showMap: Boolean = false,
    val showQr: Boolean = false,
    /** Chỉ dùng cho từng ảnh, không bao giờ nằm trong mẫu. */
    val marks: List<Mark> = emptyList(),
)

/** Giá trị đã xác định cho một ảnh; chuỗi rỗng nghĩa là không có dữ liệu và dòng đó không được vẽ. */
@Serializable
data class WatermarkValues(
    val time: String = "",
    val seconds: String = "",
    val date: String = "",
    val weekday: String = "",
    val timeNote: String = "",
    val fields: Map<FieldKey, String> = emptyMap(),
    val qr: String = "",
    val mapFile: String = "",
)

object Templates {
    private fun f(vararg k: FieldKey) = k.map { FieldItem(it) }
    private fun bare(vararg k: FieldKey) = k.map { FieldItem(it, showLabel = false) }
    private fun hi(k: FieldKey) = FieldItem(k, highlight = true)

    val all: List<WatermarkConfig> = run {
        listOf(
            WatermarkConfig(
                "site", "Hiện trường", Layout.CLOCK, accentColor = 0xFF1B6FC2, bgAlpha = 0f,
                fields = bare(FieldKey.ADDRESS) + FieldItem(FieldKey.NOTE),
            ),
            WatermarkConfig(
                "work", "Công việc", Layout.CLOCK, heading = "{COMPANY}", subheading = "{DEPARTMENT}", showSeconds = true,
                fields = listOf(hi(FieldKey.PROJECT)) + f(FieldKey.SITE, FieldKey.WORK_ITEM, FieldKey.TASK, FieldKey.UNIT_NAME,
                    FieldKey.PERSON, FieldKey.ADDRESS, FieldKey.COORDS, FieldKey.CODE),
            ),
            WatermarkConfig("minimal", "Tối giản", Layout.LINE, bgAlpha = 0f, fields = emptyList()),
            WatermarkConfig("modern", "Hiện đại", Layout.CLOCK, font = FontChoice.WIDE, corner = 22f, accentColor = 0xFFFFC400, fields = bare(FieldKey.ADDRESS, FieldKey.SITE)),
            WatermarkConfig("professional", "Chuyên nghiệp", Layout.CARD, heading = "{COMPANY}", accentColor = 0xFF003865, bgAlpha = 0.55f, fields = f(FieldKey.PROJECT, FieldKey.WORK_ITEM, FieldKey.PERSON, FieldKey.ADDRESS)),
            WatermarkConfig("construction", "Thi công", Layout.CARD, heading = "HÌNH ẢNH THI CÔNG", bgAlpha = 0.5f,
                fields = listOf(hi(FieldKey.PROJECT)) + f(FieldKey.SITE, FieldKey.CONTRACTOR, FieldKey.WORK_ITEM, FieldKey.AREA, FieldKey.TASK, FieldKey.QUANTITY, FieldKey.ADDRESS)),
            WatermarkConfig("engineering", "Kỹ thuật", Layout.CARD, heading = "GHI NHẬN KỸ THUẬT", accentColor = 0xFF00788A, bgAlpha = 0.5f,
                fields = f(FieldKey.SITE, FieldKey.WORK_ITEM, FieldKey.DEVICE, FieldKey.STATUS, FieldKey.NOTE, FieldKey.COORDS)),
            WatermarkConfig("electrical", "Thiết bị điện", Layout.CARD, heading = "KIỂM TRA THIẾT BỊ ĐIỆN", accentColor = 0xFFC62828, bgAlpha = 0.5f,
                fields = listOf(hi(FieldKey.DEVICE)) + f(FieldKey.SITE, FieldKey.AREA, FieldKey.TASK, FieldKey.STATUS, FieldKey.PERSON)),
            WatermarkConfig("maintenance", "Bảo trì", Layout.CARD, heading = "BẢO TRÌ – SỬA CHỮA", accentColor = 0xFF6A4BC3, bgAlpha = 0.5f,
                fields = listOf(hi(FieldKey.DEVICE)) + f(FieldKey.SITE, FieldKey.TASK, FieldKey.STATUS, FieldKey.PERSON, FieldKey.NOTE)),
            WatermarkConfig("qc", "Kiểm soát chất lượng", Layout.CARD, heading = "QUALITY CONTROL", accentColor = 0xFF00AA13, bgAlpha = 0.5f,
                fields = f(FieldKey.PROJECT, FieldKey.WORK_ITEM, FieldKey.SUBCONTRACTOR, FieldKey.CONSULTANT, FieldKey.STATUS, FieldKey.CODE)),
            WatermarkConfig("kcs", "Nghiệm thu KCS", Layout.CARD, heading = "NGHIỆM THU KCS", bgAlpha = 0.55f, showQr = true,
                fields = listOf(hi(FieldKey.WORK_ITEM)) + f(FieldKey.PROJECT, FieldKey.SITE, FieldKey.DEVICE, FieldKey.QUANTITY, FieldKey.STATUS, FieldKey.PERSON, FieldKey.CODE)),
            WatermarkConfig("attendance", "Chấm công", Layout.BADGE, heading = "ĐIỂM DANH", accentColor = 0xFFFFC400, fields = bare(FieldKey.PERSON, FieldKey.COMPANY, FieldKey.ADDRESS)),
            WatermarkConfig("safety", "An toàn", Layout.CARD, heading = "AN TOÀN LAO ĐỘNG", accentColor = 0xFFD84315, bgAlpha = 0.55f,
                fields = f(FieldKey.SITE, FieldKey.AREA, FieldKey.STATUS, FieldKey.NOTE, FieldKey.PERSON, FieldKey.ADDRESS)),
            WatermarkConfig("delivery", "Giao nhận vật tư", Layout.CARD, heading = "GIAO NHẬN VẬT TƯ", accentColor = 0xFF795548, bgAlpha = 0.55f,
                fields = f(FieldKey.SITE, FieldKey.SUBCONTRACTOR, FieldKey.DEVICE, FieldKey.QUANTITY, FieldKey.STATUS, FieldKey.PERSON, FieldKey.CODE)),
            WatermarkConfig("gps", "Bản đồ GPS", Layout.CLOCK, showMap = true, bgAlpha = 0.45f,
                fields = bare(FieldKey.ADDRESS) + f(FieldKey.COORDS, FieldKey.ACCURACY, FieldKey.ALTITUDE, FieldKey.HEADING)),
            WatermarkConfig("daily", "Báo cáo ngày", Layout.CARD, heading = "BÁO CÁO NGÀY", accentColor = 0xFF003865, bgAlpha = 0.5f,
                fields = f(FieldKey.PROJECT, FieldKey.SITE, FieldKey.TASK, FieldKey.QUANTITY, FieldKey.PERSON, FieldKey.SEQ)),
            WatermarkConfig("beforeafter", "Trước – Sau", Layout.BADGE, heading = "{STATUS}", fields = bare(FieldKey.SITE, FieldKey.WORK_ITEM, FieldKey.NOTE)),
            WatermarkConfig("solar", "Điện mặt trời", Layout.CARD, heading = "NHÀ MÁY ĐIỆN MẶT TRỜI", accentColor = 0xFFEF9F00, bgAlpha = 0.5f,
                fields = f(FieldKey.PROJECT, FieldKey.AREA, FieldKey.DEVICE, FieldKey.TASK, FieldKey.STATUS, FieldKey.PERSON, FieldKey.COORDS)),
            WatermarkConfig("wind", "Điện gió", Layout.CARD, heading = "NHÀ MÁY ĐIỆN GIÓ", accentColor = 0xFF0288D1, bgAlpha = 0.5f,
                fields = f(FieldKey.PROJECT, FieldKey.DEVICE, FieldKey.TASK, FieldKey.STATUS, FieldKey.HEADING, FieldKey.PERSON, FieldKey.COORDS)),
            WatermarkConfig("hydro", "Thủy điện", Layout.CARD, heading = "NHÀ MÁY THỦY ĐIỆN", accentColor = 0xFF00695C, bgAlpha = 0.5f,
                fields = f(FieldKey.PROJECT, FieldKey.AREA, FieldKey.DEVICE, FieldKey.TASK, FieldKey.STATUS, FieldKey.ALTITUDE, FieldKey.PERSON)),
            WatermarkConfig("personal", "Cá nhân", Layout.CLOCK, bgAlpha = 0f, accentColor = 0xFFFFFFFF, fields = emptyList()),
        )
    }
}
