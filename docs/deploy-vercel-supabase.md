# Deployment online: GitHub + Vercel + Supabase

Panduan ini memasang **web admin, halaman live, dan API** di Vercel, dengan **PostgreSQL + Realtime**
di Supabase. Aplikasi desktop operator tetap dapat digunakan dan diarahkan ke alamat Vercel.

> Tetap didukung: VPS + Docker Compose + Socket.IO seperti pada README. Panduan ini hanya untuk
> deployment cloud tanpa server sendiri.

## 1. Siapkan Supabase

1. Buat project di <https://supabase.com> (region **Southeast Asia (Singapore)** disarankan).
2. Buka **Project Settings -> Database** dan salin connection string.
   - Untuk aplikasi di Vercel gunakan **Transaction pooler** port `6543`.
   - Untuk perintah `db:setup` (membuat tabel) gunakan **Session pooler** port `5432` atau
     **Direct connection** bila tersedia.
   - Ganti `<password>` dengan password database project.
3. Siapkan nilai berikut untuk nanti:

   | Variabel | Nilai |
   | --- | --- |
   | `DATABASE_URL` | connection string pooler port `6543`, contoh `postgresql://postgres.<ref>:<password>@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres` |
   | `DATABASE_SSL` | `true` |
   | `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` |
   | `VITE_SUPABASE_ANON_KEY` | **Project Settings -> API -> anon public** |

   Bila password database mengandung karakter khusus (`@`, `:`, `/`, `#`, `?`), tulis dalam
   bentuk URL-encoded, misalnya `@` menjadi `%40`.

## 2. Buat skema dan akun admin

Jalankan sekali dari komputer yang memiliki Node.js 22. Gunakan connection string **port 5432**
untuk langkah ini.

PowerShell:

```powershell
$env:DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres"
$env:DATABASE_SSL="true"
$env:SEED_DEMO="false"
$env:ADMIN_EMAIL="admin@turnamen.id"
$env:ADMIN_PASSWORD="kata-sandi-yang-kuat"
npm run db:setup
```

Bash/macOS/Linux:

```bash
DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres" \
DATABASE_SSL=true \
SEED_DEMO=false \
ADMIN_EMAIL="admin@turnamen.id" \
ADMIN_PASSWORD="kata-sandi-yang-kuat" \
npm run db:setup
```

Perintah ini membuat tabel, akun admin, dan (bila `SEED_DEMO=true`) data contoh. Untuk turnamen
nyata biarkan `SEED_DEMO=false`.

> Database Supabase baru mulai kosong. Data turnamen yang sudah tersimpan di PGlite lokal
> **tidak** ikut terunggah; impor ulang peserta dengan template, atau selesaikan turnamen lokal
> sebelum berpindah. Skrip migrasi data lama dapat ditambahkan terpisah bila diperlukan.

## 3. Aktifkan Realtime dan akses baca

1. Buka **SQL Editor** di Supabase.
2. Salin dan jalankan isi `supabase/realtime.sql`.
3. Skrip itu menambahkan tabel `matches`, `results`, `draws`, dan `events` ke publication
   `supabase_realtime`, lalu memberi policy **SELECT** untuk role `anon`/`authenticated`.
4. API tetap memakai role `postgres`, jadi operasi tulis admin tidak terpengaruh RLS.

Tanpa langkah ini halaman web tetap berjalan, tetapi memakai polling setiap 20 detik, bukan
pembaruan realtime.

## 4. Hubungkan GitHub dan Vercel

1. Buat repository GitHub, lalu push project ini:
   ```bash
   git init
   git add .
   git commit -m "Tatami Arena siap deploy"
   git branch -M main
   git remote add origin https://github.com/<akun>/<repo>.git
   git push -u origin main
   ```
2. Di <https://vercel.com/new>, impor repository tersebut.
3. Gunakan pengaturan:
   - **Framework Preset**: Vite
   - **Root Directory**: repository root
   - **Install Command**: `npm install`
   - **Build Command**: `npm run build`
   - **Output Directory**: `apps/web/dist`
   - **Node.js Version**: 22.x
