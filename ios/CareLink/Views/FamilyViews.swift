import SwiftUI

struct FamilyTabs: View {
    var body: some View {
        TabView {
            SearchView()
                .tabItem { Label("ค้นหาผู้ดูแล", systemImage: "magnifyingglass") }
            MyBookingsView()
                .tabItem { Label("การจองของฉัน", systemImage: "calendar") }
            AccountView()
                .tabItem { Label("บัญชี", systemImage: "person.crop.circle") }
        }
    }
}

// MARK: - ค้นหาผู้ดูแล

struct SearchView: View {
    @State private var caregivers: [Caregiver] = []
    @State private var query = ""
    @State private var maxPrice = ""
    @State private var sortBy = "rating"
    @State private var loading = true
    @State private var error = ""
    @State private var showFilters = false

    var body: some View {
        NavigationStack {
            Group {
                if loading && caregivers.isEmpty {
                    ProgressView("กำลังค้นหาผู้ดูแล...")
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else if caregivers.isEmpty {
                    EmptyStateView(
                        icon: "🔍",
                        title: "ไม่พบผู้ดูแลที่ตรงกับเงื่อนไข",
                        message: "ลองปรับคำค้นหาหรือราคาสูงสุดแล้วค้นหาอีกครั้ง"
                    )
                } else {
                    List(caregivers) { c in
                        NavigationLink(destination: CaregiverDetailView(caregiverId: c.id)) {
                            CaregiverRow(caregiver: c)
                        }
                    }
                    .listStyle(.plain)
                    .refreshable { await load() }
                }
            }
            .navigationTitle("ค้นหาผู้ดูแล")
            .searchable(text: $query, prompt: "ชื่อหรือทักษะ เช่น ติดเตียง, พาไปหาหมอ")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showFilters = true } label: {
                        Image(systemName: "line.3.horizontal.decrease.circle")
                    }
                }
            }
            .sheet(isPresented: $showFilters) {
                NavigationStack {
                    Form {
                        Section("ราคาสูงสุดต่อชั่วโมง") {
                            TextField("เช่น 200", text: $maxPrice).keyboardType(.numberPad)
                        }
                        Section("เรียงลำดับ") {
                            Picker("เรียงตาม", selection: $sortBy) {
                                Text("คะแนนสูงสุด").tag("rating")
                                Text("ราคาต่ำสุด").tag("price")
                            }
                            .pickerStyle(.inline)
                            .labelsHidden()
                        }
                    }
                    .navigationTitle("ตัวกรอง")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .confirmationAction) {
                            Button("ใช้ตัวกรอง") {
                                showFilters = false
                                Task { await load() }
                            }
                        }
                    }
                }
                .presentationDetents([.medium])
            }
            .overlay(alignment: .top) {
                if !error.isEmpty {
                    NoticeBox(kind: .error, text: error).padding()
                }
            }
            .task { await load() }
            .onChange(of: query) { _, _ in
                Task {
                    try? await Task.sleep(for: .milliseconds(350))
                    await load()
                }
            }
        }
    }

    private func load() async {
        loading = true
        error = ""
        do {
            caregivers = try await APIClient.shared.caregivers(
                query: query, maxPrice: maxPrice, sortBy: sortBy
            )
        } catch {
            self.error = error.localizedDescription
        }
        loading = false
    }
}

struct CaregiverRow: View {
    let caregiver: Caregiver

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Circle()
                .fill(LinearGradient(colors: [Theme.teal, Theme.tealDark], startPoint: .top, endPoint: .bottom))
                .frame(width: 46, height: 46)
                .overlay(
                    Text(String(caregiver.name.prefix(1)))
                        .font(.title3.bold())
                        .foregroundStyle(.white)
                )

