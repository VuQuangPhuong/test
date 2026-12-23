package com.vtp.shotcamera.location

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.Address
import android.location.Geocoder
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Looper
import androidx.core.content.ContextCompat
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import java.util.Locale
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.coroutines.resume
import kotlin.math.abs

data class GeoFix(
    val lat: Double,
    val lng: Double,
    val accuracy: Float?,
    val altitude: Double?,
    val time: Long,
    val address: String? = null,
    val mock: Boolean = false,
    val fromExif: Boolean = false,
) {
    fun distanceTo(o: GeoFix) = distance(lat, lng, o.lat, o.lng)

    companion object {
        fun distance(a: Double, b: Double, c: Double, d: Double) = FloatArray(1).also { Location.distanceBetween(a, b, c, d, it) }[0]
    }
}

/** Fused Location Provider khi máy có Google Play Services, ngược lại dùng LocationManager. */
@Singleton
class LocationRepository @Inject constructor(
    @param:ApplicationContext private val context: Context,
    private val scope: CoroutineScope,
) {
    private val _fix = MutableStateFlow<GeoFix?>(null)
    val fix: StateFlow<GeoFix?> = _fix

    private val manager = context.getSystemService(LocationManager::class.java)
    private val hasPlay by lazy { GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context) == ConnectionResult.SUCCESS }
    private val fused by lazy { LocationServices.getFusedLocationProviderClient(context) }
    private var running = false
    private var geocoding: Job? = null
    private var lastAddress: Pair<GeoFix, String>? = null

    private val callback = object : LocationCallback() {
        override fun onLocationResult(r: LocationResult) { r.lastLocation?.let(::accept) }
    }

    // API 29 vẫn gọi các hàm này nên phải có thân rỗng
    private val listener = object : LocationListener {
        override fun onLocationChanged(l: Location) = accept(l)
        override fun onProviderEnabled(provider: String) = Unit
        override fun onProviderDisabled(provider: String) = Unit
        @Deprecated("Cần cho Android 10")
        override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit
    }

    fun permitted() = listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
        .any { ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED }

    fun enabled() = manager.isLocationEnabled

    @SuppressLint("MissingPermission")
    fun start() {
        if (running || !permitted()) return
        running = true
        if (hasPlay) {
            fused.lastLocation.addOnSuccessListener { it?.let(::accept) }
            fused.requestLocationUpdates(
                LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 2000).setMinUpdateIntervalMillis(1000).build(),
                callback, Looper.getMainLooper(),
            )
        } else {
            for (p in manager.getProviders(true)) {
                if (p == LocationManager.PASSIVE_PROVIDER) continue
                runCatching {
                    manager.getLastKnownLocation(p)?.let(::accept)
                    manager.requestLocationUpdates(p, 2000L, 0f, listener, Looper.getMainLooper())
                }
            }
        }
    }

    fun stop() {
        if (!running) return
        running = false
        if (hasPlay) fused.removeLocationUpdates(callback) else manager.removeUpdates(listener)
    }

    private fun accept(l: Location) {
        val old = _fix.value
        // Không để vị trí mạng kém chính xác ghi đè GPS tốt còn mới
        if (old != null && l.time - old.time < 10_000 && l.hasAccuracy() && old.accuracy != null && l.accuracy > old.accuracy * 1.5f + 5) return
        if (old != null && l.time < old.time) return
        @Suppress("DEPRECATION")
        val mock = if (Build.VERSION.SDK_INT >= 31) l.isMock else l.isFromMockProvider
        val f = GeoFix(l.latitude, l.longitude, l.accuracy.takeIf { l.hasAccuracy() }, l.altitude.takeIf { l.hasAltitude() }, l.time, mock = mock)
        val known = lastAddress?.takeIf { it.first.distanceTo(f) < 30 }
        _fix.value = f.copy(address = known?.second)
        if (known == null && geocoding?.isActive != true) geocoding = scope.launch(Dispatchers.IO) {
            val a = address(f.lat, f.lng) ?: return@launch
            lastAddress = f to a
            _fix.update { if (it != null && it.distanceTo(f) < 30) it.copy(address = a) else it }
        }
    }

    /** Địa chỉ từ dịch vụ Geocoder của hệ thống; null khi ngoại tuyến hoặc không có dịch vụ. */
    suspend fun address(lat: Double, lng: Double): String? {
        if (!Geocoder.isPresent()) return null
        val g = Geocoder(context, Locale.forLanguageTag("vi-VN"))
        val a: Address? = withTimeoutOrNull(6000) {
            if (Build.VERSION.SDK_INT >= 33) suspendCancellableCoroutine { c ->
                g.getFromLocation(lat, lng, 1, object : Geocoder.GeocodeListener {
                    override fun onGeocode(r: MutableList<Address>) { if (c.isActive) c.resume(r.firstOrNull()) }
                    override fun onError(m: String?) { if (c.isActive) c.resume(null) }
                })
            } else {
                @Suppress("DEPRECATION")
                runCatching { g.getFromLocation(lat, lng, 1)?.firstOrNull() }.getOrNull()
            }
        }
        return a?.getAddressLine(0)?.let(::tidy)
    }

    companion object {
        /** Bỏ mã Plus Code, mã bưu chính và "Việt Nam" cho gọn như người Việt thường ghi. */
        fun tidy(s: String) = s.split(",").map { it.trim().replace(Regex("\\s\\d{5,6}$"), "") }
            .filterNot { it.isBlank() || it == "Việt Nam" || it == "Vietnam" || it.matches(Regex("\\d{5,6}")) || it.matches(Regex("[23456789CFGHJMPQRVWX]{4,8}\\+[23456789CFGHJMPQRVWX]{2,3}.*")) }
            .joinToString(", ")
    }
}

/** Hướng ống kính sau (0 = Bắc từ) và góc nghiêng của máy. */
@Singleton
class Orientation @Inject constructor(@param:ApplicationContext context: Context) : SensorEventListener {
    private val sm = context.getSystemService(SensorManager::class.java)
    val heading = MutableStateFlow<Float?>(null)
    val roll = MutableStateFlow(0f)

    fun start() {
        sm.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)?.let { sm.registerListener(this, it, SensorManager.SENSOR_DELAY_UI) }
        sm.getDefaultSensor(Sensor.TYPE_GRAVITY)?.let { sm.registerListener(this, it, SensorManager.SENSOR_DELAY_UI) }
    }

    fun stop() = sm.unregisterListener(this)

    private val r = FloatArray(9)
    private val m = FloatArray(9)
    private val o = FloatArray(3)

    override fun onSensorChanged(e: SensorEvent) {
        if (e.sensor.type == Sensor.TYPE_GRAVITY) {
            val a = Math.toDegrees(kotlin.math.atan2(e.values[0], e.values[1]).toDouble()).toFloat()
            if (abs(a - roll.value) > 0.3f) roll.value = a
            return
        }
        SensorManager.getRotationMatrixFromVector(r, e.values)
        SensorManager.remapCoordinateSystem(r, SensorManager.AXIS_X, SensorManager.AXIS_Z, m)
        SensorManager.getOrientation(m, o)
        val h = (Math.toDegrees(o[0].toDouble()).toFloat() + 360f) % 360f
        if (heading.value?.let { abs(it - h) > 1f } != false) heading.value = h
    }

    override fun onAccuracyChanged(s: Sensor?, a: Int) = Unit
}
