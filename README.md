# Tatami Arena

Sistem pertandingan karate: **website admin + halaman live untuk penonton + aplikasi papan skor
desktop untuk operator tatami**. Dibangun untuk kebutuhan turnamen karate sekolah/madrasah dan
klub, dengan antarmuka Bahasa Indonesia dan alur kerja hari pertandingan.

- **Website** — kelola kompetisi, nomor pertandingan, peserta, impor dari Google Sheets/XLSX/CSV,
  undian bagan, jadwal tatami, hasil, ekspor bagan ke Google Sheets, dan halaman live publik.
- **Aplikasi desktop (Windows)** — operator menilai kumite/kata, mengatur waktu, dan mengendalikan
  papan skor layar kedua untuk penonton. Tetap berjalan saat internet putus; hasil dikirim otomatis
  ketika koneksi pulih.
- **Papan skor bersama** — tampilan kumite (AKA/AO, senshu, penalti, video review), kata (WKF 5
  juri atau mode bendera), hasil akhir, dan pertandingan berikutnya.

## Pratinjau

| Operator desktop | Papan skor tatami |
| --- | --- |
| ![Operator desktop](docs/screenshots/operator-live.png) | ![Papan skor tatami](docs/screenshots/display-kumite.png) |

| Bagan pertandingan | Halaman live publik |
| --- | --- |
| ![Bagan pertandingan](docs/screenshots/bagan.png) | ![Halaman live publik](docs/screenshots/live.png) |

## Tumpukan

| Bagian | Teknologi |
| --- | --- |
| Web | React 19, Vite, Tailwind CSS 4, TanStack Query, Supabase Realtime / Socket.IO |
| API | Fastify 5, Drizzle ORM, Socket.IO, ExcelJS, Zod |
| Basis data | PostgreSQL (produksi) / PGlite embedded (pengembangan) |
| Desktop | Electron + electron-vite + electron-builder, React 19 |
| Bersama | `@karate/core` (undian, bagan, penilaian, impor, format) dan `@karate/scoreboard` |

```
apps/
  web/        website admin + halaman live publik
  api/        REST API + realtime + ekspor bagan ke Google Sheets
  desktop/    aplikasi operator Windows + jendela papan skor
packages/
  core/       mesin undian/bagan/penilaian/impor (TypeScript murni)
  scoreboard/ komponen papan skor React bersama
deploy/       Dockerfile + Caddyfile produksi
```

## Menjalankan di komputer pengembang

Prasyarat: **Node.js 22+** dan npm.

```bash
npm install
npm run dev
```

- Web: <http://localhost:5173>
- API: <http://127.0.0.1:4000> (health check di `/api/health`)

> Gunakan `localhost` untuk web dan `127.0.0.1` untuk API. Di Windows, Node dapat mengikat
> `localhost` ke IPv6 sedangkan API berjalan di IPv4.

Login awal:

| Email | Password |
| --- | --- |
| `admin@tatami.local` | `admin123` |

Data contoh dimuat otomatis saat pertama kali API berjalan (dapat dimatikan dengan
`SEED_DEMO=false`). Data PGlite tersimpan di `apps/api/data/pglite`.

> Jalankan **satu proses API saja**. PGlite adalah database embedded yang hanya bisa dibuka oleh
> satu proses; bila API sudah berjalan, upaya menjalankan API kedua akan berhenti dengan pesan
> “Database PGlite sedang dipakai oleh proses API lain”. Hentikan API lama lebih dulu
> (`Ctrl+C`), lalu jalankan lagi. Jangan membuka folder data yang sama dari dua terminal.

Data demo berisi 4 nomor dan 35 atlet pada kompetisi
**Piala Kementerian Agama BKC Kab. Tangerang 2026**:

- Halaman publik: <http://localhost:5173/live/piala-kemenag-bkc-2026>.
- Kata putri dan kumite -30 kg putra sudah diundi; kumite memiliki satu pertandingan selesai
  dan satu pertandingan berjalan.
- **Tatami 1** sudah terpasang untuk pengembangan dengan token `dev_tatami_1` (hanya berlaku
  saat `SEED_DEMO=true`).
- **Tatami 2** belum terpasang; kode pairing-nya dicetak di log API saat seed dijalankan.

### Menjalankan aplikasi operator

Di terminal terpisah, setelah API dan web hidup:

```bash
npm run dev:desktop
```

1. Di web, buka **Kompetisi → Perangkat**, salin kode pairing tatami (buat kode baru bila perlu).
2. Di aplikasi desktop, tempel kode, lalu klik **Hubungkan perangkat**.
3. Pilih pertandingan di antrean tatami, nilai pertandingan, lalu **Simpan hasil**. Hasil tetap
   tampil sampai Anda menekan **Pertandingan berikutnya**.
