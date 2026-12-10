# VM: Ubuntu 26.04 Server (arm64) บน UTM

เซิร์ฟเวอร์ Linux เปล่า ๆ พร้อมใช้งาน ติดตั้งแบบอัตโนมัติ (autoinstall) ทั้งหมด

## ข้อมูลเข้าใช้งาน

| รายการ | ค่า |
|---|---|
| ชื่อ VM ใน UTM | **Ubuntu 26.04 Server** |
| OS | Ubuntu 26.04.1 LTS (aarch64) — kernel 7.0 |
| CPU / RAM | 4 vCPU / 4 GB |
| ดิสก์ | 64 GB (ใช้จริง ~7 GB) |
| **IP** | **192.168.64.60** (คงที่) |
| ผู้ใช้ | `ubuntu` |
| รหัสผ่าน | `ubuntu123` |
| sudo | ใช้ได้โดยไม่ต้องใส่รหัส |
| Timezone | Asia/Bangkok |

> VM อีกตัว `CareLink Server` ใช้ IP **192.168.64.50** — ไม่ชนกัน

## เข้าใช้งาน

```bash
ssh -i deploy/utm/carelink_key ubuntu@192.168.64.60
```

หรือใช้รหัสผ่าน:
```bash
ssh ubuntu@192.168.64.60      # รหัส ubuntu123
```

## สั่งเปิด/ปิด VM

```bash
UTMCTL="/Applications/UTM.app/Contents/MacOS/utmctl"
"$UTMCTL" start  "Ubuntu 26.04 Server"
"$UTMCTL" stop   "Ubuntu 26.04 Server"
"$UTMCTL" status "Ubuntu 26.04 Server"
```

## ของที่ติดตั้งไว้ให้แล้ว

- OpenSSH server (เปิดอัตโนมัติตอนบูต)
- qemu-guest-agent (ให้ `utmctl` คุย/ดู IP ได้)
- curl, wget, git, htop, unzip, ca-certificates
- ออกอินเทอร์เน็ตได้ผ่าน NAT ของ UTM

## บันทึกจากการติดตั้งจริง

1. **ISO ที่ให้มาตอนแรกเป็น amd64** แต่ Mac เป็น Apple Silicon (arm64) — ถ้าใช้ต้อง emulate
   ทั้ง CPU (ช้ามาก ~10-20 เท่า) จึงเปลี่ยนไปใช้ ISO **arm64** แทน รันด้วย Apple Hypervisor เต็มความเร็ว

2. **Subiquity ถามยืนยันก่อนล้างดิสก์** แม้จะใส่ `interactive-sections: []` แล้วก็ตาม
   (เพราะ autoinstall ส่งผ่าน cloud-init ไม่ใช่ kernel cmdline) ตัวติดตั้งจะค้างรอ input
   → แก้โดยส่งคีย์เข้า VM ผ่าน AppleScript:
   ```bash
   osascript -e 'tell application "UTM" to input keystroke (virtual machine named "Ubuntu 26.04 Server") text "yes\n"'
   ```

3. **หลังติดตั้งเสร็จต้องถอด CD ออก** ไม่งั้นบูตกลับเข้าตัวติดตั้งซ้ำ
   (ลบ drive ประเภท `CD` ออกจาก config.plist — ตั้ง `ImageName` เป็นค่าว่างไม่ได้ QEMU จะ error)

4. **ระวังพื้นที่ดิสก์** — ISO 2.9GB + ดิสก์ VM ~7GB รวมแล้วกินเยอะ
   ลบ ISO ออกจาก bundle หลังติดตั้งเสร็จได้เลย

## ไฟล์ที่เกี่ยวข้อง

- `ubuntu2604-autoinstall.yaml` — คอนฟิก autoinstall ที่ใช้ (ผู้ใช้ / SSH / เครือข่าย / พาร์ทิชัน)
- `carelink_key` — SSH key (ใช้ร่วมกับ VM CareLink Server)

---

## CareLink รันบนเซิร์ฟเวอร์ตัวนี้แล้ว

| | |
|---|---|
| เว็บผู้ใช้งาน | **http://192.168.64.60:4000** |
| เว็บแอดมิน | http://192.168.64.60:4000/admin |
| ที่อยู่แอป | `/opt/carelink` |
| Node.js | v22.22.1 (จากคลังของ Ubuntu 26.04 โดยตรง ไม่ต้องเพิ่ม NodeSource) |
| systemd service | `carelink` (เปิดเองตอนบูต + รีสตาร์ทเองถ้าแครช) |

```bash
sudo systemctl status carelink     # สถานะ
sudo systemctl restart carelink    # รีสตาร์ท
sudo journalctl -u carelink -f     # ดู log สด
```

### อัปเดตโค้ดขึ้นเซิร์ฟเวอร์นี้

```bash
cd "/Users/dev/Desktop/ก/carelink"
tar --exclude='node_modules' --exclude='server/data' \
    -czf /tmp/app.tgz server shared package.json package-lock.json client/dist admin/dist
scp -i deploy/utm/carelink_key /tmp/app.tgz ubuntu@192.168.64.60:/tmp/
ssh -i deploy/utm/carelink_key ubuntu@192.168.64.60 \
  'tar -xzf /tmp/app.tgz -C /opt/carelink && sudo systemctl restart carelink'
```

> เซิร์ฟเวอร์ทั้งสองตัวรัน CareLink คนละชุด ฐานข้อมูลแยกกัน:
> `192.168.64.50` (Ubuntu 24.04) และ `192.168.64.60` (Ubuntu 26.04)
