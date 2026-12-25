# DuoFeed — เว็บแอปอ่านข่าว RSS สไตล์ Feedly รองรับ iPhone Duo

DuoFeed คือเว็บแอปและ PWA สำหรับอ่านข่าว RSS/Atom ที่ออกแบบมาให้อ่านข่าวไทยและข่าวเทคโนโลยีได้สบายตา ปรับเลย์เอาต์อัตโนมัติสำหรับ **iPhone Duo**, รันฟรีบน **Cloudflare Workers (Free Tier)** ได้ทันที และแยกโค้ดแกนหลัก (`src/core/`) ออกจาก UI เพื่อแปลงเป็นแอป Native iOS ด้วย **Capacitor** ได้ง่ายในอนาคต

## ฟีเจอร์หลัก

- **รองรับ RSS / Atom ทั่วไป + Auto-Discovery**: วางลิงก์หน้าเว็บไซต์ได้เลย ระบบจะค้นหาลิงก์ RSS/Atom ให้อัตโนมัติ พร้อมฟีดข่าวไทยและเทคโนโลยีตั้งต้น (`Blognone`, `Brand Inside`, `BBC News ไทย`, `MacRumors`, `The Verge`, `WebKit Blog`)
- **นำเข้า / ส่งออก OPML 2.0 (รองรับ Feedly)**: นำเข้าไฟล์ `.opml` จาก Feedly โดยแยกโฟลเดอร์ให้ครบ และส่งออกกลับเป็น `.opml` ได้ตลอดเวลา
- **ปรับเลย์เอาต์อัตโนมัติสำหรับ iPhone Duo**:
  - **จอนอก 5.4" (382px) / iOS Split View (385px)**: แสดงแบบคอลัมน์เดียว (รายการข่าว → หน้าอ่านข่าว) พร้อมเมนูลิ้นชักด้านข้าง
  - **กางจอใน 7.6" (669px–951px)**: ขยายเป็น **Dual-Pane Split View** (รายการข่าวฝั่งซ้าย | ช่องเว้นรอยพับกลาง | หน้าอ่านข่าวฝั่งขวา)
  - **รองรับ Foldable Web APIs ของ Safari 27.1+**: ใช้ `@media (horizontal-viewport-segments: 2)`, `env(viewport-segment-*)`, และ `navigator.devicePosture` เพื่อหลบแนวรอยพับ (Hinge) รวมถึงเลื่อน Modal Dialog ไม่ให้ทับรอยพับกลางจอ
  - **แถบพรีวิว iPhone Duo ในตัว**: กดปุ่มไอคอน 2 คอลัมน์มุมขวาบนเพื่อจำลองขนาดหน้าจอ iPhone Duo ทั้ง 4 ท่าได้ทันทีบนคอมพิวเตอร์
- **อ่านสบายตา & ปลอดภัย**: ปรับขนาดฟอนต์, สลับฟอนต์ Sans (`IBM Plex Sans Thai`) / Serif (`Noto Serif Thai`), โหมดกระดาษซีเปีย, ธีมตามระบบ/สว่าง/มืด, ปุ่มลัดคีย์บอร์ด (`J`/`K` เลื่อนข่าว, `S` บันทึก, `V` เปิดต้นฉบับ, `R` รีเฟรช), และทำความสะอาด HTML บทความด้วย Native Sanitizer API พร้อม DOMPurify Fallback

## ดีพลอยขึ้น Cloudflare Workers ฟรี (แนะนำ)

โปรเจกต์นี้ตั้งค่า [wrangler.jsonc](./wrangler.jsonc) และ [worker/index.ts](./worker/index.ts) ให้เหมาะกับ **Cloudflare Workers Free Tier (100,000 requests/วัน ฟรี)**:
- หน้าเว็บและไฟล์ Static (`dist/`) เสิร์ฟผ่าน Cloudflare Edge ฟรีโดยไม่กินโควต้า Worker
- เฉพาะ `/api/*` เท่านั้นที่เรียก Worker (`run_worker_first: ["/api/*"]`)
- ดึงข่าวแยกทีละฟีดพร้อม Edge Cache 5 นาที (`caches.default`) เพื่อให้อยู่ต่ำกว่าลิมิต 10ms CPU ของ Free Tier เสมอ

### วิธีที่ 1: กด Deploy ผ่าน Cloudflare Dashboard (เชื่อม GitHub — อัตโนมัติทุกครั้งที่ push)
1. เข้า [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Import a repository**
2. เลือก Repository `duofeed` จาก GitHub
3. ตั้งค่า Build:
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy`
4. กด **Save and Deploy** — จะได้ลิงก์ `https://duofeed.<subdomain>.workers.dev` พร้อมเปิดและกด *Add to Home Screen* บน iPhone Duo ได้ทันที!

### วิธีที่ 2: Deploy จากคอมพิวเตอร์ด้วย Wrangler CLI
```bash
npm install
npx wrangler login
npm run deploy:cf
```

## การรันพัฒนาในเครื่อง

```bash
npm install
npm run dev       # รัน Vite + Express RSS Proxy (http://localhost:5173)
# หรือทดสอบโหมด Cloudflare Worker ในเครื่อง:
npm run dev:cf
```

## โครงสร้างโค้ดที่พร้อมแปลงเป็นแอป Native iOS

```text
duofeed/
├── wrangler.jsonc          # ค่าตั้งต้น Cloudflare Workers + Static Assets (SPA + /api/*)
├── worker/index.ts         # Cloudflare Worker RSS/Atom Proxy + Edge Cache + SSRF Guard
├── server/index.mjs        # Express RSS/Atom Proxy สำหรับรันพัฒนาในเครื่อง
├── capacitor.config.ts     # ค่าตั้งต้นพร้อมแปลงเป็นแอป iOS ด้วย Capacitor
├── public/                 # PWA manifest, service worker, ไอคอนแอป
└── src/
    ├── core/               # Domain logic ล้วน (ไม่ผูกกับ DOM — แชร์ไป Native ได้)
    │   ├── types.ts
    │   ├── defaultFeeds.ts
    │   ├── opml.ts         # ตัวอ่าน/ส่งออก OPML 2.0
    │   ├── storage.ts      # StorageAdapter (เปลี่ยนเป็น Capacitor Preferences/SQLite ได้)
    │   └── feedClient.ts   # Client ดึงฟีดแบบแยกฟีดพร้อม concurrency limit สำหรับ CF Free Tier
    ├── hooks/
    │   ├── useDuoPosture.ts # ตรวจจับ Device Posture + Viewport Segments ของ iPhone Duo
    │   └── useTheme.ts      # ซิงก์ color-scheme meta & localStorage
    └── components/         # UI Components ที่ใช้ Container Queries และ Native <dialog>
```

### ขั้นตอนแปลงเป็นแอป Native iOS บน Mac (Xcode 27.1 + iOS 27.1 SDK)

```bash
npm install @capacitor/core @capacitor/cli @capacitor/ios
npm run build
npx cap add ios
npx cap sync ios
npx cap open ios
```

*(ตั้งค่า `VITE_API_BASE_URL=https://duofeed.<subdomain>.workers.dev` ก่อน build หรือใช้ `CapacitorHttp` เพื่อให้แอป iOS ดึงข่าว RSS ได้ทันที)*