4. Klik **Tampilan** untuk membuka papan skor. Bila ada monitor kedua, jendela otomatis tampil
   fullscreen di sana. `F11` mengatur fullscreen, `Esc` keluar dari fullscreen.

Alamat server default `http://127.0.0.1:4000` dapat diubah dari bagian **Pengaturan server** di
layar pairing. Pada hari pertandingan, isi dengan alamat server (VPS atau Vercel), misalnya
`https://arena.domain.id`.

## Alur kerja turnamen

1. **Buat kompetisi** — nama, tanggal, venue, kota, penyelenggara.
2. **Buat nomor pertandingan** — kata/kumite, putra/putri, kelompok usia, kelas berat, jumlah
   juri, durasi, mode kata (WKF/bendera), ukuran bagan, dan tatami. Tatami boleh dipilih langsung
   atau diatur menyusul dari tab Jadwal.
3. **Isi peserta** — manual, atau impor:
   - **Template XLSX siap pakai** — unduh dari halaman Impor. Kolom sudah sesuai aplikasi
     (`NOMOR PERTANDINGAN`, `TATAMI`, `DISIPLIN`, `GENDER`, `KELOMPOK USIA`, `KELAS BERAT`,
     `NO`, `NAMA`, `KONTINGEN`), lengkap dengan dropdown dan petunjuk.
   - **Google Sheets publik** — tempel tautan; semua tab dibaca.
   - **XLSX/CSV** — unggah file. Format rekap (judul nomor + kolom `NAMA` dan `KONTINGEN`),
     formulir pendaftaran per kontingen/dojo (kolom `NAMA LENGKAP`, `ASAL KONTINGEN/DOJO`,
     `ISI KELAS YANG DIIKUTI`), atau tabel datar dengan kolom `EVENT/KATEGORI/KELAS`.
   - Pratinjau menampilkan nomor, tatami, dan peserta yang terbaca sebelum disimpan.
4. **Undian** — pilih nomor, atur bagan (single elimination, bye ke unggulan atas, perebutan
   juara 3, pemisahan kontingen), lalu terbitkan.
5. **Jadwal** — tempatkan setiap nomor ke tatami. Pertandingan otomatis masuk antrean sesuai
   urutan bagan (atas ke bawah); bye tidak dijadwalkan. Admin dapat menggeser urutan antrean
   selama tatami belum memiliki pertandingan berjalan. Tab Nomor Pertandingan dan Jadwal
   menyediakan pencarian kelas agar pengelolaan tidak perlu dicari satu per satu. Nomor
   Pertandingan memakai dropdown kategori Semua, Kata, Kumite, Festival Kata, dan Festival
   Kumite; nomor festival dikenali dari nama, kelompok umur, atau kelas beratnya.
6. **Penilaian** — operator hanya melihat antrean tataminya sendiri. Pertandingan berikutnya baru
   dapat dimulai setelah pertandingan sebelumnya selesai. Bagan, jadwal, hasil, dan halaman live
   diperbarui melalui Supabase Realtime (cloud) atau Socket.IO (VPS), dengan polling cadangan.
7. **Hasil & ekspor** — medali dihitung otomatis; bagan setiap nomor dapat dikirim ke Google
   Sheets panitia sebagai tab tersendiri, mengikuti format bagan turnamen.

### Mode kata

- **WKF 5 juri** — nilai teknik (70%) dan atletik (30%) per juri, trimming nilai tertinggi dan
  terendah, total satu desimal.
- **Bendera** — operator mencatat perolehan suara juri; pemenang ditentukan dari suara terbanyak.

### Aturan kumite

Skor 1/2/3 poin, senshu otomatis untuk poin pertama, penalti
WKF (chukoku, keikoku, hansoku chui, hansoku, shikkaku), video review, dan pemenang otomatis
berdasarkan skor/senshu atau keputusan operator. Penalti hanya dicatat sebagai sanksi dan **tidak
menambah poin lawan**. Senshu dicabut bila pemegangnya mendapat peringatan
di 15 detik terakhir (Atoshi Baraku) atau langsung mendapat hansoku chui/hansoku; shikkaku langsung
memberikan kemenangan kepada lawan. Waktu dapat dijeda, direset, dan disesuaikan.

Operator juga dapat:

- **Mengoreksi skor** dengan tombol `−1` pada panel AKA/AO tanpa mereset pertandingan. Senshu ikut
  dibersihkan bila koreksi menghabiskan skor kedua pihak.
