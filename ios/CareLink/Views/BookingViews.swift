import SwiftUI

// MARK: - การจองของครอบครัว

struct MyBookingsView: View {
    @State private var bookings: [Booking] = []
    @State private var loading = true
    @State private var error = ""
    @State private var success = ""
    @State private var busyId: String?
    @State private var reviewTarget: Booking?

    private var active: [Booking] { bookings.filter(\.isActive) }
    private var history: [Booking] { bookings.filter { !$0.isActive } }

    var body: some View {
        NavigationStack {
            Group {
                if loading && bookings.isEmpty {
                    ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
                } else if bookings.isEmpty {
                    EmptyStateView(
                        icon: "📅",
                        title: "คุณยังไม่มีการจอง",
                        message: "ค้นหาผู้ดูแลใกล้บ้านแล้วจองไมโครชิฟต์แรกได้เลย"
                    )
                } else {
                    List {
                        if !error.isEmpty {
                            Section { NoticeBox(kind: .error, text: error) }
                        }
                        if !success.isEmpty {
                            Section { NoticeBox(kind: .success, text: success) }
                        }
                        if !active.isEmpty {
                            Section("กำลังดำเนินการ") {
                                ForEach(active) { b in row(b) }
                            }
                        }
                        if !history.isEmpty {
                            Section("ประวัติการจอง") {
                                ForEach(history) { b in row(b) }
                            }
                        }
                    }
                    .refreshable { await load() }
                }
            }
            .navigationTitle("การจองของฉัน")
            .task { await load() }
            .sheet(item: $reviewTarget) { b in
                ReviewSheet(booking: b) {
                    success = "ขอบคุณสำหรับรีวิว!"
                    Task { await load() }
                }
            }
        }
    }

    @ViewBuilder
    private func row(_ b: Booking) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(b.caregiverName).font(.headline)
                Spacer()
                StatusBadge(status: b.status, label: b.statusLabel)
            }
            Text("\(b.date) เวลา \(b.startTime) น. · \(Int(b.hours)) ชม.")
                .font(.caption).foregroundStyle(.secondary)

            if let n = b.notes, !n.isEmpty {
                Text("หมายเหตุ: \(n)").font(.caption).foregroundStyle(.secondary)
            }

            Text("ยอดรวม ฿\(Int(b.amount))")
                .font(.subheadline.bold()).foregroundStyle(Theme.tealDark)

            HStack(spacing: 10) {
                if b.status == "pending" || b.status == "accepted" {
                    actionButton("ยกเลิกการจอง", role: .destructive, id: b.id) {
                        try await APIClient.shared.bookingAction(id: b.id, action: "cancel")
                    }
                }
                if b.status == "completed" {
                    actionButton("💳 ชำระเงิน", role: .primary, id: b.id) {
                        try await APIClient.shared.pay(bookingId: b.id)
                    }
                }
                if b.status == "paid" {
                    if b.alreadyReviewed {
                        Text("✓ รีวิวแล้ว").font(.caption).foregroundStyle(Theme.tealDark)
                    } else {
                        Button("⭐ ให้คะแนนบริการ") { reviewTarget = b }
                            .font(.caption.weight(.bold))
                            .buttonStyle(.bordered)
                    }
                }
            }
        }
        .padding(.vertical, 4)
    }

    private enum ButtonRole { case primary, destructive }

    @ViewBuilder
    private func actionButton(_ title: String, role: ButtonRole, id: String, action: @escaping () async throws -> Void) -> some View {
        Button {
            Task {
                busyId = id; error = ""; success = ""
                do {
                    try await action()
                    success = "ดำเนินการสำเร็จ"
                    await load()
                } catch {
                    self.error = error.localizedDescription
                }
                busyId = nil
            }
        } label: {
            if busyId == id { ProgressView() } else { Text(title).font(.caption.weight(.bold)) }
        }
        .buttonStyle(.bordered)
        .tint(role == .primary ? Theme.teal : .red)
        .disabled(busyId != nil)
    }

    private func load() async {
        loading = true
        do {
            bookings = try await APIClient.shared.myBookings()
            error = ""
        } catch {
            self.error = error.localizedDescription
        }
        loading = false
    }
}

