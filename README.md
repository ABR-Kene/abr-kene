# ABR.Kene — Hotel HR & Operations System

ระบบบริหารงานบุคคลและปฏิบัติการหลังบ้าน (Back of House) ของโรงแรม **Away Bangkok Riverside Kene**
เป็น Single Page Application ภาษาไทย รองรับมือถือเป็นหลัก (Mobile-First) ใช้ Supabase เป็นฐานข้อมูลและระบบยืนยันตัวตน

> สถานะ: **เวอร์ชันพัฒนา** — ฐานข้อมูลยังใช้นโยบายเปิดชั่วคราว (`dev_open_access`) การจำกัดสิทธิ์ทำที่หน้าจอเท่านั้น
> ต้องเพิ่ม Row Level Security (RLS) ตามบทบาท/แผนกก่อนใช้ข้อมูลจริง ดูหัวข้อ [ข้อควรระวังด้านความปลอดภัย](#ข้อควรระวังด้านความปลอดภัย)

## ภาพรวมโมดูล

| กลุ่ม | โมดูล | รายละเอียด |
|---|---|---|
| HR | แดชบอร์ดพนักงาน / โปรไฟล์ | วันลาคงเหลือ, ชื่อ-นามสกุล ไทย/อังกฤษ, รูปโปรไฟล์, ตำแหน่ง, รหัสพนักงาน Time Attendance |
| HR | การลางาน | ยื่นใบลา, ลาป่วยเกิน 3 วันต้องแนบใบรับรองแพทย์, ลาพักร้อนคิดตามอายุงาน (สะสมรายเดือน/รายวัน เลือกได้โดย Admin) |
| HR | ลงเวลา & กะงาน | ลงเวลาเข้า-ออก, สาย/อนุโลม 30 นาทีต่อรอบเงินเดือน (21 → 20), ตารางกะ, คำขอเปลี่ยนกะ |
| Departments | แจ้งซ่อม (Work Order) | แจ้งซ่อมพร้อมสถานที่และรูปภาพ, ติดตามสถานะ, จำลอง LINE Flex Message (n8n) |
| Departments | Housekeeping | สถานะห้อง 169 ห้อง + Public Area 11 จุด (Clean/Dirty/Inspect/Out of Order) อัปเดต Realtime |
| Departments | Digital Logbook | บันทึกส่งมอบกะ Front Office, Guest Request, ควบคุมการมองเห็นตามแผนก/ความลับ |
| Departments | Internal Transfer & Spoil | ใบโอนสินค้า/ของเสีย อนุมัติ 4 ขั้น, ลงต้นทุนโดยบัญชี, พิมพ์ PDF A4/A5 |
| Departments | BEO (Sales & Marketing) | Banquet Event Order 5 แท็บ, คัดลอกเป็นวันถัดไป, PDF 2 หน้า A4, ลิงก์แชร์แบบอ่านอย่างเดียว |
| Departments | เบิกวัตถุดิบ (F&B) | *ยังเป็นหน้าว่าง (Placeholder)* |
| Communication | E-Notice Board | ประกาศข่าวสาร พร้อมตัวอย่างแจ้งเตือน LINE |
| Communication | Document Center | ศูนย์เอกสาร และกำหนดสิทธิ์ผู้ออกใบกำกับภาษีเต็มรูป |
| System | ตั้งค่าระบบ | (Admin) วิธีคำนวณลาพักร้อน, LINE Group ID, สิทธิ์ผู้ใช้ |

### บทบาท (Roles) และแผนก

- **Roles:** 1 Admin/Dev · 2 Owner/Executive · 3 Manager · 4 Assistant/Supervisor · 5 Operation
- **แผนก:** Executive, Accounting, IT (ภายใต้ Accounting), Sales & Marketing, Front Office, Housekeeping, Engineer, Kitchen, Food & Beverage, Security, Human Resource

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, React Router 7 (`HashRouter`)
- **UI:** Tailwind CSS v4, คอมโพเนนต์สไตล์ shadcn/ui (Radix UI), Lucide React, Sonner (toast)
- **Backend (BaaS):** Supabase — PostgreSQL, Auth (อีเมล/รหัสผ่าน), Storage (bucket `images`, `files`), Realtime
- **อื่น ๆ:** ExcelJS (นำเข้า/ส่งออกตารางกะ), Oxlint
- **ฟอนต์:** Prompt (หัวข้อ/เมนู) + Sarabun (เนื้อหา) · **สีหลัก:** Navy `#253668`, Soft Blue `#95b8d8`, Gold `#cea449`

## สิ่งที่ต้องมี (Prerequisites)

- **Node.js 22 LTS** (อย่างน้อย 20.19 ตามข้อกำหนดของ Vite 8) และ npm 10+
- โปรเจกต์ **Supabase** (ตารางและ bucket ถูกสร้างไว้แล้ว — ดูหมายเหตุด้านล่าง)
- Git

> โครงสร้างฐานข้อมูลปัจจุบันถูกสร้างผ่าน Supabase โดยตรง ยังไม่มีไฟล์ migration ใน repo
> ถ้าต้องสร้างฐานข้อมูลใหม่ ให้ส่งออก schema เป็น `supabase/migrations` ก่อน (อยู่ในรายการงานค้าง)

## Quick Start

```bash
# 1) Clone
git clone https://github.com/jadeaha/abr-kene.git
cd abr-kene

# 2) ติดตั้ง dependencies
npm install

# 3) ตั้งค่า environment
cp .env.example .env        # Windows: copy .env.example .env
# แล้วแก้ VITE_SUPABASE_URL และ VITE_SUPABASE_PUBLISHABLE_KEY ใน .env

# 4) รันโหมดพัฒนา  →  http://localhost:5173
npm run dev

# 5) Build สำหรับ production (ผลลัพธ์อยู่ที่ dist/)
npm run build
npm run preview             # ทดสอบไฟล์ที่ build แล้วในเครื่อง
```

คำสั่งอื่น: `npm run lint` (Oxlint)

### Environment Variables

| ตัวแปร | จำเป็น | คำอธิบาย |
|---|---|---|
| `VITE_SUPABASE_URL` | ✅ | Project URL ของ Supabase (ไม่มี path / ไม่มี `/` ท้าย) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | ✅ | Publishable (anon) key — ปลอดภัยที่จะอยู่ฝั่งเบราว์เซอร์ **ห้ามใช้ service_role/secret key** |

ตัวแปรถูกอ่านตอน **build** (Vite ฝังค่าลงไฟล์) ถ้าเปลี่ยนค่าต้อง build/deploy ใหม่

### เข้าสู่ระบบครั้งแรก

ระบบใช้อีเมล + รหัสผ่านผ่าน Supabase Auth และผูกบัญชีกับโปรไฟล์พนักงานด้วยอีเมล (`profiles.email`)

1. Supabase → **SQL Editor**: ผูกอีเมลกับโปรไฟล์ Admin
   ```sql
   update profiles set email = 'you@company.com' where employee_code = 'admin-001';
   ```
2. Supabase → **Authentication → Users → Add user** ใส่อีเมลเดียวกันและตั้งรหัสผ่าน (หรือ Invite user เมื่อตั้ง SMTP แล้ว)
3. Supabase → **Authentication → URL Configuration**: เพิ่ม Site URL และ Redirect URLs (`http://localhost:5173/` และโดเมนจริง) เพื่อให้ลิงก์รีเซ็ตรหัสผ่านทำงาน
4. ล็อกอินที่หน้าแรกด้วยอีเมล/รหัสผ่าน — พนักงานรีเซ็ตรหัสเองได้จาก "ลืมรหัสผ่าน?" หรือหน้าโปรไฟล์

## โครงสร้างโปรเจกต์

```
src/
├─ components/   คอมโพเนนต์ร่วม + ui/ (shadcn-style)
├─ context/      AuthContext (session จาก Supabase Auth)
├─ data/         ค่าคงที่/เมนู/กติกาธุรกิจ (hr, transfers, beo, menu)
├─ lib/          supabase client, access rules, คำนวณวันลา, format, images
├─ pages/        hr · engineering · housekeeping · frontoffice · transfers · beo · communication · admin
└─ types/        User/Role/Department และชนิดข้อมูลฐานข้อมูล
docs/            เอกสารเพิ่มเติม
```

## เอกสารเพิ่มเติม

- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — คู่มือ deploy ขึ้น production (Vercel / Nginx / Docker, HTTPS, Supabase Auth)

## ข้อควรระวังด้านความปลอดภัย

- ทุกตารางใช้นโยบาย `dev_open_access` (anon + authenticated อ่าน/เขียนได้ทั้งหมด) การซ่อนเมนู/ปุ่มตามบทบาทเป็นเพียงฝั่งหน้าจอ
  **ก่อนใช้ข้อมูลจริงต้อง** เขียน RLS ตามบทบาท/แผนก และตั้งสิทธิ์ Storage bucket ให้ตรงกัน
- ห้ามนำ `service_role` / `secret` key มาใส่ใน `.env` ของฝั่งเว็บ
- ลิงก์แชร์ BEO (`#/share/beo/<id>`) เปิดอ่านได้โดยไม่ต้องล็อกอิน ใครมีลิงก์ก็เปิดได้
- ข้อมูลตัวอย่าง (พนักงานทดลอง, Logbook, Transfer, BEO) ต้องล้างก่อนใช้งานจริง
#   a b r - k e n e  
 