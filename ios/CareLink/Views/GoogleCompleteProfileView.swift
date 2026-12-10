import SwiftUI

/// เลือกบทบาทหลังสมัครสมาชิกใหม่ผ่าน Google — บัญชี Google ยังไม่ถูกสร้างจริง
/// จนกว่าจะเลือกบทบาทและกดยืนยันที่หน้านี้ (เหมือนหน้าเว็บ GoogleCompleteProfile)
struct GoogleCompleteProfileView: View {
    @EnvironmentObject var app: AppState
    @Environment(\.dismiss) private var dismiss

    let signupToken: String
    let suggested: GoogleSuggested?

    @State private var role = "family"
    @State private var name = ""
    @State private var phone = ""
    @State private var address = ""

    @State private var skillOptions: [String] = []
    @State private var skills: Set<String> = []
    @State private var hourlyRate = ""
    @State private var yearsExperience = ""
    @State private var bio = ""

    @State private var error = ""
    @State private var submitting = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text("ยินดีต้อนรับสู่ CareLink! เลือกบทบาทของคุณเพื่อเริ่มต้นใช้งาน")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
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
                    TextField("เบอร์โทรศัพท์ (ไม่บังคับ)", text: $phone).keyboardType(.phonePad)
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
                            text: "หลังสมัคร บัญชีจะอยู่ในสถานะ \"รอตรวจสอบ\" ต้องยืนยันตัวตนด้วยบัตรประชาชนก่อนจึงจะรับงานได้"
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
                            Text(submitting ? "กำลังสมัคร..." : "เริ่มต้นใช้งาน").fontWeight(.bold)
                            Spacer()
                        }
                    }
                    .disabled(submitting || name.trimmingCharacters(in: .whitespaces).count < 2)
                }
            }
            .navigationTitle("สมัครสมาชิกด้วย Google")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("ยกเลิก") { dismiss() }
                }
            }
            .task {
                if name.isEmpty { name = suggested?.name ?? "" }
                skillOptions = (try? await APIClient.shared.skills()) ?? []
            }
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

        var extra: [String: Any] = ["address": address]
        if !phone.trimmingCharacters(in: .whitespaces).isEmpty { extra["phone"] = phone }
        if role == "caregiver" {
            extra["skills"] = Array(skills)
            extra["hourlyRate"] = Double(hourlyRate) ?? 0
            extra["bio"] = bio
            if let y = Int(yearsExperience) { extra["yearsExperience"] = y }
        }

        do {
            try await app.completeGoogleSignup(signupToken: signupToken, role: role, name: name, extra: extra)
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}
