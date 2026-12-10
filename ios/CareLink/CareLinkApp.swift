import SwiftUI

@main
struct CareLinkApp: App {
    @StateObject private var app = AppState()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(app)
                .tint(Theme.teal)
        }
    }
}

struct RootView: View {
    @EnvironmentObject var app: AppState

    var body: some View {
        Group {
            if app.isLoading {
                VStack(spacing: 14) {
                    ProgressView()
                    Text("กำลังโหลด...").foregroundStyle(.secondary)
                }
            } else if app.user == nil {
                LoginView()
            } else if app.user?.role == "caregiver" {
                CaregiverTabs()
            } else {
                FamilyTabs()
            }
        }
        .task { await app.restoreSession() }
    }
}

/// สีและสไตล์กลางของแอป ให้เข้าชุดกับเว็บ (โทน teal) และตรงกับโลโก้จริง
enum Theme {
    static let teal = Color(red: 0.05, green: 0.58, blue: 0.53)
    static let tealDark = Color(red: 0.06, green: 0.46, blue: 0.43)
    static let tealSoft = Color(red: 0.94, green: 0.99, blue: 0.98)

    /// สีกรมท่าจากตัวอักษร "Carelink" ในโลโก้จริง — ใช้กับหัวข้อ/แบรนด์
    static let navy = Color(red: 0x1e / 255, green: 0x34 / 255, blue: 0x5d / 255)

    /// ไล่สีเขียว→เขียวอมฟ้าเดียวกับสัญลักษณ์หัวใจ/W ในโลโก้ ใช้กับปุ่มหลัก/องค์ประกอบเด่น
    static let brandGradient = LinearGradient(
        colors: [Color(red: 0x34 / 255, green: 0xa0 / 255, blue: 0x67 / 255), teal, tealDark],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
    )

    static func statusColor(_ status: String) -> Color {
        switch status {
        case "pending": return .orange
        case "accepted": return .blue
        case "completed": return .purple
        case "paid": return .green
        case "declined", "cancelled": return .red
        default: return .gray
        }
    }
}

/// ป้ายสถานะการจอง
struct StatusBadge: View {
    let status: String
    let label: String

    var body: some View {
        Text(label)
            .font(.caption2.weight(.bold))
            .padding(.horizontal, 10)
            .padding(.vertical, 4)
            .background(Theme.statusColor(status).opacity(0.15))
            .foregroundStyle(Theme.statusColor(status))
            .clipShape(Capsule())
    }
}

/// แถวดาวคะแนน
struct StarsView: View {
    let rating: Double
    var count: Int? = nil
    var size: CGFloat = 12

    var body: some View {
        HStack(spacing: 2) {
            ForEach(1...5, id: \.self) { i in
                Image(systemName: Double(i) <= rating.rounded() ? "star.fill" : "star")
                    .font(.system(size: size))
                    .foregroundStyle(.orange)
            }
            if let count {
                Text(count > 0 ? String(format: "%.1f (%d)", rating, count) : "ยังไม่มีรีวิว")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
    }
}

/// กล่องข้อความแจ้งเตือน
struct NoticeBox: View {
    enum Kind { case error, success, warning, info }
    let kind: Kind
    let text: String

    private var color: Color {
        switch kind {
        case .error: return .red
        case .success: return .green
        case .warning: return .orange
        case .info: return .blue
        }
    }

    private var icon: String {
        switch kind {
        case .error: return "exclamationmark.triangle.fill"
        case .success: return "checkmark.circle.fill"
        case .warning: return "bell.fill"
        case .info: return "info.circle.fill"
        }
    }

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: icon)
            Text(text).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .font(.footnote)
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(color.opacity(0.12))
        .foregroundStyle(color)
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }
}

/// สถานะว่างเปล่า
struct EmptyStateView: View {
    let icon: String
    let title: String
    var message: String? = nil

    var body: some View {
        VStack(spacing: 8) {
            Text(icon).font(.system(size: 40))
            Text(title).font(.headline)
            if let message {
                Text(message)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 40)
    }
}
