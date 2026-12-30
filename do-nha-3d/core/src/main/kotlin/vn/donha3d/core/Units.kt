package vn.donha3d.core

import kotlinx.serialization.Serializable
import java.math.BigDecimal
import java.math.RoundingMode

@Serializable
enum class LengthUnit(val symbol: String, val perMeter: Double, val decimals: Int) {
    M("m", 1.0, 2), CM("cm", 100.0, 0), MM("mm", 1000.0, 0),
}

/** Tính bằng mét, chỉ làm tròn ở đây. Dấu phẩy thập phân theo cách viết tiếng Việt. */
object Fmt {
    fun number(v: Double, decimals: Int): String {
        if (!v.isFinite()) return "—"
        val s = BigDecimal(v).setScale(decimals, RoundingMode.HALF_UP).toPlainString().replace('.', ',')
        return if (s.startsWith("-") && s.none { it in '1'..'9' }) s.drop(1) else s
    }

    /**
     * Số đo AR hiển thị tới 1 cm: đo bằng camera chưa có dữ liệu kiểm chứng để viết tới mm.
     * [fine] dùng cho số nhập từ thước thép hoặc máy laser.
     */
    fun length(m: Double, unit: LengthUnit, fine: Boolean = false): String {
        val v = if (fine) m else BigDecimal(m).setScale(2, RoundingMode.HALF_UP).toDouble()
        val d = if (!fine) unit.decimals else when (unit) { LengthUnit.M -> 3; LengthUnit.CM -> 1; LengthUnit.MM -> 0 }
        return "${number(v * unit.perMeter, d)} ${unit.symbol}"
    }

    fun signedLength(m: Double, unit: LengthUnit) = length(m, unit).let { if (m > 0.005) "+$it" else it }
    fun area(m2: Double) = "${number(m2, 2)} m²"
    fun angle(deg: Double?) = if (deg == null) "—" else "${number(deg, 1)}°"

    /** Đọc số người dùng gõ, chấp nhận cả dấu phẩy và dấu chấm thập phân. */
    fun parse(s: String): Double? = s.trim().replace(" ", "").replace(',', '.').toDoubleOrNull()?.takeIf { it.isFinite() }
}
