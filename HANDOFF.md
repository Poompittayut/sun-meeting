# HANDOFF — Sun Meeting (ระบบจองห้องประชุม)

เอกสารส่งต่องานเพื่อไปพัฒนาต่อใน Claude Code ฉบับนี้สรุปทุกอย่างที่จำเป็น: บริบท สถาปัตยกรรม โครงสร้างไฟล์ ลอจิกสำคัญ บั๊กที่แก้ไปแล้ว ข้อควรระวัง และสิ่งที่ทำต่อได้

---

## 1. ภาพรวมโปรเจกต์
ระบบจองห้องประชุมภายในทีม ชื่อ **Sun Meeting** ใช้งานผ่านหน้าเว็บไฟล์เดียว (HTML) โดยใช้ **Google Sheet เป็นฐานข้อมูลกลาง** ผ่าน Google Apps Script (Web App) ทุกคนในทีมเปิดไฟล์เดียวกันแล้วเห็นรายการจองรวมกัน และระบบกันการจองเวลาซ้ำข้ามเครื่องได้จริง

ที่มา: เดิมเป็น artifact ไฟล์ `booking.html` (เก็บข้อมูลใน localStorage ของแต่ละเครื่อง จึงไม่เห็นรายการของกันและกัน) → สร้างใหม่ให้มีฐานข้อมูลกลาง + หน้ารายการรวม + กันเวลาซ้ำ
artifact เดิม (อ้างอิงดีไซน์): https://claude.ai/public/artifacts/eb68f462-7fad-47d2-8b6c-bf854fbcb3a2
หมายเหตุ: ดึงซอร์สโค้ดของ artifact เดิมตรงๆ ไม่ได้ (รันใน sandbox ข้ามโดเมน) เวอร์ชันปัจจุบันจึง **สร้างใหม่ทั้งหมด** โดยอิงดีไซน์ที่เห็นบนหน้าจอ

---

## 2. สถาปัตยกรรม
```
[ ผู้ใช้หลายคน/หลายเครื่อง ]
        │  เปิดไฟล์เดียวกัน
        ▼
  Sun-Meeting-booking.html   ← Frontend (HTML + CSS + Vanilla JS, ไฟล์เดียว ไม่มี build)
        │  fetch (GET list / POST add|delete)
        ▼
  Google Apps Script Web App (/exec)   ← Backend (Code.gs)
        │  LockService + ตรวจเวลาซ้ำ (เทียบหน่วยนาที)
        ▼
  Google Sheet (ชีตชื่อ "Bookings")    ← ฐานข้อมูล
```
- ไม่มี framework / ไม่มี build step / ไม่มี dependency ภายนอก (ฟอนต์ Google Prompt โหลดผ่าน CDN)
- มี **fallback localStorage**: ถ้าไม่ได้ตั้งค่า URL จะทำงานโหมดทดสอบเก็บข้อมูลในเครื่อง

---

## 3. โครงสร้างไฟล์
| ไฟล์ | หน้าที่ |
|---|---|
| `Sun-Meeting-booking.html` | หน้าเว็บที่ทุกคนใช้ (ฝัง URL ฐานข้อมูลไว้แล้ว) — แก้ UI/ลอจิกฝั่ง client ที่นี่ |
| `GoogleAppsScript-Code.gs` | โค้ดฝั่งเซิร์ฟเวอร์ — ต้องวางใน Apps Script แล้ว Deploy เอง |
| `วิธีติดตั้ง-Sun-Meeting.md` | คู่มือสร้าง Sheet + Deploy ทีละขั้น (ภาษาไทย) |
| `HANDOFF.md` | เอกสารนี้ |

---

## 4. การเชื่อมต่อ (สถานะปัจจุบัน)
- **Deploy แล้ว และใช้งานได้จริง** (ทดสอบ add/overlap/delete ผ่าน endpoint จริงแล้ว)
- Web App URL ที่ใช้อยู่ (ฝังในบรรทัด `const SCRIPT_URL` ของ HTML แล้ว):
  ```
  https://script.google.com/macros/s/AKfycbzMKRcgRYRh3HwzwkEmqrSVS7E1JB_RFGW3FDdtsF5SIWZv1Vo2CP5QHbNd-9T_wBBv/exec
  ```