4. Tambahkan environment variables berikut (Production dan Preview):

   ```dotenv
   DATABASE_URL=postgresql://postgres.<ref>:<password>@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres
   DATABASE_SSL=true
   DATABASE_POOL_MAX=3

   JWT_SECRET=<acak-panjang>
   ADMIN_EMAIL=admin@turnamen.id
   ADMIN_PASSWORD=<sama-dengan-langkah-2>
   ADMIN_NAME=Administrator
   SEED_DEMO=false

   PUBLIC_URL=https://<project>.vercel.app
   WEB_ORIGIN=https://<project>.vercel.app
   ENABLE_SOCKET_IO=false
   AUTO_MIGRATE=false
   AUTO_SEED=false

   VITE_SUPABASE_URL=https://<ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<anon-key>
   ```

   Catatan:
   - `DATABASE_POOL_MAX=3` menjaga jumlah koneksi serverless ke pooler.
   - `AUTO_MIGRATE`/`AUTO_SEED` dimatikan karena fungsi serverless dapat start bersamaan.
   - `VITE_*` dibaca saat **build**. Setelah mengubahnya, redeploy.
   - `PUBLIC_URL` dan `WEB_ORIGIN` harus alamat final (domain Vercel atau domain kustom).

5. Klik **Deploy**. Setelah selesai, buka:
   - `https://<project>.vercel.app/api/health` harus mengembalikan `{ "ok": true }`.
   - `https://<project>.vercel.app` untuk login admin.

## 5. Domain kustom (opsional)

Di Vercel: **Settings -> Domains -> Add**, lalu arahkan DNS. Setelah domain aktif, ubah
`PUBLIC_URL` dan `WEB_ORIGIN` ke domain tersebut dan redeploy. Link publik dan CORS memakai nilai
ini.

## 6. Aplikasi desktop operator

1. Build/pasang aplikasi desktop seperti biasa.
2. Di layar pairing, isi alamat server dengan URL Vercel, misalnya
   `https://arena.domain.id` (bukan `/api`).
3. Masukkan kode pairing dari halaman **Perangkat**.

Di Vercel, Socket.IO dimatikan. Aplikasi desktop otomatis memakai polling 20 detik untuk
menyegarkan jadwal dari server; penilaian dan simpan hasil tetap berjalan normal. Untuk pembaruan
sub-detik di venue, gunakan deployment VPS + Socket.IO.

## 7. Alur data dan realtime

- Semua data admin, peserta, bagan, jadwal, dan hasil disimpan di Supabase PostgreSQL.
- Vercel hanya menjalankan API; tidak menyimpan state di filesystem.
- Browser berlangganan perubahan `matches`, `results`, `draws`, dan `events` melalui Supabase
  Realtime.
- Bila Realtime belum aktif atau koneksi terputus, web menyegarkan data setiap 20 detik.
- Tatami dan urutan pertandingan tetap divalidasi di server, termasuk larangan memulai pertandingan
  sebelum giliran sebelumnya selesai.

## 8. Batasan yang perlu diketahui

- **Ukuran unggahan Vercel** sekitar 4,5 MB. Aplikasi membatasi file XLSX/CSV menjadi 4 MB.
  Gunakan tautan Google Sheets untuk file besar.
- **Socket.IO** tidak tersedia di Vercel. Jangan set `ENABLE_SOCKET_IO=true` di sana.
- **Migrasi otomatis** tidak dijalankan di Vercel. Setiap perubahan skema harus dijalankan dengan
  `npm run db:setup` (idempotent) dari komputer pengembang.
- **Password admin** hanya dibuat saat seed pertama. Mengubah `ADMIN_PASSWORD` setelah akun ada
  tidak otomatis mengganti password. Setelah login, gunakan menu **Akun & Password** di dashboard
  untuk menggantinya. Jika password benar-benar lupa, buat akun baru lewat seed dengan email berbeda
  atau reset password langsung di database.
- **Backup** dapat dilakukan dari dashboard Supabase atau `pg_dump` menggunakan connection string
  port `5432`.

## 9. Troubleshooting

| Gejala | Periksa |
| --- | --- |
| `/api/health` 500 | `DATABASE_URL`, password, `DATABASE_SSL=true`, dan apakah `db:setup` sudah dijalankan |
| Realtime tidak memperbarui | `supabase/realtime.sql` sudah dijalankan? Cek publication dan policy SELECT |
| Halaman live hanya update tiap 20 detik | Itu polling fallback; pastikan `VITE_SUPABASE_*` terisi saat build dan redeploy |
| Upload gagal 413 | File > 4 MB; gunakan Google Sheets atau pecah file |
| Login gagal setelah ganti env | Password lama tetap berlaku; lihat catatan pada bagian 8 |
| API function gagal deploy | Pastikan `npm run build` menghasilkan `apps/api/dist/vercel.js` dan `vercel.json` ikut ter-commit |