- **Memilih durasi** 1:00–3:00 langsung dari panel waktu. Durasi hanya dapat diubah saat pertandingan
  belum berjalan, dan berlaku untuk pertandingan tersebut tanpa mengubah pengaturan nomor.
- **Membatalkan pertandingan** yang belum disimpan. Pertandingan kembali ke antrean tatami, skor dan
  timer dikosongkan; hasil yang sudah tersimpan tetap hanya dapat direset oleh admin.
- Label penalti ringkas `C1/C2/C3/H/S` dipakai di panel operator, papan skor, dan halaman live agar
  muat di layar tatami.
- **Menghapus penalti** dengan menekan tombol yang sama sekali lagi. Setiap jenis sanksi hanya
  tercatat satu kali per atlet; menekan ulang `C1/C2/C3/H/S` menghapus sanksi tersebut. Bila
  hansoku/shikkaku dibatalkan, pertandingan dibuka kembali dan pemenang otomatis dibersihkan.

Papan skor desktop menampilkan penalti dalam lima slot tetap dan penanda senshu berbentuk segitiga.
Saat hasil disimpan, layar penonton beralih ke layar pemenang berisi nama, kontingen, dan skor akhir.
Operator juga langsung melihat banner pemenang dan layar hasil pertandingan tanpa menunggu muat
ulang. Halaman live web menampilkan jam yang terus berjalan dari snapshot operator, penalti, senshu,
dan jumlah video review untuk setiap tatami. Pertandingan yang baru disimpan muncul pada panel
**Baru diputuskan** beserta nama pemenang, kontingen, lawan, dan skor akhir. Tab
live/bagan/jadwal/hasil dan nomor bagan yang dipilih disimpan di URL, sehingga hard refresh tetap
berada di tampilan yang sama dan mengembalikan posisi gulir terakhir. Tab bagan memakai dropdown
kelas. Tab jadwal menampilkan semua tatami; setiap tatami mendaftar kelas yang bermain dan bisa
dibuka untuk melihat urutan main beserta pesertanya, dengan filter tatami dan kelas. Panel
**Peraih medali terbaru** juga dapat difilter per kelas. Perubahan status, skor, dan
jeda langsung dipublikasikan ke papan skor operator serta dikirim ke room kompetisi; halaman live
mengikuti tanpa hard refresh, termasuk skor berjalan pada kartu bagan, dengan polling 5 detik
sebagai cadangan saat websocket tidak tersedia.

### Ekspor bagan ke Google Sheets

Spreadsheet panitia menjadi tujuan ekspor. Karena aplikasi tidak menyimpan kredensial Google,
penulisan dilakukan oleh **Web App Google Apps Script** yang dipasang sekali pada spreadsheet
tersebut:

1. Buka spreadsheet panitia → **Ekstensi** → **Apps Script**.
2. Hapus isi `Code.gs`, lalu tempel skrip dari dialog **Export Google Sheets** di aplikasi
   (token sudah disisipkan otomatis) atau dari
   `apps/web/src/lib/apps-script/bracket-sheet.gs`.
3. **Deploy** → **Deployment baru** → jenis **Aplikasi web**.
4. Pilih **Jalankan sebagai: Saya** dan **Siapa yang memiliki akses: Siapa saja**, setujui izin,
   lalu salin URL yang berakhiran `/exec`.
5. Di aplikasi, buka **Kompetisi → Pengaturan → Google Sheets**, isi link spreadsheet dan URL
   Web App, lalu klik **Simpan & tes koneksi**.
6. Gunakan **Export ke Sheets** pada satu nomor atau **Export ke Sheets** pada halaman kompetisi
   untuk mengirim semua nomor sekaligus.

Catatan:

- Satu kompetisi memiliki konfigurasinya sendiri; link spreadsheet dan token dapat diganti kapan
  saja dari halaman Pengaturan.
- Setiap nomor pertandingan menjadi satu tab. Ekspor ulang memperbarui tab dengan nama yang sama,
  bukan membuat tab baru.
- Token pada skrip mencegah orang lain menulis ke spreadsheet. Jangan membagikan URL Web App beserta
  tokennya.
- Link spreadsheet saja tidak cukup untuk menulis; aplikasi memerlukan URL Web App hasil deployment.
- Ekspor dilakukan berurutan per nomor agar tetap berada dalam batas eksekusi Apps Script.

## Perintah

