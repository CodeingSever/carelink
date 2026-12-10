import SwiftUI

struct LoginView: View {
    @EnvironmentObject var app: AppState

    @State private var phone = ""
    @State private var password = ""
    @State private var error = ""
    @State private var submitting = false
    @State private var showRegister = false
    @State private var showServerSettings = false

    @State private var googleBusy = false
    @State private var showGoogleCompleteProfile = false
    @State private var googleSignupToken = ""
    @State private var googleSuggested: GoogleSuggested?
    private let googleAuth = GoogleAuthService()

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 20) {
                    VStack(spacing: 10) {
                        Image("LogoMark")
                            .resizable()
                            .scaledToFit()
                            .frame(width: 76, height: 76)
                            .shadow(color: Theme.teal.opacity(0.25), radius: 12, y: 6)
                        Text("CareLink")
                            .font(.system(size: 34, weight: .heavy, design: .rounded))
                            .foregroundStyle(Theme.navy)
                        Text("ผู้ดูแลที่ไว้ใจได้ ใกล้บ้านคุณ")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    .padding(.top, 36)

                    if !error.isEmpty {
                        NoticeBox(kind: .error, text: error)
                    }

                    VStack(spacing: 16) {
                        googleButton

                        HStack {
                            Rectangle().frame(height: 1).foregroundStyle(.separator)
                            Text("หรือ").font(.caption).foregroundStyle(.secondary)
                            Rectangle().frame(height: 1).foregroundStyle(.separator)
                        }

                        VStack(spacing: 12) {
                            TextField("เบอร์โทรศัพท์", text: $phone)
                                .keyboardType(.phonePad)
                                .textContentType(.username)
                                .padding(12)
                                .background(Color(.secondarySystemBackground))
                                .clipShape(RoundedRectangle(cornerRadius: 12))

                            SecureField("รหัสผ่าน", text: $password)
                                .textContentType(.password)
                                .padding(12)
                                .background(Color(.secondarySystemBackground))
                                .clipShape(RoundedRectangle(cornerRadius: 12))

                            Button {
                                Task { await submit() }
                            } label: {
                                HStack {
                                    if submitting { ProgressView().tint(.white) }
                                    Text(submitting ? "กำลังเข้าสู่ระบบ..." : "เข้าสู่ระบบ")
                                        .fontWeight(.bold)
                                }
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 14)
                                .background(Theme.brandGradient)
                                .foregroundStyle(.white)
                                .clipShape(RoundedRectangle(cornerRadius: 12))
                                .shadow(color: Theme.teal.opacity(0.35), radius: 10, y: 5)
                            }
                            .disabled(submitting || phone.isEmpty || password.isEmpty)
                        }
                    }
                    .padding(18)
                    .background(Color(.systemBackground))
                    .clipShape(RoundedRectangle(cornerRadius: 20))
                    .shadow(color: .black.opacity(0.06), radius: 16, y: 8)

                    // ปุ่มกรอกบัญชีทดลองให้เร็ว
                    VStack(alignment: .leading, spacing: 8) {
                        Text("ทดลองใช้อย่างรวดเร็ว")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        HStack(spacing: 8) {
                            demoButton("ครอบครัว", "0811111111", "family123")
                            demoButton("ผู้ดูแล", "0822222222", "care123")
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)

                    Button("ยังไม่มีบัญชี? สมัครสมาชิก") { showRegister = true }
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(Theme.teal)

                    Button {
                        showServerSettings = true
                    } label: {
                        Label("ตั้งค่าที่อยู่เซิร์ฟเวอร์", systemImage: "gearshape")
                            .font(.caption)
                    }
                    .foregroundStyle(.secondary)
                    .padding(.top, 4)
                }
                .padding(20)
            }
            .background(
                LinearGradient(colors: [Theme.tealSoft, Color(.systemBackground)], startPoint: .top, endPoint: .bottom)
                    .ignoresSafeArea()
            )
            .sheet(isPresented: $showRegister) { RegisterView() }
            .sheet(isPresented: $showServerSettings) { ServerSettingsView() }
            .sheet(isPresented: $showGoogleCompleteProfile) {
                GoogleCompleteProfileView(signupToken: googleSignupToken, suggested: googleSuggested)
            }
        }
    }

    private var googleButton: some View {
        Button {
            Task { await handleGoogleSignIn() }
        } label: {
            HStack {
                if googleBusy {
                    ProgressView()
                } else {
                    Image(systemName: "g.circle.fill")
                }
                Text(googleBusy ? "กำลังเข้าสู่ระบบ..." : "ลงชื่อเข้าใช้ด้วย Google")
                    .fontWeight(.semibold)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 12)
            .foregroundStyle(.primary)
            .background(Color(.secondarySystemBackground))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(.separator))
            .clipShape(RoundedRectangle(cornerRadius: 12))
        }
        .disabled(googleBusy)
    }

    private func handleGoogleSignIn() async {
        error = ""
        googleBusy = true
        defer { googleBusy = false }
        do {
            let idToken = try await googleAuth.signIn()
            let res = try await app.loginWithGoogle(idToken: idToken)
            if res.needsProfile == true, let signupToken = res.signupToken {
                googleSignupToken = signupToken
                googleSuggested = res.suggested
                showGoogleCompleteProfile = true
            }
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func demoButton(_ label: String, _ p: String, _ pw: String) -> some View {
        Button(label) {
            phone = p
            password = pw
            error = ""
        }
        .font(.caption.weight(.semibold))
        .padding(.horizontal, 14)
        .padding(.vertical, 7)
        .background(Theme.teal.opacity(0.12))
        .foregroundStyle(Theme.tealDark)
        .clipShape(Capsule())
    }

    private func submit() async {
        error = ""
        submitting = true
        defer { submitting = false }
        do {
            try await app.login(phone: phone, password: password)
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// ตั้งค่าที่อยู่เซิร์ฟเวอร์ — จำเป็นเมื่อรันบนเครื่องจริงที่เข้า localhost ของ Mac ไม่ได้
struct ServerSettingsView: View {
    @EnvironmentObject var app: AppState
    @Environment(\.dismiss) private var dismiss
    @State private var draft = ""

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("http://localhost:4000", text: $draft)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                } header: {
                    Text("ที่อยู่เซิร์ฟเวอร์ CareLink")
                } footer: {
                    Text("ถ้าใช้ iOS Simulator ให้ใช้ http://localhost:4000 ตามค่าเริ่มต้น\nถ้ารันบน iPhone จริง ให้ใส่ IP ของเครื่อง Mac เช่น http://192.168.1.20:4000 (ต้องอยู่ Wi-Fi วงเดียวกัน)")
                }
            }
            .navigationTitle("ตั้งค่าเซิร์ฟเวอร์")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("ยกเลิก") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("บันทึก") {
                        let trimmed = draft.trimmingCharacters(in: .whitespaces)
                        if !trimmed.isEmpty { app.baseURL = trimmed }
                        dismiss()
                    }
                }
            }
            .onAppear { draft = app.baseURL }
        }
    }
}
