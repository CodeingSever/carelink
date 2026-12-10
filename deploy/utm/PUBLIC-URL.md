# CareLink เปิดสาธารณะผ่าน ngrok (static domain — URL คงที่ ไม่เปลี่ยน)

## URL ถาวร

**https://drainage-seismic-tartness.ngrok-free.dev**

| หน้า | ลิงก์ |
|---|---|
| เว็บผู้ใช้งาน | https://drainage-seismic-tartness.ngrok-free.dev |
| เว็บแอดมิน | https://drainage-seismic-tartness.ngrok-free.dev/admin |

ต้นทางคือ VM `Ubuntu 26.04 Server` (192.168.64.60:4000)

## ✅ URL นี้ไม่เปลี่ยนอีกแล้ว

เปลี่ยนจาก Cloudflare Quick Tunnel (สุ่มชื่อใหม่ทุกครั้ง) มาเป็น **ngrok static domain** ของบัญชีฟรี
`drainage-seismic-tartness.ngrok-free.dev` ผูกกับบัญชี ngrok ถาวร — รีบูต/เน็ตหลุด กลับมาก็ชื่อเดิม

- LaunchAgent: `com.carelink.ngrok` → `ngrok start carelink` (KeepAlive, เปิดเองตอนบูต + เปิดใหม่ถ้าหลุด)
- config ของ tunnel: `~/Library/Application Support/ngrok/ngrok.yml` (บล็อก `tunnels.carelink`)
- log: `tail -f /tmp/carelink-ngrok.log`
- dashboard ngrok: <https://dashboard.ngrok.com/>

### ปิด / เปิด tunnel เอง

```bash
launchctl unload ~/Library/LaunchAgents/com.carelink.ngrok.plist   # ปิด
launchctl load   ~/Library/LaunchAgents/com.carelink.ngrok.plist   # เปิด
```

### Google Sign-In

ใช้ได้แล้ว เพราะมี origin คงที่ให้ลงทะเบียน — เพิ่ม **`https://drainage-seismic-tartness.ngrok-free.dev`**
ใน Google Cloud Console > APIs & Services > Credentials > OAuth client
(`820534271522-p4upb8ee4i5bke41ur7ehdtqankmq131`) > **Authorized JavaScript origins**
(ทำครั้งเดียว ไม่ต้องแก้อีก)

### ของเดิม (Cloudflare) — ปิดไว้แล้ว

`~/Library/LaunchAgents/com.carelink.tunnel.plist.cloudflared-bak` + `~/.carelink/tunnel.sh` ยังอยู่เผื่อย้อนกลับ
ถ้าจะกลับไปใช้ cloudflared: เปลี่ยนชื่อ plist กลับเป็น `.plist` แล้ว `launchctl load`

## สิ่งที่ทำเพื่อความปลอดภัยก่อนเปิดออกเน็ต

1. **เปลี่ยนรหัสแอดมิน** จาก `admin123` เป็นรหัสสุ่ม 20 ตัวอักษร (ดูที่ `ADMIN-PASSWORD.txt`)
2. **ปิดบัญชีทดลองทั้ง 9 บัญชี** (family123 / care123 ใช้ไม่ได้แล้ว) — ตั้งรหัสสุ่มยาวให้ทุกบัญชี
3. ตรวจแล้วว่า `.env` และไฟล์ฐานข้อมูล **เข้าถึงจากเว็บไม่ได้** (ทุก path ที่ไม่ใช่ /api ถูกส่งกลับเป็น index.html)

## ยังควรระวัง

- ถ้ามีคนสมัครสมาชิกจริงและอัปโหลดรูปบัตรประชาชน ข้อมูลนั้นจะอยู่บน VM เครื่องนี้ (PostgreSQL + เข้ารหัส PDPA)
- ระบบชำระเงินเป็น Omise **test mode** ไม่มีการตัดเงินจริง
