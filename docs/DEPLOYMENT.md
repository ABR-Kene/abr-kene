# คู่มือ Deploy ขึ้น Production

ABR.Kene เป็น Static SPA (Vite) — หลัง `npm run build` ได้ไฟล์ในโฟลเดอร์ `dist/` นำไปวางบนเว็บเซิร์ฟเวอร์/CDN ใดก็ได้ ไม่ต้องมี Node.js ฝั่งเซิร์ฟเวอร์
ข้อมูลทั้งหมดอยู่ที่ Supabase

## 0. เช็คลิสต์ก่อน deploy

- [ ] `npm run build` ผ่านโดยไม่มี error
- [ ] เตรียมค่า `VITE_SUPABASE_URL` และ `VITE_SUPABASE_PUBLISHABLE_KEY` (ดู `.env.example`)
- [ ] **RLS ตามบทบาท/แผนกพร้อมแล้ว** และลบนโยบาย `dev_open_access` (ถ้ายังไม่ทำ ใช้เป็นเดโมเท่านั้น ห้ามใส่ข้อมูลจริง)
- [ ] ล้างข้อมูลตัวอย่าง
- [ ] ตั้ง Supabase Auth URLs และ SMTP (หัวข้อ 5)
- [ ] ใช้ Supabase โปรเจกต์แยกสำหรับ Test/Staging และ Production

## 1. Build

```bash
npm ci
npm run build        # tsc -b && vite build  → dist/
npm run preview      # ทดสอบ dist/ ในเครื่อง
```

> **สำคัญ:** ตัวแปร `VITE_*` ถูกฝังตอน build ถ้าเปลี่ยนค่าต้อง build ใหม่ (บน Vercel ต้องกด Redeploy)
> ใส่ URL เป็น origin เท่านั้น เช่น `https://xxxx.supabase.co` (ห้ามต่อท้าย `/rest/v1` หรือ `/`)

### ทางเลือก: ไฟล์ HTML เดียว

```bash
npx vite build --config vite.single.config.ts   # → dist-single/index.html (รวม JS/CSS ไว้ในไฟล์เดียว)
```

## 2. Routing / SPA fallback

แอปใช้ **`HashRouter`** (URL เป็นรูปแบบ `/#/beo`) เบราว์เซอร์จึงขอไฟล์ `index.html` ตัวเดียวเสมอ
**ปกติไม่ต้องตั้ง rewrite** แต่ควรใส่ fallback ไว้ เผื่อเปลี่ยนเป็น `BrowserRouter` ในอนาคต และเพื่อให้ 404 ของไฟล์ที่ไม่มีกลับไปที่แอป

### Vercel

เชื่อม GitHub repo แล้วตั้งค่า:

| รายการ | ค่า |
|---|---|
| Framework Preset | Vite |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Environment Variables | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (Production และ Preview) |

ไฟล์ `vercel.json` (ถ้าต้องการ SPA fallback):

```json
{
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

- ตั้ง Production Branch เป็น `main` และเปิด Branch protection ให้ merge ผ่าน Pull Request
- ทุก Pull Request จะได้ลิงก์ Preview ให้ทดสอบก่อน merge — ตั้ง Preview ให้ชี้ Supabase Test
- ถ้าพบปัญหาหลัง deploy ใช้ **Rollback** ที่หน้า Deployments

### Nginx

```nginx
server {
    listen 80;
    server_name abr.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name abr.example.com;

    ssl_certificate     /etc/letsencrypt/live/abr.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/abr.example.com/privkey.pem;

    root /var/www/abr-kene/dist;
    index index.html;

    # SPA fallback
    location / {
        try_files $uri $uri/ /index.html;
    }

    # ไฟล์ที่ Vite ใส่ hash ในชื่อ — cache ยาวได้
    location /assets/ {
        add_header Cache-Control "public, max-age=31536000, immutable";
        try_files $uri =404;
    }

    # index.html ห้าม cache เพื่อให้ได้เวอร์ชันใหม่ทันที
    location = /index.html {
        add_header Cache-Control "no-cache";
    }

    gzip on;
    gzip_types text/css application/javascript application/json image/svg+xml;
}
```

อัปเดตเวอร์ชัน: `npm ci && npm run build` แล้วคัดลอก `dist/` ไปทับ `/var/www/abr-kene/dist`

### Docker (Nginx)

`Dockerfile`:

```dockerfile
# ---- build ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# VITE_* ต้องส่งตอน build (ไม่ใช่ตอนรัน container)
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PUBLISHABLE_KEY
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL \
    VITE_SUPABASE_PUBLISHABLE_KEY=$VITE_SUPABASE_PUBLISHABLE_KEY
RUN npm run build

# ---- serve ----
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
```

`nginx.conf` (ใช้คู่กับ Dockerfile — TLS ให้ reverse proxy/Load balancer ด้านหน้าจัดการ):

```nginx
server {
    listen 80;
    root /usr/share/nginx/html;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }
    location /assets/ {
        add_header Cache-Control "public, max-age=31536000, immutable";
    }
    location = /index.html {
        add_header Cache-Control "no-cache";
    }
}
```

```bash
docker build \
  --build-arg VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co \
  --build-arg VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxx \
  -t abr-kene .
