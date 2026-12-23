package com.vtp.shotcamera.imaging

import com.vtp.shotcamera.data.JobInfo
import com.vtp.shotcamera.data.Profile
import com.vtp.shotcamera.data.Project
import com.vtp.shotcamera.data.TimeSource
import com.vtp.shotcamera.location.GeoFix
import com.vtp.shotcamera.watermark.FieldKey
import com.vtp.shotcamera.watermark.WatermarkValues
import java.time.DayOfWeek
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.abs

/** Sự kiện của một lần chụp. Trường null = không có dữ liệu, tuyệt đối không điền thay. */
data class CaptureFacts(
    val takenAt: Long?,
    val timeSource: TimeSource,
    val fix: GeoFix?,
    val heading: Float?,
    val code: String,
    val seq: Int,
    val mapFile: String = "",
)

object Values {
    val ZONE: ZoneId = ZoneId.of("Asia/Ho_Chi_Minh")
    private val DAYS = mapOf(
        DayOfWeek.MONDAY to "Thứ Hai", DayOfWeek.TUESDAY to "Thứ Ba", DayOfWeek.WEDNESDAY to "Thứ Tư", DayOfWeek.THURSDAY to "Thứ Năm",
        DayOfWeek.FRIDAY to "Thứ Sáu", DayOfWeek.SATURDAY to "Thứ Bảy", DayOfWeek.SUNDAY to "Chủ Nhật",
    )
    private val DIRS = listOf("Bắc", "Đông Bắc", "Đông", "Đông Nam", "Nam", "Tây Nam", "Tây", "Tây Bắc")

    fun date(ms: Long): String = fmt("dd/MM/yyyy", ms)
    fun dateTime(ms: Long): String = fmt("dd/MM/yyyy HH:mm:ss", ms)
    fun fmt(p: String, ms: Long): String = DateTimeFormatter.ofPattern(p).format(Instant.ofEpochMilli(ms).atZone(ZONE))
    fun decimal(lat: Double, lng: Double) = "%.6f, %.6f".format(Locale.US, lat, lng)

    fun dms(lat: Double, lng: Double): String {
        fun one(v: Double, p: Char, n: Char): String {
            val t = Math.round(abs(v) * 36000) // phần mười giây, tránh hiện 60.0"
            return "%d°%02d'%04.1f\"%c".format(Locale.US, t / 36000, t / 600 % 60, t % 600 / 10.0, if (v >= 0) p else n)
        }
        return one(lat, 'N', 'S') + " " + one(lng, 'E', 'W')
    }

    fun direction(h: Float) = "%.0f° %s".format(h, DIRS[((h + 22.5f) / 45f).toInt().mod(8)])

    fun resolve(facts: CaptureFacts, profile: Profile, job: JobInfo, project: Project?): WatermarkValues {
        val z = facts.takenAt?.let { Instant.ofEpochMilli(it).atZone(ZONE) }
        val fix = facts.fix
        val fields = buildMap {
            fun put(k: FieldKey, v: String?) { if (!v.isNullOrBlank()) this[k] = v }
            put(FieldKey.PROJECT, project?.name)
            put(FieldKey.SITE, project?.site)
            put(FieldKey.INVESTOR, project?.investor)
            put(FieldKey.CONTRACTOR, project?.contractor)
            put(FieldKey.SUBCONTRACTOR, project?.subcontractor)
            put(FieldKey.CONSULTANT, project?.consultant)
            put(FieldKey.WORK_ITEM, job.workItem)
            put(FieldKey.AREA, job.area)
            put(FieldKey.DEVICE, job.device)
            put(FieldKey.TASK, job.task)
            put(FieldKey.UNIT_NAME, job.unitName)
            put(FieldKey.QUANTITY, job.quantity)
            put(FieldKey.STATUS, job.status)
            put(FieldKey.NOTE, job.note)
            put(FieldKey.PERSON, profile.name)
            put(FieldKey.TITLE, profile.title)
            put(FieldKey.COMPANY, profile.company)
            put(FieldKey.DEPARTMENT, listOf(profile.department, profile.room).firstOrNull { it.isNotBlank() })
            put(FieldKey.TIMEZONE, "GMT+7 Asia/Ho_Chi_Minh")
            put(FieldKey.CODE, facts.code)
            put(FieldKey.SEQ, facts.seq.takeIf { it > 0 }?.let { "%04d".format(it) })
            put(FieldKey.HEADING, facts.heading?.let(::direction))
            if (fix != null) {
                // Ngoại tuyến chưa tra được địa chỉ thì hiện tọa độ thay vì bỏ trống
                put(FieldKey.ADDRESS, fix.address ?: decimal(fix.lat, fix.lng))
                put(FieldKey.COORDS, decimal(fix.lat, fix.lng))
                put(FieldKey.COORDS_DMS, dms(fix.lat, fix.lng))
                put(FieldKey.ALTITUDE, fix.altitude?.let { "%.0f m".format(it) })
                put(FieldKey.ACCURACY, fix.accuracy?.let { "±%.0f m".format(it) })
            }
        }
        val qr = listOfNotNull(
            facts.code, z?.let { dateTime(facts.takenAt) }, fix?.let { decimal(it.lat, it.lng) },
            project?.display, job.workItem.takeIf { it.isNotBlank() },
        ).joinToString("\n")
        return WatermarkValues(
            time = z?.let { DateTimeFormatter.ofPattern("HH:mm").format(it) }.orEmpty(),
            seconds = z?.let { DateTimeFormatter.ofPattern(":ss").format(it) }.orEmpty(),
            date = z?.let { DateTimeFormatter.ofPattern("dd/MM/yyyy").format(it) }.orEmpty(),
            weekday = z?.let { DAYS[it.dayOfWeek] }.orEmpty(),
            timeNote = when (facts.timeSource) {
                TimeSource.MISSING -> "Ảnh không có thời gian chụp"
                TimeSource.MANUAL -> "(thời gian nhập tay)"
                else -> ""
            },
            fields = fields, qr = qr, mapFile = facts.mapFile,
        )
    }
}