            VStack(alignment: .leading, spacing: 5) {
                HStack(spacing: 6) {
                    Text(caregiver.name).font(.headline)
                    if caregiver.verified {
                        Text("✔ ยืนยันตัวตน")
                            .font(.system(size: 9).weight(.bold))
                            .padding(.horizontal, 6).padding(.vertical, 2)
                            .background(Theme.teal.opacity(0.15))
                            .foregroundStyle(Theme.tealDark)
                            .clipShape(Capsule())
                    }
                }
                StarsView(rating: caregiver.ratingAvg, count: caregiver.ratingCount)

                Text(caregiver.skills.prefix(3).joined(separator: " · "))
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)

                HStack {
                    Text("฿\(Int(caregiver.hourlyRate)) / ชม.")
                        .font(.subheadline.bold())
                        .foregroundStyle(Theme.tealDark)
                    if let d = caregiver.distanceKm {
                        Text("· \(String(format: "%.1f", d)) กม.")
                            .font(.caption).foregroundStyle(.secondary)
                    }
                }
            }
        }
        .padding(.vertical, 4)
    }
}

// MARK: - โปรไฟล์ผู้ดูแล + ฟอร์มจอง

struct CaregiverDetailView: View {
    let caregiverId: String

    @State private var caregiver: Caregiver?
    @State private var reviews: [Review] = []
    @State private var loading = true
    @State private var showBooking = false

    var body: some View {
        Group {
            if loading {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let c = caregiver {
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        HStack(spacing: 14) {
                            Circle()
                                .fill(LinearGradient(colors: [Theme.teal, Theme.tealDark], startPoint: .top, endPoint: .bottom))
                                .frame(width: 66, height: 66)
                                .overlay(Text(String(c.name.prefix(1))).font(.largeTitle.bold()).foregroundStyle(.white))
                            VStack(alignment: .leading, spacing: 4) {
                                Text(c.name).font(.title2.bold())
                                StarsView(rating: c.ratingAvg, count: c.ratingCount, size: 14)
                                if let y = c.yearsExperience {
                                    Text("🎓 ประสบการณ์ \(y) ปี").font(.caption).foregroundStyle(Theme.tealDark)
                                }
                            }
                        }

                        Text("฿\(Int(c.hourlyRate)) / ชั่วโมง")
                            .font(.title3.bold())
                            .foregroundStyle(Theme.tealDark)
                            .padding(.horizontal, 14).padding(.vertical, 8)
                            .background(Theme.teal.opacity(0.12))
                            .clipShape(RoundedRectangle(cornerRadius: 10))

                        if let bio = c.bio, !bio.isEmpty {
                            Text(bio).font(.subheadline).foregroundStyle(.secondary)
                        }

                        VStack(alignment: .leading, spacing: 8) {
                            Text("ทักษะ").font(.headline)
                            FlowChips(items: c.skills)
                        }

                        Divider()

                        Text("รีวิวจากครอบครัว (\(reviews.count))").font(.headline)
                        if reviews.isEmpty {
                            Text("ยังไม่มีรีวิว").font(.subheadline).foregroundStyle(.secondary)
                        } else {
                            ForEach(reviews) { r in
                                VStack(alignment: .leading, spacing: 4) {
                                    HStack {
                                        StarsView(rating: Double(r.rating))
                                        Text(r.familyName).font(.caption.bold()).foregroundStyle(Theme.tealDark)
                                    }
                                    Text(r.comment).font(.subheadline)
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(.vertical, 6)
                                Divider()
                            }
                        }
                    }
                    .padding()
                }
                .safeAreaInset(edge: .bottom) {
                    Button {
                        showBooking = true
                    } label: {
                        Text("จองไมโครชิฟต์")
                            .fontWeight(.bold)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 14)
                            .background(Theme.teal)
                            .foregroundStyle(.white)
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                    }
                    .padding()
                    .background(.bar)
                }
                .sheet(isPresented: $showBooking) {
                    BookingFormView(caregiver: c)
                }
            } else {
                EmptyStateView(icon: "😕", title: "ไม่พบผู้ดูแลรายนี้")
            }
        }
        .navigationTitle("โปรไฟล์ผู้ดูแล")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            if let res = try? await APIClient.shared.caregiverDetail(id: caregiverId) {
                caregiver = res.caregiver
                reviews = res.reviews
            }
            loading = false
        }
    }
}

