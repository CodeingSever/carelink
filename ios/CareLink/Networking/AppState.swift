import Foundation
import SwiftUI

@MainActor
final class AppState: ObservableObject {
    @Published var user: User?
    @Published var profile: CaregiverProfile?
    @Published var isLoading = true

    /// ที่อยู่เซิร์ฟเวอร์ (แก้ได้จากหน้าเข้าสู่ระบบ เผื่อรันบนเครื่องจริง)
    @Published var baseURL: String {
        didSet { UserDefaults.standard.set(baseURL, forKey: "carelink_base_url") }
    }

    init() {
        self.baseURL = UserDefaults.standard.string(forKey: "carelink_base_url") ?? "http://localhost:4000"
    }

    var isCaregiverApproved: Bool {
        profile?.verificationStatus == "approved"
    }

    func restoreSession() async {
        guard APIClient.shared.currentToken() != nil else {
            isLoading = false
            return
        }
        do {
            let me = try await APIClient.shared.me()
            // แอปนี้สำหรับครอบครัวและผู้ดูแลเท่านั้น บัญชีแอดมินให้ใช้เว็บ
            if me.user.role == "admin" {
                APIClient.shared.setToken(nil)
                user = nil
            } else {
                user = me.user
                profile = me.profile
            }
        } catch {
            APIClient.shared.setToken(nil)
            user = nil
        }
        isLoading = false
    }

    func login(phone: String, password: String) async throws {
        let res = try await APIClient.shared.login(phone: phone, password: password)
        guard res.user.role != "admin" else {
            APIClient.shared.setToken(nil)
            throw APIError(message: "บัญชีผู้ดูแลระบบใช้งานผ่านเว็บแอดมินเท่านั้น")
        }
        user = res.user
        if res.user.role == "caregiver" {
            profile = try? await APIClient.shared.me().profile
        }
    }

    func register(payload: [String: Any]) async throws {
        let res = try await APIClient.shared.register(payload: payload)
        user = res.user
        if res.user.role == "caregiver" {
            profile = try? await APIClient.shared.me().profile
        }
    }

    /// ส่ง id_token จาก Google ให้เซิร์ฟเวอร์ตรวจสอบ
    /// คืนค่า response กลับไปให้หน้าจอตัดสินใจ: ถ้า needsProfile เป็นจริง ต้องเปิดหน้าเลือกบทบาทต่อ
    @discardableResult
    func loginWithGoogle(idToken: String) async throws -> GoogleAuthResponse {
        let res = try await APIClient.shared.googleAuth(idToken: idToken)
        if res.needsProfile != true, let loggedInUser = res.user {
            guard loggedInUser.role != "admin" else {
                APIClient.shared.setToken(nil)
                throw APIError(message: "บัญชีผู้ดูแลระบบใช้งานผ่านเว็บแอดมินเท่านั้น")
            }
            user = loggedInUser
            if loggedInUser.role == "caregiver" {
                profile = try? await APIClient.shared.me().profile
            }
        }
        return res
    }

    /// สร้างบัญชีจริงหลังผู้สมัครใหม่ผ่าน Google เลือกบทบาทแล้ว
    func completeGoogleSignup(signupToken: String, role: String, name: String, extra: [String: Any] = [:]) async throws {
        let res = try await APIClient.shared.googleComplete(signupToken: signupToken, role: role, name: name, extra: extra)
        user = res.user
        if res.user.role == "caregiver" {
            profile = try? await APIClient.shared.me().profile
        }
    }

    func refreshProfile() async {
        guard user?.role == "caregiver" else { return }
        profile = try? await APIClient.shared.me().profile
    }

    func logout() {
        APIClient.shared.setToken(nil)
        user = nil
        profile = nil
    }
}
