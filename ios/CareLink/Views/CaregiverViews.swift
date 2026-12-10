import SwiftUI

struct CaregiverTabs: View {
    var body: some View {
        TabView {
            CaregiverJobsView()
                .tabItem { Label("งานของฉัน", systemImage: "briefcase") }
            CaregiverEarningsView()
                .tabItem { Label("รายได้", systemImage: "banknote") }
            AccountView()
                .tabItem { Label("บัญชี", systemImage: "person.crop.circle") }
        }
    }
}

// MARK: - งานของผู้ดูแล

struct CaregiverJobsView: View {
    @EnvironmentObject var app: AppState

    @State private var bookings: [Booking] = []
    @State private var loading = true
    @State private var error = ""
    @State private var success = ""
    @State private var busyId: String?

    private var pending: [Booking] { bookings.filter { $0.status == "pending" } }
    private var confirmed: [Booking] { bookings.filter { ["accepted", "completed"].contains($0.status) } }
    private var history: [Booking] { bookings.filter { ["paid", "declined", "cancelled"].contains($0.status) } }

    var body: some View {
        NavigationStack {
            List {
                if !app.isCaregiverApproved {
                    Section {
                        NoticeBox(
                            kind: .warning,
                            text: "บัญชียังไม่ผ่านการยืนยันตัวตน จึงยังรับงานไม่ได้ กรุณาส่งเอกสารบัตรประชาชนผ่านเว็บก่อน"
                        )
                    }
                }
                if !error.isEmpty { Section { NoticeBox(kind: .error, text: error) } }
                if !success.isEmpty { Section { NoticeBox(kind: .success, text: success) } }

                Section("คำขอจองใหม่ (\(pending.count))") {
                    if pending.isEmpty {
                        Text("ยังไม่มีคำขอจองใหม่").font(.subheadline).foregroundStyle(.secondary)
                    } else {
                        ForEach(pending) { b in jobRow(b) }
                    }
                }

                Section("งานที่ยืนยันแล้ว (\(confirmed.count))") {
                    if confirmed.isEmpty {
                        Text("ยังไม่มีงานที่ยืนยัน").font(.subheadline).foregroundStyle(.secondary)
                    } else {
                        ForEach(confirmed) { b in jobRow(b) }
                    }
                }

                if !history.isEmpty {
                    Section("ประวัติงาน") {
                        ForEach(history) { b in jobRow(b) }
                    }
                }
            }
            .navigationTitle("งานของฉัน")
            .refreshable { await load() }
            .task {
                await app.refreshProfile()
                await load()
            }
        }
    }

    @ViewBuilder
    private func jobRow(_ b: Booking) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(b.familyName).font(.headline)
                Spacer()
                StatusBadge(status: b.status, label: b.statusLabel)
            }
            Text("\(b.date) เวลา \(b.startTime) น. · \(Int(b.hours)) ชม.")
                .font(.caption).foregroundStyle(.secondary)

            if let n = b.notes, !n.isEmpty {
                Text("หมายเหตุ: \(n)").font(.caption).foregroundStyle(.secondary)
            }

            Text("คุณจะได้รับ ฿\(Int(b.caregiverPayout))  (ยอดรวม ฿\(Int(b.amount)))")
                .font(.subheadline.bold()).foregroundStyle(Theme.tealDark)

            HStack(spacing: 10) {
                if b.status == "pending" {
                    Button {
                        run(b.id) { try await APIClient.shared.bookingAction(id: b.id, action: "accept") }
                    } label: {
                        if busyId == b.id { ProgressView() } else { Text("รับงาน").font(.caption.weight(.bold)) }
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Theme.teal)
                    .disabled(busyId != nil || !app.isCaregiverApproved)

                    Button("ปฏิเสธ") {
                        run(b.id) { try await APIClient.shared.bookingAction(id: b.id, action: "decline") }
                    }
                    .font(.caption.weight(.bold))
                    .buttonStyle(.bordered)
                    .tint(.red)
                    .disabled(busyId != nil)
                }
                if b.status == "accepted" {
                    Button {
                        run(b.id) { try await APIClient.shared.bookingAction(id: b.id, action: "complete") }
                    } label: {
                        if busyId == b.id { ProgressView() } else { Text("✔ ทำเครื่องหมายว่าเสร็จแล้ว").font(.caption.weight(.bold)) }
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Theme.teal)
                    .disabled(busyId != nil)
                }
                if b.status == "completed" {
                    Text("รอครอบครัวชำระเงิน").font(.caption).foregroundStyle(.secondary)
                }
            }
        }
        .padding(.vertical, 4)
    }

    private func run(_ id: String, _ action: @escaping () async throws -> Void) {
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

// MARK: - รายได้

struct CaregiverEarningsView: View {
    @EnvironmentObject var app: AppState
    @State private var bookings: [Booking] = []
    @State private var loading = true

    private var paid: [Booking] { bookings.filter { $0.status == "paid" } }
    private var totalEarnings: Int { Int(paid.reduce(0) { $0 + $1.caregiverPayout }) }
    private var totalHours: Int { Int(paid.reduce(0) { $0 + $1.hours }) }
    private var upcoming: Int { Int(bookings.filter { ["accepted", "completed"].contains($0.status) }.reduce(0) { $0 + $1.caregiverPayout }) }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    statCard("รายได้สะสม (หลังหักค่าคอมมิชชั่น)", "฿\(totalEarnings)", "banknote.fill")
                    HStack(spacing: 14) {
                        statCard("ชั่วโมงสะสม", "\(totalHours) ชม.", "clock.fill")
                        statCard("รอรับเงิน", "฿\(upcoming)", "hourglass")
                    }

                    if let p = app.profile {
                        statCard("ค่าบริการต่อชั่วโมง", "฿\(Int(p.hourlyRate))", "tag.fill")
                    }

                    if paid.isEmpty {
                        EmptyStateView(icon: "💰", title: "ยังไม่มีรายได้", message: "เมื่อครอบครัวชำระเงินแล้ว รายได้จะแสดงที่นี่")
                    } else {
                        VStack(alignment: .leading, spacing: 10) {
                            Text("งานที่ได้รับเงินแล้ว").font(.headline)
                            ForEach(paid) { b in
                                HStack {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(b.familyName).font(.subheadline.bold())
                                        Text("\(b.date) · \(Int(b.hours)) ชม.")
                                            .font(.caption).foregroundStyle(.secondary)
                                    }
                                    Spacer()
                                    Text("+฿\(Int(b.caregiverPayout))")
                                        .font(.subheadline.bold()).foregroundStyle(.green)
                                }
                                .padding(.vertical, 6)
                                Divider()
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding()
                        .background(Color(.secondarySystemGroupedBackground))
                        .clipShape(RoundedRectangle(cornerRadius: 14))
                    }
                }
                .padding()
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("รายได้")
            .refreshable { await load() }
            .task { await load() }
        }
    }

    private func statCard(_ title: String, _ value: String, _ icon: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Label(title, systemImage: icon)
                .font(.caption)
                .foregroundStyle(.secondary)
            Text(value).font(.title2.bold()).foregroundStyle(Theme.tealDark)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding()
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    private func load() async {
        bookings = (try? await APIClient.shared.myBookings()) ?? []
        loading = false
    }
}
