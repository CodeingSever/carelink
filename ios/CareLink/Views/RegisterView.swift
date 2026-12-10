import SwiftUI

struct RegisterView: View {
    @EnvironmentObject var app: AppState
    @Environment(\.dismiss) private var dismiss

    @State private var role = "family"
    @State private var name = ""
    @State private var phone = ""
    @State private var password = ""
    @State private var address = ""

    @State private var skillOptions: [String] = []
    @State private var skills: Set<String> = []
    @State private var hourlyRate = ""
    @State private var yearsExperience = ""
    @State private var bio = ""

    @State private var error = ""
    @State private var submitting = false

    @State private var googleBusy = false
    @State private var showGoogleCompleteProfile = false
    @State private var googleSignupToken = ""
    @State private var googleSuggested: GoogleSuggested?
    private let googleAuth = GoogleAuthService()

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Button {
                        Task { await handleGoogleSignIn() }
                    } label: {
                        HStack {
                            if googleBusy {
                                ProgressView()
                            } else {
                                Image(systemName: "g.circle.fill")
                            }
                            Text(googleBusy ? "กำลังสมัคร..." : "สมัครสมาชิกด้วย Google")
                                .fontWeight(.semibold)
                            Spacer()
                        }
                    }
                    .disabled(googleBusy)
                }

                Section("เลือกบทบาท") {
                    Picker("บทบาท", selection: $role) {
                        Text("👨‍👩‍👧 ครอบครัว").tag("family")
                        Text("🧑‍⚕️ ผู้ดูแล").tag("caregiver")
                    }
                    .pickerStyle(.segmented)
                }

                if !error.isEmpty {
                    Section { NoticeBox(kind: .error, text: error) }
                }

                Section("ข้อมูลส่วนตัว") {
                    TextField("ชื่อ-นามสกุล", text: $name)
                    TextField("เบอร์โทรศัพท์", text: $phone).keyboardType(.phonePad)
                    SecureField("รหัสผ่าน (อย่างน้อย 6 ตัว)", text: $password)
                    TextField("ที่อยู่ (ไม่บังคับ)", text: $address)
                }

                if role == "caregiver" {
                    Section("ทักษะการดูแล (เลือกได้หลายข้อ)") {
                        ForEach(skillOptions, id: \.self) { skill in
                            Button {
                                if skills.contains(skill) { skills.remove(skill) } else { skills.insert(skill) }
                            } label: {
                                HStack {
                                    Text(skill).foregroundStyle(.primary)
                                    Spacer()
                                    if skills.contains(skill) {
                                        Image(systemName: "checkmark").foregroundStyle(Theme.teal)
                                    }
                                }
                            }
                        }
                    }

                    Section("ข้อมูลการให้บริการ") {
                        TextField("ค่าบริการต่อชั่วโมง (บาท)", text: $hourlyRate).keyboardType(.numberPad)
                        TextField("ประสบการณ์ (ปี)", text: $yearsExperience).keyboardType(.numberPad)
                        TextField("ประวัติโดยย่อ", text: $bio, axis: .vertical).lineLimit(3...6)
                    }

                    Section {
                        NoticeBox(
                            kind: .warning,
                            text: "หลังสมัคร บัญชีจะอยู่ในสถานะ \"รอตรวจสอบ\" ต้องยืนยันตัวตนด้วยบัตรประชาชนผ่านเว็บก่อนจึงจะรับงานได้"
                        )
                    }
                }

                Section {
                    Button {
                        Task { await submit() }
                    } label: {
                        HStack {
                            Spacer()
                            if submitting { ProgressView() }
                            Text(submitting ? "กำลังสมัคร..." : "สมัครสมาชิก").fontWeight(.bold)
                            Spacer()
                        }
                    }
                    .disabled(submitting)
                }
            }
            .navigationTitle("สมัครสมาชิก")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("ปิด") { dismiss() }
                }
            }
            .task {
                skillOptions = (try? await APIClient.shared.skills()) ?? []
            }
            .sheet(isPresented: $showGoogleCompleteProfile, onDismiss: { dismiss() }) {
                GoogleCompleteProfileView(signupToken: googleSignupToken, suggested: googleSuggested)
            }
        }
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
            } else {
                // บัญชี Google นี้มีอยู่แล้ว -> เข้าสู่ระบบสำเร็จเลย ปิดหน้าสมัครสมาชิก
                dismiss()
            }
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func submit() async {
        error = ""
        if role == "caregiver" {
            if skills.isEmpty { error = "กรุณาเลือกทักษะอย่างน้อย 1 ข้อ"; return }
            if Double(hourlyRate) == nil || Double(hourlyRate)! <= 0 {
                error = "กรุณากรอกค่าบริการต่อชั่วโมงให้ถูกต้อง"; return
            }
        }
        submitting = true
        defer { submitting = false }

        var payload: [String: Any] = [
            "role": role, "name": name, "phone": phone,
            "password": password, "address": address,
        ]
        if role == "caregiver" {
            payload["skills"] = Array(skills)
            payload["hourlyRate"] = Double(hourlyRate) ?? 0
            payload["bio"] = bio
            if let y = Int(yearsExperience) { payload["yearsExperience"] = y }
        }

        do {
            try await app.register(payload: payload)
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}
