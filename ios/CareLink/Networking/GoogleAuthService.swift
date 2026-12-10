import AuthenticationServices
import CryptoKit
import UIKit

/// เข้าสู่ระบบด้วย Google ผ่าน ASWebAuthenticationSession (ของ Apple เอง) ด้วยวิธี
/// Authorization Code + PKCE — Google บังคับใช้วิธีนี้กับ OAuth client ชนิด "iOS"
/// (ลอง response_type=id_token แบบ implicit flow ตรง ๆ ก่อนแล้ว Google ตอบ
/// "Error 400: unsupported_response_type" client ประเภทนี้จึงต้องขอ "code" แล้วแลกเป็น
/// token อีกทีเท่านั้น — ไม่รองรับการออก id_token ให้ตรง ๆ ทางเบราว์เซอร์)
///
/// เลือกทางนี้แทนการเพิ่ม GoogleSignIn-iOS SDK เพื่อไม่ต้องเพิ่ม dependency ใหม่ในโปรเจกต์
/// PKCE ไม่ต้องใช้ client secret ฝั่งแอปเลย (client ประเภท iOS เป็น "public client")
final class GoogleAuthService: NSObject, ASWebAuthenticationPresentationContextProviding {
    private var session: ASWebAuthenticationSession?

    @MainActor
    func signIn() async throws -> String {
        guard GoogleAuthConfig.isConfigured else {
            throw APIError(message: "ยังไม่ได้ตั้งค่า Google Sign-In สำหรับแอป iOS (GoogleAuthConfig.iosClientId)")
        }

        let codeVerifier = Self.randomCodeVerifier()
        let codeChallenge = Self.codeChallenge(for: codeVerifier)

        var comps = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        comps.queryItems = [
            URLQueryItem(name: "client_id", value: GoogleAuthConfig.iosClientId),
            URLQueryItem(name: "redirect_uri", value: GoogleAuthConfig.redirectUri),
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "scope", value: "openid email profile"),
            URLQueryItem(name: "code_challenge", value: codeChallenge),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "prompt", value: "select_account"),
        ]
        guard let url = comps.url else {
            throw APIError(message: "สร้างลิงก์เข้าสู่ระบบ Google ไม่สำเร็จ")
        }

        let code = try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<String, Error>) in
            let session = ASWebAuthenticationSession(
                url: url,
                callbackURLScheme: GoogleAuthConfig.redirectScheme
            ) { callbackURL, error in
                if let error {
                    let nsError = error as NSError
                    if nsError.domain == ASWebAuthenticationSessionError.errorDomain,
                       nsError.code == ASWebAuthenticationSessionError.canceledLogin.rawValue {
                        continuation.resume(throwing: APIError(message: "ยกเลิกการเข้าสู่ระบบด้วย Google"))
                    } else {
                        continuation.resume(throwing: APIError(message: "เข้าสู่ระบบด้วย Google ไม่สำเร็จ"))
                    }
                    return
                }
                guard let callbackURL,
                      let items = URLComponents(url: callbackURL, resolvingAgainstBaseURL: false)?.queryItems,
                      let code = items.first(where: { $0.name == "code" })?.value else {
                    continuation.resume(throwing: APIError(message: "ไม่ได้รับรหัสยืนยันจาก Google"))
                    return
                }
                continuation.resume(returning: code)
            }
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = true
            self.session = session
            if !session.start() {
                continuation.resume(throwing: APIError(message: "เปิดหน้าเข้าสู่ระบบ Google ไม่สำเร็จ"))
            }
        }

        return try await exchangeCodeForIdToken(code: code, codeVerifier: codeVerifier)
    }

    /// แลกรหัส (authorization code) เป็น id_token กับ Google โดยตรง — ไม่ผ่านเซิร์ฟเวอร์ของเรา
    /// เพราะเป็น public client (PKCE) จึงไม่มี client secret ให้ต้องปิดบัง
    private func exchangeCodeForIdToken(code: String, codeVerifier: String) async throws -> String {
        var req = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
        req.httpMethod = "POST"
        req.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")

        var bodyComps = URLComponents()
        bodyComps.queryItems = [
            URLQueryItem(name: "code", value: code),
            URLQueryItem(name: "client_id", value: GoogleAuthConfig.iosClientId),
            URLQueryItem(name: "code_verifier", value: codeVerifier),
            URLQueryItem(name: "grant_type", value: "authorization_code"),
            URLQueryItem(name: "redirect_uri", value: GoogleAuthConfig.redirectUri),
        ]
        req.httpBody = bodyComps.percentEncodedQuery?.data(using: .utf8)

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: req)
        } catch {
            throw APIError(message: "แลกรหัสยืนยันกับ Google ไม่สำเร็จ (เชื่อมต่อไม่ได้)")
        }

        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            throw APIError(message: "แลกรหัสยืนยันกับ Google ไม่สำเร็จ")
        }

        struct TokenResponse: Decodable { let idToken: String
            enum CodingKeys: String, CodingKey { case idToken = "id_token" }
        }
        guard let decoded = try? JSONDecoder().decode(TokenResponse.self, from: data) else {
            throw APIError(message: "อ่านผลลัพธ์จาก Google ไม่สำเร็จ")
        }
        return decoded.idToken
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap { $0.windows }
            .first { $0.isKeyWindow } ?? ASPresentationAnchor()
    }

    // MARK: - PKCE

    private static func randomCodeVerifier() -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        return base64URLEncode(Data(bytes))
    }

    private static func codeChallenge(for verifier: String) -> String {
        let digest = SHA256.hash(data: Data(verifier.utf8))
        return base64URLEncode(Data(digest))
    }

    private static func base64URLEncode(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}
