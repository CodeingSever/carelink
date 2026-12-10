import Foundation

/// ค่าตั้งค่าสำหรับเข้าสู่ระบบด้วย Google บนแอป iOS
///
/// Google ผูก OAuth client กับ Bundle ID ของแอป (ไม่ใช่โดเมนแบบเว็บ) จึงต้องสร้าง
/// OAuth client แยกต่างหากชนิด "iOS" ใน Google Cloud Console:
///   1) https://console.cloud.google.com/apis/credentials
///   2) Create Credentials > OAuth client ID > iOS
///   3) Bundle ID: com.carelink.app
///   4) คัดลอก Client ID มาใส่ด้านล่าง (รูปแบบไม่มี secret ปลอดภัยที่จะฝังในแอปได้)
///
/// เซิร์ฟเวอร์ตรวจสอบ token โดยยอมรับทั้ง client id ของเว็บและของ iOS
/// (ดู GOOGLE_IOS_CLIENT_ID ใน .env และ server/auth/google.js)
enum GoogleAuthConfig {
    static let iosClientId = "820534271522-kgrg88pnth8fb1oeghq66gntkh0mla2k.apps.googleusercontent.com"

    /// URL scheme สำหรับรับผลตอบกลับจาก Google — ต้องตรงกับที่ลงทะเบียนไว้ใน Info.plist
    /// (CFBundleURLTypes) ทุกตัวอักษร มิฉะนั้น ASWebAuthenticationSession จะไม่ได้รับ callback
    static var redirectScheme: String {
        let prefix = iosClientId.replacingOccurrences(of: ".apps.googleusercontent.com", with: "")
        return "com.googleusercontent.apps.\(prefix)"
    }

    static var redirectUri: String { "\(redirectScheme):/oauth2redirect" }

    /// ยังไม่ได้ตั้งค่าจริง (ยังเป็นค่า placeholder) — ใช้เช็คก่อนเปิดปุ่ม Google sign-in
    static var isConfigured: Bool {
        !iosClientId.hasPrefix("REPLACE_ME")
    }
}