- การตั้งค่า Deploy: **Execute as = Me**, **Who has access = Anyone**
- ในชีตปัจจุบันมีข้อมูลจริง 1 รายการ (ผู้จอง "พิทยุตม์" / ห้อง Sun / 2026-06-25 / 13:00–13:30 / ประชุม) — รายการทดสอบทั้งหมดถูกลบออกแล้ว

> เปลี่ยนแปลงโค้ดใน `Code.gs` เมื่อไหร่ ต้อง **Deploy เวอร์ชันใหม่** (Deploy → Manage deployments → ✏️ → Version: New version → Deploy) URL เดิมจะใช้ได้ต่อ

---

## 5. โครงสร้างข้อมูล (ชีต "Bookings")
คอลัมน์ตามลำดับ:
```
id | room | date | start | end | bookedBy | note | createdAt
```
- `id`: UUID (สร้างโดยเซิร์ฟเวอร์)
- `date`: ข้อความ `YYYY-MM-DD`
- `start` / `end`: ข้อความ `HH:mm` (24 ชม. มีศูนย์นำหน้าเสมอ)
- `createdAt`: ISO timestamp
- คอลัมน์ถูกบังคับ format เป็น text (`@`) และเซิร์ฟเวอร์ normalize วันที่/เวลาทุกครั้งที่อ่าน

---

## 6. API (Apps Script)
ทุก request ทำงานภายใต้ `LockService.getScriptLock()` กันการกดพร้อมกัน

| Action | Method | พารามิเตอร์ | คืนค่า |
|---|---|---|---|
| list | GET `?action=list` หรือ POST | — | `[{booking}, ...]` |
| add | POST | `{action:'add', room, date, start, end, bookedBy, note}` | `{ok:true, booking}` หรือ `{ok:false, error:'overlap', conflict}` |
| delete | POST | `{action:'delete', id}` | `{ok:true}` / `{ok:false, error:'not_found'}` |

**CORS:** เรียกแบบ "simple request" เพื่อเลี่ยง preflight — POST ส่ง body เป็น JSON string โดย **ไม่ตั้ง Content-Type** (ค่าเริ่มต้นเป็น text/plain) ฝั่งเซิร์ฟเวอร์อ่านจาก `e.postData.contents` แล้ว `JSON.parse` **ห้ามตั้ง header `Content-Type: application/json`** เพราะจะทำให้เกิด preflight แล้ว Apps Script ตอบ CORS ไม่ได้

---

## 7. ลอจิกสำคัญ
- **เช็กเวลาซ้ำ (overlap):** แปลงเวลาเป็น "นาทีตั้งแต่เที่ยงคืน" แล้วเทียบ `startA < endB && startB < endA` ทำทั้งฝั่งเซิร์ฟเวอร์ (ด่านหลัก) และฝั่ง client
  - ต่อหัวต่อท้าย (เช่น 10:30–11:30 ต่อจาก 09:00–10:30) **ถือว่าไม่ชน** อนุญาตได้
- **หน้าจอง ปิดเวลาที่ถูกจอง:** เมื่อเลือกห้อง+วัน dropdown เวลาเริ่มจะ disable ช่วงที่ถูกจอง/เป็นอดีต และเวลาสิ้นสุดจะเลือกได้ไม่เกินคิวจองถัดไป (ดู `refreshTimeOptions()` / `refreshEndOptions()` ใน HTML)
- **เวลาทำการ/ห้อง:** กำหนดในค่าคงที่บนสุดของ `<script>` ใน HTML
  - `ROOMS` = รายการห้อง+ความจุ+ไอคอน (Sun14, Sunrise22, Sunshine10, Sunny8, Summer16, Solar60)
  - `OPEN_H=8, CLOSE_H=20, STEP=30` (08:00–20:00 ช่วงละ 30 นาที)

---

