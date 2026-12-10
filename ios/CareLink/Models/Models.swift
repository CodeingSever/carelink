import Foundation

// MARK: - ผู้ใช้งาน

struct User: Codable, Identifiable, Equatable {
    let id: String
    let role: String
    let name: String
    // ผู้ใช้ที่สมัครผ่าน Google ไม่มีเบอร์โทร จึงต้องเป็น optional
    let phone: String?
    var address: String?
    var lat: Double?
    var lng: Double?

    var roleLabel: String {
        switch role {
        case "family": return "ครอบครัว"
        case "caregiver": return "ผู้ดูแล"
        case "admin": return "แอดมิน"
        default: return role
        }
    }
}

struct CaregiverProfile: Codable, Equatable {
    let userId: String
    let skills: [String]
    let hourlyRate: Double
    let bio: String?
    let yearsExperience: Int?
    let verified: Bool
    let verificationStatus: String
    let ratingAvg: Double
    let ratingCount: Int
}

// MARK: - ผู้ดูแล (สำหรับหน้าค้นหา/โปรไฟล์)

struct Caregiver: Codable, Identifiable, Equatable {
    let id: String
    let name: String
    let address: String?
    let skills: [String]
    let hourlyRate: Double
    let bio: String?
    let yearsExperience: Int?
    let verified: Bool
    let verificationStatus: String
    let ratingAvg: Double
    let ratingCount: Int
    let distanceKm: Double?
}

struct Review: Codable, Identifiable, Equatable {
    let id: String
    let rating: Int
    let comment: String
    let createdAt: String
    let familyName: String
}

// MARK: - การจอง

struct Booking: Codable, Identifiable, Equatable {
    let id: String
    let familyId: String
    let caregiverId: String
    let date: String
    let startTime: String
    let hours: Double
    let notes: String?
    let amount: Double
    let commission: Double
    let caregiverPayout: Double
    let status: String
    let familyName: String
    let caregiverName: String
    let alreadyReviewed: Bool

    var statusLabel: String {
        switch status {
        case "pending": return "รอผู้ดูแลตอบรับ"
        case "accepted": return "ยืนยันแล้ว"
        case "completed": return "ให้บริการเสร็จสิ้น"
        case "paid": return "ชำระเงินแล้ว"
        case "declined": return "ผู้ดูแลปฏิเสธ"
        case "cancelled": return "ยกเลิกแล้ว"
        default: return status
        }
    }

    /// จัดกลุ่มว่ายังดำเนินการอยู่หรือจบแล้ว
    var isActive: Bool {
        ["pending", "accepted", "completed"].contains(status)
    }
}

// MARK: - โครงสร้าง response จาก API

struct LoginResponse: Codable {
    let token: String
    let user: User
}

// ผลลัพธ์จาก POST /auth/google — มี 2 รูปแบบ: เข้าสู่ระบบได้เลย (token+user)
// หรือเป็นบัญชีใหม่ที่ต้องเลือกบทบาทก่อน (needsProfile+signupToken+suggested)
struct GoogleAuthResponse: Codable {
    let token: String?
    let user: User?
    let isNewUser: Bool?
    let needsProfile: Bool?
    let signupToken: String?
    let suggested: GoogleSuggested?
}

struct GoogleSuggested: Codable {
    let name: String?
    let email: String?
    let avatarUrl: String?
}

struct MeResponse: Codable {
    let user: User
    let profile: CaregiverProfile?
}

struct CaregiverListResponse: Codable {
    let caregivers: [Caregiver]
}

struct CaregiverDetailResponse: Codable {
    let caregiver: Caregiver
    let reviews: [Review]
}

struct BookingListResponse: Codable {
    let bookings: [Booking]
}

struct BookingResponse: Codable {
    let booking: Booking
}

struct SkillsResponse: Codable {
    let skills: [String]
}

struct APIErrorBody: Codable {
    let error: String
}
