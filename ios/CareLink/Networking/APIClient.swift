import Foundation

/// ข้อผิดพลาดที่ส่งข้อความภาษาไทยจากเซิร์ฟเวอร์ต่อให้ผู้ใช้เห็นได้เลย
struct APIError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}

actor APIClient {
    static let shared = APIClient()

    /// ที่อยู่เซิร์ฟเวอร์ CareLink
    /// - iOS Simulator เข้าถึง localhost ของเครื่อง Mac ได้โดยตรง
    /// - ถ้ารันบนเครื่องจริง ให้เปลี่ยนเป็น IP ของ Mac เช่น "http://192.168.1.20:4000"
    static var baseURL: String {
        UserDefaults.standard.string(forKey: "carelink_base_url") ?? "http://localhost:4000"
    }

    nonisolated func setToken(_ token: String?) {
        if let token {
            UserDefaults.standard.set(token, forKey: "carelink_token")
        } else {
            UserDefaults.standard.removeObject(forKey: "carelink_token")
        }
    }

    nonisolated func currentToken() -> String? {
        UserDefaults.standard.string(forKey: "carelink_token")
    }

    private let decoder = JSONDecoder()

    // MARK: - คำขอพื้นฐาน

    private func request<T: Decodable>(
        _ path: String,
        method: String = "GET",
        body: [String: Any]? = nil,
        authenticated: Bool = true
    ) async throws -> T {
        guard let url = URL(string: Self.baseURL + "/api" + path) else {
            throw APIError(message: "ที่อยู่เซิร์ฟเวอร์ไม่ถูกต้อง")
        }

        var req = URLRequest(url: url)
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.timeoutInterval = 15

        if authenticated, let token = currentToken() {
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        if let body {
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: req)
        } catch {
            throw APIError(
                message: "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้\nตรวจสอบว่ารัน 'npm start' อยู่ และตั้งค่าที่อยู่เซิร์ฟเวอร์ถูกต้อง"
            )
        }

        guard let http = response as? HTTPURLResponse else {
            throw APIError(message: "การตอบกลับจากเซิร์ฟเวอร์ไม่ถูกต้อง")
        }

        guard (200..<300).contains(http.statusCode) else {
            // เซิร์ฟเวอร์ส่งข้อความภาษาไทยมาให้อยู่แล้ว จึงนำมาแสดงต่อได้เลย
            if let body = try? decoder.decode(APIErrorBody.self, from: data) {
                throw APIError(message: body.error)
            }
            throw APIError(message: "เกิดข้อผิดพลาด (\(http.statusCode))")
        }

        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            throw APIError(message: "อ่านข้อมูลจากเซิร์ฟเวอร์ไม่สำเร็จ")
        }
    }

    // MARK: - สมาชิก

    func login(phone: String, password: String) async throws -> LoginResponse {
        let res: LoginResponse = try await request(
            "/auth/login",
            method: "POST",
            body: ["phone": phone, "password": password],
            authenticated: false
        )
        setToken(res.token)
        return res
    }

    func register(payload: [String: Any]) async throws -> LoginResponse {
        let res: LoginResponse = try await request(
            "/auth/register",
            method: "POST",
            body: payload,
            authenticated: false
        )
        setToken(res.token)
        return res
    }

    func me() async throws -> MeResponse {
        try await request("/auth/me")
    }

    /// ส่ง id_token ที่ได้จาก Google ให้เซิร์ฟเวอร์ตรวจสอบ
    /// ถ้าเป็นบัญชีเดิมจะได้ token กลับมาเลย ถ้าเป็นผู้ใช้ใหม่จะได้ signupToken ไปเลือกบทบาทต่อ
    func googleAuth(idToken: String) async throws -> GoogleAuthResponse {
        let res: GoogleAuthResponse = try await request(
            "/auth/google",
            method: "POST",
            body: ["credential": idToken],
            authenticated: false
        )
        if let token = res.token { setToken(token) }
        return res
    }

    /// สร้างบัญชีจริงหลังผู้ใช้ใหม่ (สมัครผ่าน Google) เลือกบทบาทแล้ว
    func googleComplete(signupToken: String, role: String, name: String, extra: [String: Any] = [:]) async throws -> LoginResponse {
        var body: [String: Any] = ["signupToken": signupToken, "role": role, "name": name]
        for (key, value) in extra { body[key] = value }
        let res: LoginResponse = try await request(
            "/auth/google/complete",
            method: "POST",
            body: body,
            authenticated: false
        )
        setToken(res.token)
        return res
    }

    func skills() async throws -> [String] {
        let res: SkillsResponse = try await request("/auth/skills", authenticated: false)
        return res.skills
    }

    // MARK: - ค้นหาผู้ดูแล

    func caregivers(
        query: String = "",
        maxPrice: String = "",
        verifiedOnly: Bool = true,
        sortBy: String = "rating",
        lat: Double? = nil,
        lng: Double? = nil
    ) async throws -> [Caregiver] {
        var items = [
            URLQueryItem(name: "verifiedOnly", value: String(verifiedOnly)),
            URLQueryItem(name: "sortBy", value: sortBy),
        ]
        if !query.isEmpty { items.append(URLQueryItem(name: "q", value: query)) }
        if !maxPrice.isEmpty { items.append(URLQueryItem(name: "maxPrice", value: maxPrice)) }
        if let lat, let lng {
            items.append(URLQueryItem(name: "lat", value: String(lat)))
            items.append(URLQueryItem(name: "lng", value: String(lng)))
        }
        var comps = URLComponents()
        comps.queryItems = items
        let res: CaregiverListResponse = try await request("/caregivers?\(comps.percentEncodedQuery ?? "")")
        return res.caregivers
    }

    func caregiverDetail(id: String, lat: Double? = nil, lng: Double? = nil) async throws -> CaregiverDetailResponse {
        var path = "/caregivers/\(id)"
        if let lat, let lng { path += "?lat=\(lat)&lng=\(lng)" }
        return try await request(path)
    }

    // MARK: - การจอง

    func myBookings() async throws -> [Booking] {
        let res: BookingListResponse = try await request("/bookings/mine")
        return res.bookings
    }

    func createBooking(caregiverId: String, date: String, startTime: String, hours: Int, notes: String) async throws -> Booking {
        let res: BookingResponse = try await request(
            "/bookings",
            method: "POST",
            body: [
                "caregiverId": caregiverId,
                "date": date,
                "startTime": startTime,
                "hours": hours,
                "notes": notes,
            ]
        )
        return res.booking
    }

    @discardableResult
    func bookingAction(id: String, action: String, method: String = "PATCH") async throws -> Booking {
        let res: BookingResponse = try await request("/bookings/\(id)/\(action)", method: method)
        return res.booking
    }

    func pay(bookingId: String) async throws {
        try await bookingAction(id: bookingId, action: "pay", method: "POST")
    }

    // MARK: - รีวิว

    func submitReview(bookingId: String, rating: Int, comment: String) async throws {
        struct ReviewResponse: Decodable { let review: SubmittedReview }
        struct SubmittedReview: Decodable { let id: String; let rating: Int }
        let _: ReviewResponse = try await request(
            "/reviews",
            method: "POST",
            body: ["bookingId": bookingId, "rating": rating, "comment": comment]
        )
    }
}
