package com.carelink.app.data

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

class ApiException(message: String) : Exception(message)

/**
 * เรียก API ของ CareLink โดยใช้ HttpURLConnection ล้วน (ไม่พึ่ง Retrofit/OkHttp)
 * เพื่อให้โปรเจกต์เบาและไม่ต้องดาวน์โหลด dependency เพิ่มระหว่างสร้างโปรเจกต์
 *
 * ค่าเริ่มต้นชี้ไปที่ 10.0.2.2 ซึ่งเป็นที่อยู่พิเศษที่ Android Emulator ใช้แทน
 * "localhost ของเครื่อง Mac ที่รันอยู่" — ถ้ารันบนมือถือจริงต้องเปลี่ยนเป็น IP ของ Mac
 */
class ApiClient(context: Context) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("carelink_prefs", Context.MODE_PRIVATE)

    var baseUrl: String
        get() = prefs.getString("base_url", "http://10.0.2.2:4000") ?: "http://10.0.2.2:4000"
        set(value) = prefs.edit().putString("base_url", value).apply()

    var token: String?
        get() = prefs.getString("token", null)
        set(value) {
            if (value == null) prefs.edit().remove("token").apply()
            else prefs.edit().putString("token", value).apply()
        }

    private suspend fun request(
        path: String,
        method: String = "GET",
        body: JSONObject? = null,
        authenticated: Boolean = true,
    ): JSONObject = withContext(Dispatchers.IO) {
        val url = URL(baseUrl + "/api" + path)
        val conn = url.openConnection() as HttpURLConnection
        try {
            conn.requestMethod = method
            conn.setRequestProperty("Content-Type", "application/json")
            conn.connectTimeout = 15000
            conn.readTimeout = 15000
            if (authenticated) {
                token?.let { conn.setRequestProperty("Authorization", "Bearer $it") }
            }
            if (body != null) {
                conn.doOutput = true
                OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { it.write(body.toString()) }
            }

            val status = conn.responseCode
            val stream = if (status in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.let {
                BufferedReader(InputStreamReader(it, Charsets.UTF_8)).use { r -> r.readText() }
            } ?: ""

            if (status !in 200..299) {
                val msg = try {
                    JSONObject(text).optString("error", "เกิดข้อผิดพลาด ($status)")
                } catch (e: Exception) {
                    "เกิดข้อผิดพลาด ($status)"
                }
                throw ApiException(msg)
            }
            if (text.isBlank()) JSONObject() else JSONObject(text)
        } catch (e: ApiException) {
            throw e
        } catch (e: Exception) {
            android.util.Log.e("CareLinkApi", "request failed: $method $path", e)
            throw ApiException("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ (${baseUrl})\nตรวจสอบว่ารัน 'npm start' อยู่ และตั้งค่าที่อยู่เซิร์ฟเวอร์ถูกต้อง")
        } finally {
            conn.disconnect()
        }
    }

    // ---------- สมาชิก ----------

    suspend fun login(phone: String, password: String): Pair<String, User> {
        val res = request(
            "/auth/login", "POST",
            JSONObject().put("phone", phone).put("password", password),
            authenticated = false
        )
        val t = res.getString("token")
        token = t
        return t to User.fromJson(res.getJSONObject("user"))
    }

    suspend fun register(payload: JSONObject): Pair<String, User> {
        val res = request("/auth/register", "POST", payload, authenticated = false)
        val t = res.getString("token")
        token = t
        return t to User.fromJson(res.getJSONObject("user"))
    }

    suspend fun me(): Pair<User, CaregiverProfile?> {
        val res = request("/auth/me")
        val profile = if (res.has("profile") && !res.isNull("profile")) {
            CaregiverProfile.fromJson(res.getJSONObject("profile"))
        } else null
        return User.fromJson(res.getJSONObject("user")) to profile
    }

    suspend fun skills(): List<String> {
        val res = request("/auth/skills", authenticated = false)
        val arr = res.getJSONArray("skills")
        return (0 until arr.length()).map { arr.getString(it) }
    }

    fun logout() { token = null }

    // ---------- ค้นหาผู้ดูแล ----------

    suspend fun searchCaregivers(
        q: String = "",
        maxPrice: String = "",
        verifiedOnly: Boolean = true,
        sortBy: String = "rating",
        lat: Double? = null,
        lng: Double? = null,
    ): List<Caregiver> {
        val params = mutableListOf("verifiedOnly=$verifiedOnly", "sortBy=$sortBy")
        if (q.isNotBlank()) params += "q=" + URLEncoder.encode(q, "UTF-8")
        if (maxPrice.isNotBlank()) params += "maxPrice=$maxPrice"
        if (lat != null && lng != null) { params += "lat=$lat"; params += "lng=$lng" }
        val res = request("/caregivers?" + params.joinToString("&"))
        val arr: JSONArray = res.getJSONArray("caregivers")
        return (0 until arr.length()).map { Caregiver.fromJson(arr.getJSONObject(it)) }
    }

    suspend fun caregiverDetail(id: String, lat: Double? = null, lng: Double? = null): Pair<Caregiver, List<Review>> {
        var path = "/caregivers/$id"
        if (lat != null && lng != null) path += "?lat=$lat&lng=$lng"
        val res = request(path)
        val reviewsArr = res.getJSONArray("reviews")
        val reviews = (0 until reviewsArr.length()).map { Review.fromJson(reviewsArr.getJSONObject(it)) }
        return Caregiver.fromJson(res.getJSONObject("caregiver")) to reviews
    }

    // ---------- การจอง ----------

    suspend fun myBookings(): List<Booking> {
        val res = request("/bookings/mine")
        val arr = res.getJSONArray("bookings")
        return (0 until arr.length()).map { Booking.fromJson(arr.getJSONObject(it)) }
    }

    suspend fun createBooking(caregiverId: String, date: String, startTime: String, hours: Int, notes: String): Booking {
        val body = JSONObject()
            .put("caregiverId", caregiverId)
            .put("date", date)
            .put("startTime", startTime)
            .put("hours", hours)
            .put("notes", notes)
        val res = request("/bookings", "POST", body)
        return Booking.fromJson(res.getJSONObject("booking"))
    }

    suspend fun bookingAction(id: String, action: String, method: String = "PATCH", extra: JSONObject? = null): Booking {
        val res = request("/bookings/$id/$action", method, extra)
        return Booking.fromJson(res.getJSONObject("booking"))
    }

    /** จ่ายด้วยบัตร (จำลอง) — ตรงกับ endpoint /bookings/:id/pay ฝั่งเซิร์ฟเวอร์ */
    suspend fun payWithCard(bookingId: String, number: String, expiry: String, cvv: String, holderName: String): Booking {
        val card = JSONObject()
            .put("number", number)
            .put("expiry", expiry)
            .put("cvv", cvv)
            .put("holderName", holderName)
        val body = JSONObject().put("method", "card").put("card", card)
        val res = request("/bookings/$bookingId/pay", "POST", body)
        return Booking.fromJson(res.getJSONObject("booking"))
    }

    // ---------- รีวิว ----------

    suspend fun submitReview(bookingId: String, rating: Int, comment: String) {
        val body = JSONObject().put("bookingId", bookingId).put("rating", rating).put("comment", comment)
        request("/reviews", "POST", body)
    }
}