## 8. ฟีเจอร์ที่มีแล้ว
- ฟอร์มจอง: ห้อง / วันที่ / เวลาเริ่ม-สิ้นสุด (dropdown 30 นาที) / ชื่อผู้จอง / หมายเหตุ
- หน้า "รายการจองทั้งหมด": เห็นของทุกคน + ชื่อผู้จอง, กรองตามห้อง/วันที่/ชื่อ, เรียงคอลัมน์, สถิติ (ทั้งหมด/วันนี้/กำลังจะถึง), ป้าย "ผ่านแล้ว/วันนี้", ปุ่มยกเลิก
- แผงสถานะห้องรายวัน (เลือกวัน → เห็นว่าห้องไหนว่าง/ใครจองช่วงไหน)
- ตรวจความถูกต้อง: กันจองย้อนหลัง, เวลาสิ้นสุด > เริ่ม, กันเวลาซ้ำข้ามเครื่อง
- สถานะการเชื่อมต่อ + หน้าตั้งค่า ⚙️ (วาง URL เก็บใน localStorage)
- Toast แจ้งสำเร็จ/ผิดพลาด

---

## 9. บั๊กที่เจอและแก้ไปแล้ว (อย่าทำพลาดซ้ำ)
1. **เวลาถูกเก็บไม่มีศูนย์นำหน้า** (`9:30` แทน `09:30`) ทำให้เทียบเวลาแบบ string ผิด → overlap ไม่ทำงาน
   - แก้: เซิร์ฟเวอร์ normalize เป็น `HH:mm` + เทียบแบบ "นาที" (`toMin`) + ใส่ `'` นำหน้าตอน appendRow เพื่อบังคับเก็บเป็นข้อความ
2. **อ่านซอร์ส artifact ข้ามโดเมนไม่ได้** — เป็นข้อจำกัดของ sandbox ไม่ใช่บั๊ก

---

## 10. วิธีรัน/ทดสอบในเครื่อง (Claude Code)
- เปิด `Sun-Meeting-booking.html` ด้วยเบราว์เซอร์ได้ตรงๆ (ไม่ต้องมีเซิร์ฟเวอร์)
- ทดสอบ endpoint แบบไม่แตะ UI:
  ```bash
  curl -L "https://script.google.com/macros/s/AKfycb..../exec?action=list"
  ```
- ทดสอบลอจิก overlap แบบ unit: แยกฟังก์ชัน `toMin` + เงื่อนไข overlap ไปรันด้วย Node ได้ (เคยทดสอบผ่านแล้วทุกเคส: ทับ/ต่อหัวท้าย/คนละห้อง/คนละวัน/เวลาผิด)

---

## 11. Backlog / ไอเดียพัฒนาต่อ
- ซ่อนห้องทั้งใบถ้าจองเต็มทั้งวัน หรือทำมุมมอง timeline ต่อห้อง
- จองประจำ (ซ้ำทุกสัปดาห์), แก้ไขการจอง (ตอนนี้มีแค่สร้าง/ลบ)
- สิทธิ์/ยืนยันตัวตนก่อนยกเลิก (ปัจจุบันใครก็กดยกเลิกได้)
- แจ้งเตือนทางอีเมล/ปฏิทิน (Apps Script ส่ง Calendar invite ได้)
- Export รายงาน (CSV/PDF), ตัวกรองช่วงวันที่
- ย้าย backend ไป Supabase/Firebase ถ้าต้องการ real-time + สเกลใหญ่ขึ้น
- เพิ่ม unit test จริง + แยกไฟล์ JS/CSS ถ้าจะขยายเป็นโปรเจกต์ใหญ่

---

## 12. ข้อควรระวังตอนแก้ต่อ
- แก้ `Code.gs` ต้อง **Deploy เวอร์ชันใหม่** เสมอ ไม่งั้นของจริงไม่อัปเดต
- อย่าตั้ง `Content-Type: application/json` ในฝั่ง client (จะ CORS error)
- เวลา/วันที่ให้คงรูปแบบ `HH:mm` / `YYYY-MM-DD` และเทียบแบบนาทีเสมอ
- `Who has access` ต้องเป็น **Anyone** ไม่งั้นเรียกจากเบราว์เซอร์ไม่ได้
- URL ต้องลงท้าย `/exec` (ไม่ใช่ `/dev`)