/// แสดง chip ให้ตัดขึ้นบรรทัดใหม่อัตโนมัติ
struct FlowChips: View {
    let items: [String]

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            ForEach(items, id: \.self) { item in
                Text(item)
                    .font(.caption.weight(.semibold))
                    .padding(.horizontal, 10).padding(.vertical, 5)
                    .background(Theme.teal.opacity(0.12))
                    .foregroundStyle(Theme.tealDark)
                    .clipShape(Capsule())
            }
        }
    }
}

// MARK: - ฟอร์มจอง

struct BookingFormView: View {
    let caregiver: Caregiver
    @Environment(\.dismiss) private var dismiss

    @State private var date = Date()
    @State private var startTime = Date()
    @State private var hours = 2
    @State private var notes = ""
    @State private var error = ""
    @State private var success = ""
    @State private var submitting = false

    private var amount: Int { hours * Int(caregiver.hourlyRate) }

    var body: some View {
        NavigationStack {
            Form {
                if !error.isEmpty { Section { NoticeBox(kind: .error, text: error) } }
                if !success.isEmpty { Section { NoticeBox(kind: .success, text: success) } }

                Section("เวลาที่ต้องการใช้บริการ") {
                    DatePicker("วันที่", selection: $date, in: Date()..., displayedComponents: .date)
                    DatePicker("เวลาเริ่ม", selection: $startTime, displayedComponents: .hourAndMinute)
                    Picker("จำนวนชั่วโมง", selection: $hours) {
                        Text("2 ชั่วโมง").tag(2)
                        Text("3 ชั่วโมง").tag(3)
                        Text("4 ชั่วโมง").tag(4)
                    }
                }

                Section("หมายเหตุความต้องการเฉพาะ") {
                    TextField("เช่น ผู้สูงอายุมีเบาหวาน ต้องดูแลเรื่องอาหาร", text: $notes, axis: .vertical)
                        .lineLimit(2...5)
                }

                Section {
                    HStack {
                        Text("ยอดชำระโดยประมาณ").font(.subheadline)
                        Spacer()
                        Text("฿\(amount)").font(.title3.bold()).foregroundStyle(Theme.tealDark)
                    }
                }

                Section {
                    Button {
                        Task { await submit() }
                    } label: {
                        HStack {
                            Spacer()
                            if submitting { ProgressView() }
                            Text(submitting ? "กำลังส่งคำขอ..." : "ยืนยันการจอง").fontWeight(.bold)
                            Spacer()
                        }
                    }
                    .disabled(submitting)
                } footer: {
                    Text("ไมโครชิฟต์จองได้ครั้งละ 2–4 ชั่วโมง การจองจะอยู่ในสถานะ \"รอผู้ดูแลตอบรับ\"")
                }
            }
            .navigationTitle("จอง \(caregiver.name)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("ปิด") { dismiss() } }
            }
        }
    }

    private func submit() async {
        error = ""; success = ""
        submitting = true
        defer { submitting = false }

        let df = DateFormatter(); df.dateFormat = "yyyy-MM-dd"
        let tf = DateFormatter(); tf.dateFormat = "HH:mm"

        do {
            _ = try await APIClient.shared.createBooking(
                caregiverId: caregiver.id,
                date: df.string(from: date),
                startTime: tf.string(from: startTime),
                hours: hours,
                notes: notes
            )
            success = "จองสำเร็จ! รอผู้ดูแลตอบรับ ดูสถานะได้ที่แท็บ \"การจองของฉัน\""
            try? await Task.sleep(for: .seconds(1.6))
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}