| Perintah | Kegunaan |
| --- | --- |
| `npm run dev` | API + web (mode pengembangan) |
| `npm run dev:desktop` | Aplikasi desktop |
| `npm run build` | Build web + API |
| `npm run build:desktop` | Build renderer/main/preload desktop |
| `npm run package -w @karate/desktop` | Build installer Windows (NSIS) ke `apps/desktop/release` |
| `npm test` | Tes unit (Vitest) |
| `npm run db:setup` | Buat skema + akun admin di PostgreSQL/Supabase baru |
| `npm run typecheck` | Typecheck API + web (`npm run typecheck -w @karate/desktop` untuk desktop) |

## Deployment online (Vercel + Supabase)

Untuk akses online tanpa mengelola server, gunakan **GitHub + Vercel + Supabase**:

- Web admin dan halaman live di Vercel.
- API Fastify berjalan sebagai satu Vercel Function (`api/index.js`) dengan rewrite `/api/*`.
- PostgreSQL dan Realtime di Supabase.
- Aplikasi desktop operator diarahkan ke URL Vercel dan memakai polling bila Socket.IO tidak
  tersedia.

Panduan langkah demi langkah, termasuk pembuatan skema, RLS, environment variables, dan
troubleshooting ada di [`docs/deploy-vercel-supabase.md`](docs/deploy-vercel-supabase.md).

### Produksi

- Web admin + live score: <https://tatami-arena.vercel.app>
- Health API: <https://tatami-arena.vercel.app/api/health>

Push ke branch `main` otomatis memicu deployment baru di Vercel.

## Deployment produksi (VPS + domain)

Prasyarat: Docker + Docker Compose, DNS domain diarahkan ke VPS, port 80/443 terbuka.

1. Salin `.env.production.example` menjadi `.env`, isi minimal:
   ```dotenv
   SITE_ADDRESS=arena.domain.id
   PUBLIC_URL=https://arena.domain.id
   POSTGRES_PASSWORD=...
   JWT_SECRET=...
   ADMIN_EMAIL=admin@domain.id
   ADMIN_PASSWORD=...
   SEED_DEMO=false
   ```
2. Jalankan:
   ```bash
   docker compose up -d --build
   ```
3. Caddy mengurus sertifikat HTTPS otomatis. Buka `https://arena.domain.id` dan login dengan akun
   admin yang dibuat dari variabel `ADMIN_*`.
4. Skema database dibuat otomatis saat API start. Untuk demo di VPS, set `SEED_DEMO=true` pada
   peluncuran pertama. `PUBLIC_URL` harus sama dengan alamat yang dibuka di browser agar CORS dan
   tautan publik benar (misalnya `http://203.0.113.10` saat menguji dengan IP).

Layanan compose: `db` (PostgreSQL 16), `api` (Fastify), `caddy` (web statis + reverse proxy
`/api` dan `/socket.io`). Data tersimpan di volume `db-data`, `api-data`, `caddy-data`.

Perintah operasional:

```bash
docker compose logs -f api        # log API
docker compose restart api        # restart API
docker compose exec db pg_dump -U tatami tatami > backup.sql
docker compose down               # hentikan (volume tetap)
```

### Memperbarui aplikasi

```bash
git pull
docker compose up -d --build
```

### Aplikasi desktop untuk operator

Buat installer di komputer Windows:

```bash
npm run package -w @karate/desktop
```

Installer berada di `apps/desktop/release/Tatami-Arena-<versi>-Setup.exe`. Setelah dipasang,
operator memasukkan kode pairing dari halaman **Perangkat** dan alamat server VPS.

Installer belum ditandatangani dengan sertifikat code-signing. Saat pertama kali dijalankan,
Windows SmartScreen dapat menampilkan peringatan; pilih **More info → Run anyway**. Untuk
distribusi resmi, tambahkan sertifikat code-signing ke konfigurasi electron-builder.

## Mode offline

Saat perangkat sudah pernah pairing dan memuat data turnamen:

- Data terakhir disimpan di perangkat (`localStorage`).
- Penilaian tetap berjalan; hasil masuk antrean lokal.
- Indikator **Offline** dan jumlah antrean tampil di header operator.
- Saat koneksi pulih, antrean dikirim otomatis, bagan disegarkan, dan hasil lokal dibersihkan.

## Kredensial & keamanan

- Ganti password admin dan `JWT_SECRET` sebelum produksi. Password dapat diubah kapan saja dari
  menu **Akun & Password** di dashboard.
- Token perangkat hanya dapat mengirim hasil untuk kompetisi tempat ia dipasangkan.
- Endpoint admin memakai JWT + cookie; endpoint operator menerima token perangkat.
- Jangan mengaktifkan `SEED_DEMO` pada turnamen nyata.

## Lisensi & merek

Kode dan desain aplikasi ini dibuat khusus untuk proyek ini. Nama, logo, dan identitas visual
Tatami Arena tidak mengambil aset dari aplikasi open source lain.
