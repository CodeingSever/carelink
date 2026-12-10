# CareLink Server บน UTM (Linux VM)

จำลองการรัน CareLink บน **Linux server จริง** ด้วย VM ใน UTM แทนการรันบน macOS โดยตรง
ใกล้เคียงกับการ deploy ขึ้น production server (VPS/cloud) มากที่สุด

## สเปก VM

| รายการ | ค่า |
|---|---|
| ชื่อ VM ใน UTM | **CareLink Server** |
| OS | Ubuntu Server 24.04.4 LTS (ARM64, cloud image) |
| CPU / RAM | 2 vCPU / 2 GB |
| ดิสก์ | 3.5 GB (qcow2) |
| เครือข่าย | UTM Shared Network (vmnet) |
| **IP ของ VM** | **192.168.64.50** (ตั้งคงที่ ไม่พึ่ง DHCP) |
| IP ของเครื่อง Mac | 192.168.64.1 |
| Node.js | v22 (จาก NodeSource — ต้อง >= 22.5 เพราะใช้ `node:sqlite`) |
| ที่อยู่แอป | `/opt/carelink` |

## เข้าถึงเซิร์ฟเวอร์

| จาก | URL |
|---|---|
| เว็บผู้ใช้งาน | http://192.168.64.50:4000 |
| เว็บแอดมิน | http://192.168.64.50:4000/admin |
| API | http://192.168.64.50:4000/api/health |

### SSH

```bash
ssh -i deploy/utm/carelink_key carelink@192.168.64.50
```

บัญชีใน VM: ผู้ใช้ `carelink` รหัสผ่าน `carelink123` (sudo ได้แบบไม่ต้องใส่รหัส)
— เป็น VM ทดสอบภายในเครื่อง ไม่ได้เปิดออกอินเทอร์เน็ต

## สั่งงาน VM

```bash
UTMCTL="/Applications/UTM.app/Contents/MacOS/utmctl"
"$UTMCTL" start "CareLink Server"     # เปิด
"$UTMCTL" stop  "CareLink Server"     # ปิด
"$UTMCTL" status "CareLink Server"    # ดูสถานะ
```

## จัดการ service ใน VM

CareLink รันเป็น **systemd service** ชื่อ `carelink` เปิดอัตโนมัติตอนบูต และรีสตาร์ทเองถ้าแครช

```bash
sudo systemctl status carelink      # สถานะ
sudo systemctl restart carelink     # รีสตาร์ท
sudo journalctl -u carelink -f      # ดู log แบบเรียลไทม์
```

## ไฟล์ในโฟลเดอร์นี้

| ไฟล์ | ใช้ทำอะไร |
|---|---|
| `user-data` | cloud-init: สร้างผู้ใช้ ติดตั้ง Node.js 22 + qemu-guest-agent |
| `network-config` | cloud-init: ตั้ง IP คงที่ 192.168.64.50 |
| `meta-data` | cloud-init: instance-id / hostname |
| `carelink.service` | systemd unit ของ CareLink |
| `carelink_key(.pub)` | SSH key สำหรับเข้า VM แบบไม่ต้องใส่รหัสผ่าน |

## อัปเดตโค้ดขึ้น VM

```bash
cd "/Users/dev/Desktop/ก/carelink"
tar --exclude='node_modules' --exclude='server/data' \
    -czf /tmp/carelink-app.tgz server shared package.json package-lock.json client/dist admin/dist
scp -i deploy/utm/carelink_key /tmp/carelink-app.tgz carelink@192.168.64.50:/tmp/
ssh -i deploy/utm/carelink_key carelink@192.168.64.50 \
  'tar -xzf /tmp/carelink-app.tgz -C /opt/carelink && sudo systemctl restart carelink'
```

## บันทึกจากการติดตั้งจริง (ปัญหาที่เจอ + วิธีแก้)

1. **cloud-init ไม่เห็น seed แบบ ISO** — ISO ที่สร้างด้วย `hdiutil makehybrid` ไม่มี Rock Ridge
   ชื่อไฟล์เลยถูกแปลงเป็น `USER_DAT.;1` cloud-init หาไม่เจอ
   → **แก้โดยใช้ seed เป็นดิสก์ FAT** (label `CIDATA`) แทน ISO:
   `hdiutil create -size 8m -fs MS-DOS -volname CIDATA -layout NONE -o seed`

2. **guest ไม่ได้รับ DHCP จาก vmnet** — บูตค้างที่ `systemd-networkd-wait-online` นานมาก
   → **แก้โดยตั้ง IP คงที่** ผ่าน `network-config` ของ cloud-init (192.168.64.50/24 gw 192.168.64.1)

3. **ดิสก์เต็ม (เหลือ 119MB)** — cloud image มี root partition แค่ ~2.4GB และ apt cache กินไป ~350MB
   → `sudo apt-get clean && sudo rm -rf /var/lib/apt/lists/*` คืนพื้นที่ได้ ~350MB

4. **`qemu-img` ที่มากับ UTM รันตรงไม่ได้** (เป็น dylib ไม่ใช่ executable) จึงขยายดิสก์ไม่ได้
   ถ้าต้องการดิสก์ใหญ่กว่านี้ ให้ขยายผ่านหน้าต่าง UTM → Edit → ดิสก์ → Resize
