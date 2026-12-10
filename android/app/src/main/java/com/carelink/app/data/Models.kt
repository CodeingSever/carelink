package com.carelink.app.data

import org.json.JSONArray
import org.json.JSONObject

// โมเดลข้อมูลฝั่งแอป — แปลงจาก JSON ที่ API ส่งกลับมาโดยตรง (ไม่ใช้ไลบรารี serialization
// เพิ่มเติม เพื่อให้โปรเจกต์เบา ไม่ต้องพึ่ง dependency ภายนอกมากเกินจำเป็น)

fun JSONObject.optStringOrNull(key: String): String? = if (has(key) && !isNull(key)) getString(key) else null
fun JSONObject.optDoubleOrNull(key: String): Double? = if (has(key) && !isNull(key)) getDouble(key) else null

data class User(
    val id: String,
    val role: String,
    val name: String,
    val phone: String?,
    val email: String?,
    val address: String?,
    val lat: Double?,
    val lng: Double?,
) {
    val roleLabel: String
        get() = when (role) {
            "family" -> "ครอบครัว"
            "caregiver" -> "ผู้ดูแล"
            "admin" -> "แอดมิน"
            else -> role
        }

    companion object {
        fun fromJson(o: JSONObject) = User(
            id = o.getString("id"),
            role = o.getString("role"),
            name = o.getString("name"),
            phone = o.optStringOrNull("phone"),
            email = o.optStringOrNull("email"),
            address = o.optStringOrNull("address"),
            lat = o.optDoubleOrNull("lat"),
            lng = o.optDoubleOrNull("lng"),
        )
    }
}

data class CaregiverProfile(
    val hourlyRate: Double,
    val bio: String?,
    val yearsExperience: Int?,
    val verified: Boolean,
    val verificationStatus: String,
    val ratingAvg: Double,
    val ratingCount: Int,
) {
    companion object {
        fun fromJson(o: JSONObject) = CaregiverProfile(
            hourlyRate = o.getDouble("hourlyRate"),
            bio = o.optStringOrNull("bio"),
            yearsExperience = if (o.has("yearsExperience") && !o.isNull("yearsExperience")) o.getInt("yearsExperience") else null,
            verified = o.optBoolean("verified", false),
            verificationStatus = o.getString("verificationStatus"),
            ratingAvg = o.optDouble("ratingAvg", 0.0),
            ratingCount = o.optInt("ratingCount", 0),
        )
    }
}

data class Caregiver(
    val id: String,
    val name: String,
    val address: String?,
    val skills: List<String>,
    val hourlyRate: Double,
    val bio: String?,
    val yearsExperience: Int?,
    val verified: Boolean,
    val verificationStatus: String,
    val ratingAvg: Double,
    val ratingCount: Int,
    val distanceKm: Double?,
) {
    companion object {
        fun fromJson(o: JSONObject): Caregiver {
            val skillsArr = o.optJSONArray("skills") ?: JSONArray()
            val skills = (0 until skillsArr.length()).map { skillsArr.getString(it) }
            return Caregiver(
                id = o.getString("id"),
                name = o.getString("name"),
                address = o.optStringOrNull("address"),
                skills = skills,
                hourlyRate = o.getDouble("hourlyRate"),
                bio = o.optStringOrNull("bio"),
                yearsExperience = if (o.has("yearsExperience") && !o.isNull("yearsExperience")) o.getInt("yearsExperience") else null,
                verified = o.optBoolean("verified", false),
                verificationStatus = o.getString("verificationStatus"),
                ratingAvg = o.optDouble("ratingAvg", 0.0),
                ratingCount = o.optInt("ratingCount", 0),
                distanceKm = o.optDoubleOrNull("distanceKm"),
            )
        }
    }
}

data class Review(
    val id: String,
    val rating: Int,
    val comment: String,
    val createdAt: String,
    val familyName: String,
) {
    companion object {
        fun fromJson(o: JSONObject) = Review(
            id = o.getString("id"),
            rating = o.getInt("rating"),
            comment = o.getString("comment"),
            createdAt = o.getString("createdAt"),
            familyName = o.getString("familyName"),
        )
    }
}

data class Booking(
    val id: String,
    val familyId: String,
    val caregiverId: String,
    val date: String,
    val startTime: String,
    val hours: Double,
    val notes: String?,
    val amount: Double,
    val commission: Double,
    val caregiverPayout: Double,
    val status: String,
    val familyName: String,
    val caregiverName: String,
    val alreadyReviewed: Boolean,
    val autoAccepted: Boolean,
) {
    val statusLabel: String
        get() = when (status) {
            "pending" -> "รอผู้ดูแลตอบรับ"
            "accepted" -> "ยืนยันแล้ว"
            "completed" -> "ให้บริการเสร็จสิ้น"
            "paid" -> "ชำระเงินแล้ว"
            "declined" -> "ผู้ดูแลปฏิเสธ"
            "cancelled" -> "ยกเลิกแล้ว"
            else -> status
        }

    val isActive: Boolean
        get() = status in setOf("pending", "accepted", "completed")

    companion object {
        fun fromJson(o: JSONObject) = Booking(
            id = o.getString("id"),
            familyId = o.getString("familyId"),
            caregiverId = o.getString("caregiverId"),
            date = o.getString("date"),
            startTime = o.getString("startTime"),
            hours = o.getDouble("hours"),
            notes = o.optStringOrNull("notes"),
            amount = o.getDouble("amount"),
            commission = o.getDouble("commission"),
            caregiverPayout = o.getDouble("caregiverPayout"),
            status = o.getString("status"),
            familyName = o.optString("familyName", ""),
            caregiverName = o.optString("caregiverName", ""),
            alreadyReviewed = o.optBoolean("alreadyReviewed", false),
            autoAccepted = o.optBoolean("autoAccepted", false),
        )
    }
}
