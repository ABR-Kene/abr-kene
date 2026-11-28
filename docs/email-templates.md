# อีเมลของระบบ ABR.Kene

## ที่ส่งผ่านระบบเราเอง (SMTP ของโรงแรม)
อีเมล **เชิญเปิดบัญชี** และ **ตั้งรหัสผ่านใหม่** ที่กดจากหน้า จัดการผู้ใช้ ส่งผ่าน Edge Function `admin-users`
ใช้ SMTP ที่ตั้งในแท็บ "ตั้งค่าอีเมล" (Admin เท่านั้น) — ค่าเริ่มต้น smtp.gmail.com : 465 SSL, it.abr@awayresorts.com
รหัสผ่าน (App Password ของ Google Workspace) กรอกเองในหน้าเว็บ เก็บฝั่งเซิร์ฟเวอร์ ไม่ส่งกลับมาแสดง
Template อยู่ใน `supabase/functions/admin-users/index.ts` (ฟังก์ชัน `layout`)

## หมายเหตุ
ระบบไม่เรียกตัวส่งเมลของ Supabase อีกแล้ว (ลืมรหัสผ่านจากหน้า Login ก็ส่งผ่าน `auth-mail`) ถ้า SMTP ยังไม่ตั้งค่า หน้า Login จะแจ้งให้ติดต่อ IT/HR
ข้อมูลสำรองก่อนล้างผู้ใช้เก่าอยู่ใน schema `backup_20261128` ในฐานข้อมูล (เข้าถึงได้เฉพาะ service role)

## อีเมลที่ Supabase ส่งเอง (เฉพาะถ้าไปเปิดใช้ใน Dashboard เอง) (เช่น "ลืมรหัสผ่าน" จากหน้า Login)
ตั้งที่ Supabase Dashboard → Authentication → SMTP Settings (ใส่ SMTP เดียวกัน) และ Email Templates
ตัวอย่างข้อความ Reset password (Subject: `ตั้งรหัสผ่านใหม่ — ABR.Kene`):

    เรียนผู้ใช้งาน ABR.Kene
    เราได้รับคำขอตั้งรหัสผ่านใหม่สำหรับบัญชีของคุณ กรุณากดลิงก์ด้านล่างเพื่อกำหนดรหัสผ่านใหม่
    <a href="{{ .ConfirmationURL }}">ตั้งรหัสผ่านใหม่</a>
    ลิงก์มีอายุจำกัดและใช้ได้ครั้งเดียว หากไม่ได้ร้องขอ โปรดเพิกเฉยต่ออีเมลนี้
    ด้วยความเคารพ — Away Bangkok Riverside Kene
