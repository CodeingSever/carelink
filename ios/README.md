# 📱 CareLink iOS App

แอป iOS (SwiftUI) ที่เชื่อมต่อกับ CareLink API ตัวเดียวกับเว็บ

---

> ✅ เครื่องนี้พร้อมใช้งานแล้ว: Xcode 26.6 + ยอมรับ license แล้ว + simulator iOS 26.5 ติดตั้งครบ
> และ build ผ่านเรียบร้อย (ทดสอบรันบน iPhone 17 Pro สำเร็จ)

---

## วิธีรัน

### 1) เปิดเซิร์ฟเวอร์ CareLink ก่อน

```bash
cd "/Users/dev/Desktop/Farm Web/carelink" && npm start
```

### 2) เปิดโปรเจกต์ใน Xcode

```bash
open "/Users/dev/Desktop/Farm Web/carelink/ios/CareLink.xcodeproj"
```

เลือก simulator (เช่น **iPhone 17 Pro**) ที่แถบด้านบน แล้วกด **▶︎ Run** (หรือ `Cmd + R`)

### หรือ build + ติดตั้ง + เปิดจากบรรทัดคำสั่ง

```bash
cd "/Users/dev/Desktop/Farm Web/carelink/ios"
xcodebuild -project CareLink.xcodeproj -scheme CareLink \
  -destination 'platform=iOS Simulator,name=iPhone 17 Pro' \
  -derivedDataPath build build

open -a Simulator
xcrun simctl boot "iPhone 17 Pro" 2>/dev/null
xcrun simctl install booted build/Build/Products/Debug-iphonesimulator/CareLink.app
xcrun simctl launch booted com.carelink.app
```

> **ถ้า `simctl` ค้าง** — มักเกิดตอน simulator boot ครั้งแรก (migrate ข้อมูลนานหลายสิบวินาที)
> แก้ด้วย `killall -9 com.apple.CoreSimulator.CoreSimulatorService` แล้ว boot ใหม่
> และต้องเปิด `open -a Simulator` ค้างไว้ก่อน `launch` เสมอ

---

## บัญชีทดลอง

หน้าเข้าสู่ระบบมีปุ่มกรอกให้อัตโนมัติ

| บทบาท | เบอร์โทร | รหัสผ่าน |
|---|---|---|
| ครอบครัว | `0811111111` | `family123` |
| ผู้ดูแล | `0822222222` | `care123` |

> บัญชีแอดมินใช้ในแอปไม่ได้ (ต้องใช้เว็บแอดมินที่ `/admin`) — แอปจะแจ้งเตือนถ้าลองล็อกอิน

---

## ฟีเจอร์ในแอป

### 👨‍👩‍👧 โหมดครอบครัว
- **ค้นหาผู้ดูแล** — ค้นด้วยชื่อ/ทักษะ กรองราคาสูงสุด เรียงตามคะแนนหรือราคา
- **โปรไฟล์ผู้ดูแล** — ประวัติ ทักษะ คะแนน และรีวิวทั้งหมด
- **จองไมโครชิฟต์** — เลือกวัน เวลา จำนวนชั่วโมง (2–4 ชม.) คำนวณยอดให้อัตโนมัติ
- **การจองของฉัน** — ติดตามสถานะ ยกเลิก ชำระเงิน และให้คะแนนรีวิว

### 🧑‍⚕️ โหมดผู้ดูแล
- **งานของฉัน** — รับ/ปฏิเสธคำขอจอง และทำเครื่องหมายว่าให้บริการเสร็จแล้ว
- **รายได้** — รายได้สะสมหลังหักค่าคอมมิชชั่น ชั่วโมงสะสม และยอดที่รอรับ
- แจ้งเตือนถ้าบัญชียังไม่ผ่านการยืนยันตัวตน (รับงานไม่ได้จนกว่าจะอนุมัติ)

---

## โครงสร้างโค้ด

```
ios/
├── CareLink.xcodeproj/          # โปรเจกต์ Xcode
└── CareLink/
    ├── CareLinkApp.swift         # จุดเริ่มต้นแอป + Theme + คอมโพเนนต์ร่วม
    ├── Models/Models.swift       # โครงสร้างข้อมูล (Codable) ตรงกับ API
    ├── Networking/
    │   ├── APIClient.swift       # เรียก API ด้วย async/await + จัดการ token
    │   └── AppState.swift        # สถานะผู้ใช้ที่ล็อกอินอยู่
    ├── Views/
    │   ├── LoginView.swift       # เข้าสู่ระบบ + ตั้งค่าที่อยู่เซิร์ฟเวอร์
    │   ├── RegisterView.swift    # สมัครสมาชิก 2 บทบาท
    │   ├── FamilyViews.swift     # ค้นหา / โปรไฟล์ / ฟอร์มจอง
    │   ├── BookingViews.swift    # การจองของฉัน / รีวิว / บัญชี
    │   └── CaregiverViews.swift  # งานของผู้ดูแล / รายได้
    └── Resources/
        ├── Info.plist
        └── Assets.xcassets/
```

> โปรเจกต์ใช้ **synchronized folder** ของ Xcode 16+ — เพิ่มไฟล์ `.swift` ใหม่ในโฟลเดอร์
> `CareLink/` แล้ว Xcode จะรวมเข้า target ให้เองอัตโนมัติ ไม่ต้องแก้ project file

---

## การตั้งค่าที่อยู่เซิร์ฟเวอร์

ค่าเริ่มต้นคือ `http://localhost:4000` ซึ่งใช้ได้ทันทีบน **iOS Simulator**
(simulator ใช้เครือข่ายร่วมกับ Mac จึงเข้า localhost ได้โดยตรง)

**ถ้ารันบน iPhone เครื่องจริง** ต้องเปลี่ยนเป็น IP ของ Mac:

1. หา IP ของ Mac: `ipconfig getifaddr en0`
2. ในแอป กดปุ่ม **⚙️ ตั้งค่าที่อยู่เซิร์ฟเวอร์** (หน้าเข้าสู่ระบบ หรือแท็บบัญชี)
3. ใส่ `http://<IP ของ Mac>:4000` เช่น `http://192.168.1.20:4000`
4. iPhone กับ Mac ต้องอยู่ Wi-Fi วงเดียวกัน

---

## ⚠️ หมายเหตุสำหรับการใช้งานจริง

- **`NSAllowsArbitraryLoads` ใน Info.plist เปิดไว้เพื่อการพัฒนาเท่านั้น** เพราะต้องต่อ `http://localhost`
  เมื่อขึ้นใช้งานจริงต้องเปลี่ยนเซิร์ฟเวอร์เป็น **HTTPS** แล้วลบคีย์นี้ออก มิฉะนั้น App Store จะไม่ผ่านการตรวจ
- token เก็บใน `UserDefaults` ซึ่งเหมาะกับ MVP — ของจริงควรย้ายไป **Keychain**
- ยังไม่มีหน้ายืนยันตัวตนในแอป (ทำผ่านเว็บ) — ขั้นตอนคือถ่ายภาพตนเองคู่บัตรประชาชน 1 ภาพ ซึ่งเหมาะกับกล้องมือถือมาก จึงเป็นฟีเจอร์ที่ควรย้ายมาทำในแอปเป็นลำดับถัดไป
- ยังไม่มี push notification เมื่อมีคำขอจองใหม่ — ต้องเพิ่ม APNs
