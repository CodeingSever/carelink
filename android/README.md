# CareLink Android App

แอป Android เวอร์ชันเนทีฟของ CareLink เขียนด้วย **Kotlin + Jetpack Compose** เชื่อมต่อกับ backend API
เดียวกับเว็บและแอป iOS (`server/`) — ไม่มีการเก็บข้อมูลซ้ำซ้อน ทุกอย่างอ่าน/เขียนผ่าน REST API เดียวกัน

## ฟีเจอร์ที่มี

- เข้าสู่ระบบ / สมัครสมาชิก (ครอบครัว/ผู้ดูแล) พร้อมปุ่มกรอกบัญชีทดลองใช้อย่างรวดเร็ว
- ค้นหาผู้ดูแล + ดูโปรไฟล์ + จองไมโครชิฟต์
- แดชบอร์ดครอบครัว: ยกเลิกการจอง, ชำระเงิน (จำลองด้วยบัตรเครดิต/เดบิต), ให้คะแนนบริการ
- แดชบอร์ดผู้ดูแล: รับ/ปฏิเสธงาน, ทำเครื่องหมายว่าเสร็จสิ้น, ดูรายได้สะสม, แสดงป้าย "🤖 AI ตอบรับให้อัตโนมัติ"
- ตั้งค่าที่อยู่เซิร์ฟเวอร์ได้เองในแอป (รองรับทั้งอีมูเลเตอร์และมือถือจริง)
- **Compose Preview**: ดูหน้าตา UI ได้ทันทีในแถบ "Split"/"Design" ของ Android Studio โดยไม่ต้องรันบนอีมูเลเตอร์/มือถือเลย
  (ดูไฟล์ `app/src/main/java/com/carelink/app/ui/screens/Previews.kt` — ใช้ข้อมูลตัวอย่างในตัว)

## โครงสร้างโปรเจกต์

```
android/
  app/src/main/java/com/carelink/app/
    MainActivity.kt              - จุดเริ่มต้นแอป + Navigation (bottom nav ตามบทบาท)
    data/
      Models.kt                  - โมเดลข้อมูล (แปลงจาก JSON ด้วย org.json ล้วน ไม่ใช้ Gson/Moshi)
      ApiClient.kt                - เรียก API ด้วย HttpURLConnection ล้วน (ไม่ใช้ Retrofit/OkHttp)
      AppViewModel.kt             - state กลางของแอป (user/profile) ผ่าน StateFlow
    ui/
      theme/Theme.kt              - สีธีมเขียวทีล ให้ตรงกับเว็บ/iOS
      screens/                    - แต่ละหน้าจอ (Login, Register, Search, CaregiverDetail,
                                    FamilyDashboard, CaregiverDashboard, Profile, Previews)
```

**หลักการออกแบบ**: ไม่ใช้ไลบรารีเครือข่าย/JSON ภายนอก (Retrofit, Gson, OkHttp) เพื่อให้โปรเจกต์เบา
ดาวน์โหลด dependency น้อยที่สุด — ใช้เฉพาะ `HttpURLConnection` + `org.json` ที่มากับ Android SDK อยู่แล้ว
(แนวทางเดียวกับที่ฝั่งเซิร์ฟเวอร์เลือกใช้ `node:sqlite` แทน `better-sqlite3`)

## วิธีรัน

### ผ่าน Android Studio (แนะนำ)

1. เปิดโฟลเดอร์ `android/` ด้วย Android Studio รอ Gradle sync เสร็จ
2. เสียบมือถือ Android จริงผ่าน USB (เปิด USB debugging ไว้) **หรือ** สร้าง/เปิดอีมูเลเตอร์ผ่าน Device Manager
3. เลือกอุปกรณ์ที่แถบเครื่องมือด้านบน แล้วกด ▶️ Run

### ผ่าน command line

```bash
cd android
./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n com.carelink.app/.MainActivity
```

## ⚠️ การเชื่อมต่อเซิร์ฟเวอร์จากอีมูเลเตอร์ — จุดที่มักติดปัญหา

ค่าเริ่มต้นของแอปคือ `http://10.0.2.2:4000` ซึ่งปกติเป็นที่อยู่พิเศษที่ Android Emulator ใช้แทน
"localhost ของเครื่อง Mac ที่รันอยู่" **แต่กับอีมูเลเตอร์รุ่นใหม่ที่ใช้ระบบเครือข่ายจำลองแบบ "netsim"
(แสดง log ว่า "Activated packet streamer" / "Successfully initialized netsim WiFi" ตอนบูต) พบว่า
`10.0.2.2` อาจเชื่อมต่อไม่ได้ (`SocketTimeoutException`) แม้ ping ผ่านได้ปกติ**

**วิธีแก้ที่ยืนยันแล้วว่าใช้ได้**: ใช้ `adb reverse` แทน — สร้างอุโมงค์ตรงผ่าน ADB เอง ไม่ผ่านเครือข่ายจำลองเลย

```bash
adb reverse tcp:4000 tcp:4000
```

จากนั้นตั้งค่าที่อยู่เซิร์ฟเวอร์ในแอป (หน้าล็อกอิน → "⚙ ตั้งค่าที่อยู่เซิร์ฟเวอร์") เป็น:

```
http://localhost:4000
```

คำสั่ง `adb reverse` ต้องรันใหม่ทุกครั้งที่รีสตาร์ทอีมูเลเตอร์ (ค่าอยู่แค่ในเซสชันของ adb) — ถ้าอยากให้สะดวก
สามารถเพิ่มเป็นสคริปต์ helper หรือรันคำสั่งนี้ทันทีหลังอีมูเลเตอร์บูตเสร็จ

**ถ้ารันบนมือถือจริง** ให้ใช้ IP ของเครื่อง Mac แทน (เช่น `http://192.168.1.20:4000`) และต้องอยู่ Wi-Fi
วงเดียวกัน — `adb reverse` ใช้ไม่ได้กับมือถือจริงที่ไม่ได้เสียบสาย USB

## หมายเหตุเรื่องพื้นที่ดิสก์ (Android Emulator)

Android Emulator system image หนึ่งตัวใช้พื้นที่ ~4.3GB+ และต้องการพื้นที่ว่างเพิ่มอีกพอสมควรระหว่างบูต
ถ้าเจอ error `"Not enough space to create userdata partition"` ให้ตรวจสอบพื้นที่ว่างของดิสก์ก่อน
(`df -h /`) — ไม่ใช่ปัญหาที่แก้ด้วยการปรับ `disk.dataPartition.size` ใน AVD config เพียงอย่างเดียว
เพราะระบบต้องมีพื้นที่รองรับการขยาย system image ด้วย