docker run -d -p 8080:80 --name abr-kene abr-kene
```

> อย่า commit ค่า key ลงใน Dockerfile — ส่งผ่าน `--build-arg` หรือ CI secrets

## 3. HTTPS (บังคับสำหรับ production)

ต้องเปิดเว็บผ่าน **HTTPS** เท่านั้น (Vercel ให้อัตโนมัติ / Nginx ใช้ Let's Encrypt `certbot --nginx -d abr.example.com`) เหตุผล:

- Supabase Auth ส่งรหัสผ่านและ session token — ต้องเข้ารหัสระหว่างทาง
- API ของเบราว์เซอร์หลายตัวทำงานเฉพาะ **Secure Context (HTTPS หรือ localhost)** เช่น ปุ่มคัดลอกลิงก์แชร์ (Clipboard API)
- **การใช้กล้องบนมือถือ:** `getUserMedia` (เช่นสแกน QR Code ในอนาคต) จะถูกบล็อกบน HTTP ที่ไม่ใช่ localhost
  ตอนนี้แอปอัปโหลดรูปผ่านช่องเลือกไฟล์/ถ่ายภาพของระบบ (รูปโปรไฟล์ แจ้งซ่อม Setup Photo) ซึ่งไม่ต้องใช้ `getUserMedia` แต่ถ้าเพิ่มสแกนเนอร์ในหน้าเว็บ ต้องมี HTTPS เสมอ
  และทดสอบบนมือถือจริงผ่านโดเมน HTTPS (หรือ tunnel) ไม่ใช่ `http://192.168.x.x`

## 4. การทดสอบหลัง deploy

1. เปิดโดเมน → ต้องเห็นหน้าเข้าสู่ระบบ (ถ้าจอขาว เปิด DevTools → Console: มักเป็นตัวแปร `VITE_*` หาย)
2. ล็อกอินด้วยบัญชี Admin → เมนูและแดชบอร์ดโหลดข้อมูล
3. Supabase → Logs → Auth: ต้องเห็นคำขอ `POST /auth/v1/token` สำเร็จ ถ้าเห็น `/rest/v1/auth/v1/...` แสดงว่า `VITE_SUPABASE_URL` มี path เกินมา
4. ทดสอบ "ลืมรหัสผ่าน?" ว่าอีเมลส่งถึงและลิงก์พากลับมาที่โดเมนจริง
5. ทดสอบอัปโหลดรูป (โปรไฟล์/แจ้งซ่อม) และเปิดลิงก์แชร์ BEO ในหน้าต่างไม่ระบุตัวตน

## 5. ตั้งค่า Supabase สำหรับ production

**Authentication → URL Configuration**

- Site URL: `https://abr.example.com`
- Redirect URLs: `https://abr.example.com/` (และ `http://localhost:5173/` สำหรับพัฒนา)

**Authentication → Emails → SMTP Settings** (Google Workspace ตัวอย่าง)

| ช่อง | ค่า |
|---|---|
| Host / Port | `smtp.gmail.com` / `465` (หรือ `587`) |
| Username / Sender email | อีเมลกลางขององค์กร |
| Password | Google **App Password** 16 ตัว (ต้องเปิด 2-Step Verification) — ใส่ในหน้า Dashboard เท่านั้น |
| Sender name | `ABR.Kene` |

อีเมลที่ Supabase ส่งให้ในค่าเริ่มต้นมีโควตาต่ำมาก ใช้ SMTP ของตัวเองเมื่อใช้งานจริง

**ความปลอดภัยและการสำรองข้อมูล**

- เขียน RLS ให้ครบทุกตาราง + นโยบายของ Storage (`images`, `files` เป็น private bucket) แล้วลบ `dev_open_access`
- เปิดการสำรองข้อมูล (Backups / PITR) และทดสอบกู้คืนเป็นระยะ
- เก็บ schema เป็นไฟล์ migration ใน `supabase/migrations` เพื่อสร้างฐานข้อมูลซ้ำได้
- จำกัดผู้ใช้บทบาท Admin (role 1) ให้น้อยที่สุด
- ปิดการสมัครสมาชิกเอง (Authentication → Providers → Email → Disable sign ups) ถ้าต้องการให้ Admin เป็นคนสร้างบัญชีเท่านั้น

## 6. แก้ปัญหาที่พบบ่อย

| อาการ | สาเหตุที่พบบ่อย | วิธีแก้ |
|---|---|---|
| หน้าจอขาว / `Missing VITE_SUPABASE_URL` | ไม่ได้ตั้ง env ตอน build | ใส่ตัวแปรแล้ว Redeploy |
| ล็อกอินได้ 404 ที่ `/rest/v1/auth/v1/token` | `VITE_SUPABASE_URL` มี `/rest/v1` ต่อท้าย | แก้เป็น origin ล้วน แล้ว Redeploy |
| "บัญชีนี้ยังไม่ได้ลงทะเบียนเป็นพนักงาน" | อีเมลใน Auth ไม่ตรงกับ `profiles.email` | กรอกอีเมลเดียวกันในโปรไฟล์ |
| ลิงก์รีเซ็ตรหัสผ่านไม่พากลับ/ขึ้นว่าหมดอายุ | Redirect URLs ไม่ถูกต้อง หรือลิงก์ถูกใช้แล้ว | ตั้ง URL ให้ตรงโดเมน แล้วขอลิงก์ใหม่ |
| เปิด URL ลึก (เช่น `/beo`) แล้ว 404 | ไม่ได้ตั้ง SPA fallback (กรณีเปลี่ยนไปใช้ BrowserRouter) | ใส่ rewrite/`try_files` ตามหัวข้อ 2 |