// MARK: - ฟอร์มรีวิว

struct ReviewSheet: View {
    let booking: Booking
    let onDone: () -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var rating = 5
    @State private var comment = ""
    @State private var error = ""
    @State private var submitting = false

    var body: some View {
        NavigationStack {
            Form {
                if !error.isEmpty { Section { NoticeBox(kind: .error, text: error) } }

                Section("ให้คะแนน \(booking.caregiverName)") {
                    HStack(spacing: 8) {
                        ForEach(1...5, id: \.self) { i in
                            Button {
                                rating = i
                            } label: {
                                Image(systemName: i <= rating ? "star.fill" : "star")
                                    .font(.title2)
                                    .foregroundStyle(.orange)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .center)
                }

                Section("ความคิดเห็น") {
                    TextField("เล่าประสบการณ์การใช้บริการของคุณ...", text: $comment, axis: .vertical)
                        .lineLimit(3...6)
                }

                Section {
                    Button {
                        Task { await submit() }
                    } label: {
                        HStack {
                            Spacer()
                            if submitting { ProgressView() }
                            Text(submitting ? "กำลังส่ง..." : "ส่งรีวิว").fontWeight(.bold)
                            Spacer()
                        }
                    }
                    .disabled(submitting || comment.trimmingCharacters(in: .whitespaces).count < 2)
                }
            }
            .navigationTitle("ให้คะแนนบริการ")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("ปิด") { dismiss() } }
            }
        }
    }

    private func submit() async {
        error = ""
        submitting = true
        defer { submitting = false }
        do {
            try await APIClient.shared.submitReview(bookingId: booking.id, rating: rating, comment: comment)
            onDone()
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// MARK: - หน้าบัญชี (ใช้ร่วมทั้งสองบทบาท)

struct AccountView: View {
    @EnvironmentObject var app: AppState
    @State private var showServerSettings = false

    var body: some View {
        NavigationStack {
            Form {
                Section("บัญชีของฉัน") {
                    LabeledContent("ชื่อ", value: app.user?.name ?? "-")
                    LabeledContent("เบอร์โทร", value: app.user?.phone ?? "-")
                    LabeledContent("บทบาท", value: app.user?.roleLabel ?? "-")
                }

                if app.user?.role == "caregiver", let p = app.profile {
                    Section("ข้อมูลผู้ดูแล") {
                        LabeledContent("ค่าบริการ", value: "฿\(Int(p.hourlyRate)) / ชม.")
                        LabeledContent("คะแนน", value: p.ratingCount > 0
                                       ? String(format: "%.1f ★ (%d รีวิว)", p.ratingAvg, p.ratingCount)
                                       : "ยังไม่มีรีวิว")
                        LabeledContent("สถานะยืนยันตัวตน", value: verificationLabel(p.verificationStatus))
                    }
                    if p.verificationStatus != "approved" {
                        Section {
                            NoticeBox(
                                kind: .warning,
                                text: "บัญชียังไม่ผ่านการยืนยันตัวตน กรุณาส่งเอกสารบัตรประชาชนผ่านเว็บที่ \(app.baseURL)/verification จึงจะรับงานได้"
                            )
                        }
                    }
                }

                Section {
                    Button {
                        showServerSettings = true
                    } label: {
                        Label("ตั้งค่าที่อยู่เซิร์ฟเวอร์", systemImage: "gearshape")
                    }
                } footer: {
                    Text("ปัจจุบัน: \(app.baseURL)")
                }

                Section {
                    Button("ออกจากระบบ", role: .destructive) { app.logout() }
                }
            }
            .navigationTitle("บัญชี")
            .sheet(isPresented: $showServerSettings) { ServerSettingsView() }
            .task { await app.refreshProfile() }
        }
    }

    private func verificationLabel(_ s: String) -> String {
        switch s {
        case "approved": return "ยืนยันตัวตนแล้ว ✓"
        case "rejected": return "ไม่ผ่านการตรวจสอบ"
        default: return "รอตรวจสอบเอกสาร"
        }
    }
}
