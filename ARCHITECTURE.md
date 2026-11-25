# ARCHITECTURE.md — Blueprint Sistem `CV Reviewer`

> **Dokumen ini mendefinisikan arsitektur teknis, skema database PostgreSQL + RLS Supabase, jalur intake multi-platform, mesin scoring terpadu, serta peta migrasi dari aplikasi Flask lokal menuju Web App `CV Reviewer`.**

---

## 1. Tujuan & Gambaran Arsitektur

Aplikasi berevolusi dari alat lokal satu-pengguna (`app.py` + `candidates.json` untuk Glints) menjadi **Web Portal Internal HR (Mini-ATS)** berbasis cloud dengan arsitektur berikut:

```text
+-------------------------------------------------------------------------+
|                       JALUR INTAKE MULTI-PLATFORM                       |
+-------------------------+-------------------------+---------------------+
| 1. Glints / JobStreet   | 2. FB / LinkedIn / WA   | 3. DM / Email / WA  |
|    (Portal Web Loker)   |    (Posting Loker Baru) |    (File PDF/DOCX)  |
|    Chrome Extension v2  |    Smart Apply Link     |    Bulk AI CV Parser|
|    POST /api/ext/import |    POST /api/public/    |    POST /api/       |
|    (Scoped API Token)   |    apply/[slug]         |    candidates/parse |
+------------+------------+------------+------------+----------+----------+
             |                         |                       |
             v                         v                       v
+-------------------------------------------------------------------------+
|                  NEXT.JS APP ROUTER (VERCEL) + AI SDK v6                |
|  - Normalisasi Schema Terpadu + Deduplikasi (dedup_hash)                |
|  - Weighted Scoring Engine (src/lib/scoring.ts)                         |
|  - Auth Session SSR (@supabase/ssr) + Role Guard                        |
|  - Excel Export Engine (exceljs)                                        |
+------------------------------------+------------------------------------+
                                     |
                                     v
+-------------------------------------------------------------------------+
|                           SUPABASE PLATFORM                             |
|  - Auth (Internal HR Invite / Login)                                    |
|  - PostgreSQL + Strict RLS Policies + Private Auth Helpers              |
|  - Private Storage Bucket ("resumes") via Signed URL                    |
+-------------------------------------------------------------------------+
```

---

## 2. Struktur Folder Target (`cv_reviewer/`)

Setelah folder `cv` di-rename menjadi `cv_reviewer`, struktur direktori target adalah:

```text
cv_reviewer/
├── DESIGN.md                        # Design System & UI Guidelines
├── ARCHITECTURE.md                  # Blueprint Teknis (dokumen ini)
├── AGENTS.md                        # Aturan wajib AI Agent di workspace ini
├── .agents/
│   └── skills/
│       ├── cv-reviewer-ui/SKILL.md
│       └── cv-ingestion-scoring/SKILL.md
├── web/                             # Next.js App Router (TypeScript + Tailwind CSS)
│   ├── package.json                 # Pin exact dependency versions + commit lockfile
│   ├── next.config.ts
│   ├── src/
│   │   ├── app/
│   │   │   ├── (auth)/login/page.tsx
│   │   │   ├── (dashboard)/
│   │   │   │   ├── layout.tsx       # App Shell (Sidebar + Topbar + Auth check)
│   │   │   │   ├── jobs/page.tsx    # Daftar "Kotak Lowongan" (Finance, Admin, dll.)
│   │   │   │   ├── jobs/[slug]/page.tsx # Ruang Screening per Kotak Lowongan
│   │   │   │   ├── candidates/page.tsx  # Pencarian lintas lowongan
│   │   │   │   ├── import/page.tsx      # Bulk Upload PDF/DOCX + AI Parser
│   │   │   │   ├── panduan/page.tsx     # Panduan HR interaktif
│   │   │   │   └── settings/page.tsx    # Manajemen Tim HR & API Token Extension
│   │   │   ├── apply/[slug]/page.tsx    # Smart Apply Form publik (?src=...)
│   │   │   └── api/
│   │   │       ├── ext/jobs/route.ts
│   │   │       ├── ext/import/route.ts
│   │   │       ├── candidates/parse-cv/route.ts
│   │   │       ├── public/apply/[slug]/route.ts
│   │   │       └── export/excel/route.ts
│   │   ├── components/
│   │   │   ├── ui/                  # Button, Input, Select, Badge, Drawer, Modal, Toast
│   │   │   ├── layout/              # Sidebar, Topbar, MobileNav
│   │   │   ├── jobs/                # JobCard, CreateJobModal
│   │   │   ├── screening/           # CriteriaPanel, CandidateTable, CandidateCardList,
│   │   │   │                        # CandidateDrawer, CompareModal
│   │   │   └── import/              # BulkUploadDropzone
│   │   └── lib/
│   │       ├── supabase/            # client.ts, server.ts, admin.ts, middleware.ts
│   │       ├── scoring.ts           # Mesin skor berbobot (porting parity dari versi lama)
│   │       ├── normalize.ts         # Normalisasi & dedup_hash lintas platform
│   │       ├── ai-cv-parser.ts      # Ekstraksi PDF/DOCX via Vercel AI SDK v6
│   │       └── types.ts             # Tipe TypeScript terpadu
├── extension/                       # Chrome Extension Manifest V3 (v2)
│   ├── manifest.json
│   ├── popup.html / popup.js        # Login token + pilih Kotak Lowongan tujuan
│   ├── background.js                # Sinkronisasi aman ke /api/ext/import
│   └── adapters/
│       ├── glints.js                # Adapter Glints Employer (di-upgrade dari v1.1)
│       └── jobstreet.js             # Adapter JobStreet (Fase 2)
├── supabase/
│   └── migrations/                  # Skema SQL, index, RLS, & Storage policies
└── legacy-flask/                    # Arsip aplikasi Flask & scraper lokal selama transisi
```

---

## 3. Skema Database PostgreSQL & Keamanan Supabase (RLS)

Seluruh skema mengikuti **Supabase Security Checklist** & **Postgres Best Practices**:
- Gunakan `bigint generated always as identity` atau `uuid default gen_random_uuid()` yang konsisten.
- **RLS wajib aktif** pada setiap tabel di schema `public`.
- Helper otorisasi diletakkan di schema **`private`** (tidak diekspos ke Data API), menggunakan `(select auth.uid())` agar Postgres melakukan caching per-query (*initPlan*).
- **DILARANG** memakai `user_metadata` untuk cek hak akses/role; role disimpan di tabel `public.profiles` (atau `app_metadata` yang hanya bisa diubah server).
- **DILARANG** memakai `auth.role()` pada RLS; selalu gunakan `TO authenticated`.
- Setiap policy `UPDATE` wajib memiliki `USING (...)` dan `WITH CHECK (...)` serta didampingi policy `SELECT`.

### 3.1 Tabel Utama

1. **`public.profiles`**
   - `id uuid primary key references auth.users(id) on delete cascade`
   - `email text not null unique`
   - `full_name text not null`
   - `role text not null check (role in ('admin', 'recruiter', 'reviewer')) default 'recruiter'`
     - `admin`: kelola semua lowongan, tim HR, token ekstensi, dan pengaturan.
     - `recruiter`: buat/kelola lowongan, upload/import CV, screening, shortlist, export.
     - `reviewer` (Hiring Manager, misal Kepala Finance): hanya membaca & memberi catatan/bintang pada lowongan yang ditugaskan di `job_members`.
   - `is_active boolean not null default true`
   - `created_at timestamptz not null default now()`

2. **`public.jobs`** (*"Kotak Lowongan"*, contoh: `Finance`, `Admin`, `Marketing`)
   - `id uuid primary key default gen_random_uuid()`
   - `slug text not null unique` (dipakai untuk URL `/jobs/finance` dan `/apply/finance`)
   - `title text not null` (contoh: `Finance & Accounting Staff`)
   - `department text not null default ''`
   - `location text not null default ''`
   - `status text not null check (status in ('active', 'draft', 'closed')) default 'active'`
   - `criteria jsonb not null default '{}'::jsonb` (menyimpan syarat, bobot, `custom_rules`, dan `top_n` default per kotak)
   - `screening_questions jsonb not null default '[]'::jsonb` (pertanyaan untuk form publik `/apply/[slug]`)
   - `created_by uuid references public.profiles(id) on delete set null`
   - `created_at timestamptz not null default now()`
   - `updated_at timestamptz not null default now()`

3. **`public.job_members`** (Pembagian akses *Hiring Manager / Reviewer* per Kotak Lowongan)
   - `job_id uuid not null references public.jobs(id) on delete cascade`
   - `user_id uuid not null references public.profiles(id) on delete cascade`
   - `can_edit_criteria boolean not null default false`
   - `primary key (job_id, user_id)`

4. **`public.candidates`** (Skema Terpadu Lintas Platform)
   - `id uuid primary key default gen_random_uuid()`
   - `job_id uuid not null references public.jobs(id) on delete cascade`
   - `external_key text` (misal kunci dari Glints `Nama|Tanggal|Tab`, nullable untuk upload PDF)
   - `dedup_hash text not null` (SHA-256 dari email ter-normalisasi, atau no. WA ter-normalisasi, atau `nama+kota`)
   - `source_platform text not null check (source_platform in ('glints', 'jobstreet', 'linkedin', 'facebook', 'email', 'whatsapp', 'apply_link', 'manual_upload'))`
   - `secondary_sources text[] not null default '{}'` (terisi otomatis jika pelamar yang sama mengirim dari platform ke-2)
   - `stage text not null check (stage in ('new', 'shortlisted', 'interview', 'offer', 'rejected')) default 'new'`
   - `shortlisted boolean not null default false`
   - **Data Demografi & Kontak**:
     - `nama text not null`
     - `email text not null default ''`
     - `phone text not null default ''`
     - `usia integer not null default 0`
     - `gender text not null default ''`
     - `lokasi text not null default ''`
     - `jarak_km numeric(6,2)`
   - **Data Kualifikasi Terstruktur (Parity dengan Glints & AI Parser)**:
     - `gaji_raw text not null default ''`
     - `gaji_rp bigint not null default 0`
     - `pengalaman_raw text not null default ''`
     - `pengalaman_tahun numeric(5,2) not null default 0`
     - `tentang_saya text not null default ''`
     - `pengalaman_kerja text not null default ''`
     - `tabel_pengalaman text not null default ''`
     - `pendidikan text not null default ''`
     - `tabel_pendidikan text not null default ''`
     - `skill_kriteria text not null default ''`
     - `skills_list text[] not null default '{}'`
     - `preferensi_kerja text not null default ''`
     - `sertifikat text not null default ''`
     - `organisasi text not null default ''`
     - `informasi_tambahan text not null default ''`
     - `profil_lengkap_raw text not null default ''`
   - **Metadata Tambahan & File**:
     - `ai_summary text not null default ''`
     - `cv_file_path text` (path object di private bucket `resumes`)
     - `tanggal_melamar text not null default ''`
     - `terakhir_aktif text not null default ''`
     - `applied_at timestamptz not null default now()`
     - `raw_payload jsonb not null default '{}'::jsonb`
     - `created_by uuid references public.profiles(id) on delete set null`
     - `created_at timestamptz not null default now()`
     - `updated_at timestamptz not null default now()`

5. **`public.candidate_notes`** (Catatan Kolaboratif HR)
   - `id uuid primary key default gen_random_uuid()`
   - `candidate_id uuid not null references public.candidates(id) on delete cascade`
   - `author_id uuid not null references public.profiles(id) on delete cascade`
   - `note text not null`
   - `created_at timestamptz not null default now()`

6. **`public.screening_presets`**
   - `id uuid primary key default gen_random_uuid()`
   - `name text not null`
   - `criteria jsonb not null`
   - `created_by uuid references public.profiles(id) on delete set null`
   - `created_at timestamptz not null default now()`

7. **`public.api_tokens`** (Autentikasi Chrome Extension HR)
   - `id uuid primary key default gen_random_uuid()`
   - `user_id uuid not null references public.profiles(id) on delete cascade`
   - `label text not null` (misal `"Laptop HR - Chrome Kantor"`)
   - `token_hash text not null unique` (SHA-256; token mentah hanya tampil 1x saat dibuat)
   - `last_used_at timestamptz`
   - `revoked_at timestamptz`
   - `created_at timestamptz not null default now()`

### 3.2 Indexing Plan
- `create unique index candidates_job_ext_key_uidx on public.candidates (job_id, external_key) where external_key is not null;`
- `create index candidates_job_stage_idx on public.candidates (job_id, stage);`
- `create index candidates_job_source_idx on public.candidates (job_id, source_platform);`
- `create index candidates_job_dedup_idx on public.candidates (job_id, dedup_hash);`
- `create index candidates_job_shortlisted_idx on public.candidates (job_id, shortlisted) where shortlisted = true;`
- `create index candidate_notes_cand_idx on public.candidate_notes (candidate_id, created_at desc);`
- `create index job_members_user_idx on public.job_members (user_id);`

### 3.3 RLS & Private Storage Rules
1. Buat fungsi helper di schema non-exposed `private`:
   - `private.current_user_role()` → membaca `role` dari `public.profiles` where `id = (select auth.uid()) and is_active = true` (`SECURITY DEFINER`, `set search_path = ''`).
   - `private.can_access_job(target_job_id uuid)` → bernilai `true` jika role `admin`/`recruiter`, atau terdapat di `public.job_members` untuk `(select auth.uid())`.
2. Kebijakan RLS:
   - `jobs`: `SELECT` untuk `TO authenticated` yang lolos `private.can_access_job(id)`; `INSERT/UPDATE/DELETE` hanya untuk `admin` dan `recruiter`.
   - `candidates` & `candidate_notes`: `SELECT/INSERT/UPDATE` untuk `TO authenticated` yang lolos `private.can_access_job(job_id)` (dengan `WITH CHECK` identik pada `UPDATE`); `DELETE` hanya `admin`/`recruiter`.
   - `api_tokens`: pengguna hanya dapat mengelola token miliknya sendiri (`(select auth.uid()) = user_id`), atau `admin`.
   - **Publik (`anon`) tidak diberi akses tulis langsung ke tabel `candidates`**. Form publik `/apply/[slug]` mengirim data ke Route Handler `POST /api/public/apply/[slug]` yang melakukan validasi ketat (Zod + MIME + ukuran file + rate limit) sebelum menulis lewat server client.
3. **Storage Bucket `resumes` (Private)**:
   - Hanya `authenticated` dengan akses HR yang dapat `SELECT`, `INSERT`, dan `UPDATE` (wajib ketiganya untuk upsert).
   - Preview PDF di UI memakai `createSignedUrl(path, 300)` (berlaku 5 menit).

---

## 4. Tiga Jalur Intake Multi-Platform

### Jalur 1: Chrome Extension v2 (`Glints` & Siap `JobStreet`)
- **Kenapa menggantikan `.bat`?** HR tidak perlu install Python, Playwright, atau menjalankan script terminal. Semua HR memakai ekstensi yang sama.
- **Alur**:
  1. HR membuat personal API token di menu `/settings` (sekali saja).
  2. Di Chrome, HR membuka Popup ekstensi, menempelkan API token, lalu memilih **Kotak Lowongan Tujuan** (diambil dari `GET /api/ext/jobs`, misal `Finance`).
  3. Saat membuka halaman daftar pelamar di `employers.glints.id`, adapter `adapters/glints.js` membaca profil lengkap (tanpa menekan *"Terima CV"* agar kuota Glints tetap aman 100%) dan mengirim batch per 10 kandidat ke `POST /api/ext/import` dengan header `Authorization: Bearer <token>`.
  4. Backend melakukan normalisasi, dedup check, dan langsung menyimpan ke `public.candidates`.

### Jalur 2: Bulk Upload PDF/DOCX + AI CV Parser (`LinkedIn DM`, `FB Messenger`, `Email`, `WhatsApp`)
- **Alur**:
  1. HR memilih Kotak Lowongan (`Finance`) dan Asal Platform (`facebook` / `linkedin` / `email` / `whatsapp`) di halaman `/import` atau modal Upload di kotak lowongan.
  2. Drop hingga 50 file PDF/DOCX. Frontend mengunggah file ke Supabase Storage bucket `resumes`.
  3. Untuk setiap file, client memanggil `POST /api/candidates/parse-cv`.
  4. Server mengambil file, lalu memakai **Vercel AI SDK v6**:
     - `generateText` dengan `output: Output.object({ schema: CandidateExtractionSchema })` (menggunakan Zod — **bukan** `generateObject` yang sudah deprecated).
     - Model string melewati Vercel AI Gateway (verifikasi ID model aktif di `https://ai-gateway.vercel.sh/v1/models`, misal `google/gemini-2.5-flash`).
  5. AI mengisi kolom yang identik dengan struktur Glints (`nama`, `email`, `phone`, `usia`, `lokasi`, `pendidikan`, `pengalaman_kerja`, `pengalaman_tahun`, `skills_list`, `sertifikat`, `ai_summary`).
  6. Server menjalankan **Deduplikasi** sebelum menyimpan.

### Jalur 3: Smart Apply Link (`/apply/[slug]?src=facebook|linkedin|whatsapp`)
- **Alur**:
  1. Setiap Kotak Lowongan otomatis punya link publik, misal `https://cv.perusahaan.com/apply/finance`.
  2. HR cukup klik `Salin Apply Link` (dengan opsi pilih tag sumber `?src=facebook` atau `?src=linkedin`) dan menempelkan link itu di lowongan FB/LinkedIn/Grup WA.
  3. Pelamar mengisi data terstruktur + pertanyaan screening HR + mengunggah CV PDF.
  4. Route `POST /api/public/apply/[slug]` memvalidasi input, menyimpan PDF ke bucket `resumes`, menyimpan kandidat dengan `source_platform` sesuai parameter `?src`, dan opsional menjalankan AI enrichment di background via `after()`.

---

## 5. Normalisasi & Deduplikasi Kandidat

Fungsi `computeDedupHash(input)` di `web/src/lib/normalize.ts`:
1. Prioritas 1: Jika `email` valid ada → `sha256("email:" + email.trim().toLowerCase())`.
2. Prioritas 2: Jika `phone` ada → normalisasi ke digit `628...` → `sha256("phone:" + normalizedPhone)`.
3. Fallback (seperti hasil scrape Glints sebelum membuka kontak): `sha256("name_loc:" + normalizeName(nama) + "|" + normalizeCity(lokasi))`.

**Aturan Merge saat Duplikat Ditemukan di `job_id` yang sama**:
- Jika kandidat dengan `dedup_hash` (atau `external_key`) yang sama sudah ada:
  - Tambahkan sumber baru ke `secondary_sources` jika belum tercatat (misal asal awal `glints`, lalu masuk lagi lewat `email` → badge menampilkan `Glints` + `+1 Email`).
  - Lengkapi field yang sebelumnya kosong (misal `cv_file_path`, `email`, `phone`, `informasi_tambahan`) tanpa menimpa catatan HR (`candidate_notes`), `stage`, atau status `shortlisted`.

---

## 6. Paritas Mesin Scoring Berbobot (`web/src/lib/scoring.ts`)

Seluruh logika akurat dari implementasi awal (`templates/index.html`) wajib dipertahankan secara identik dalam modul TypeScript murni (`pure function`, mudah di-unit-test):

1. **Regex Kata Kunci Aman**:
   - Kata pendek `<= 4` huruf (`ERP`, `SAP`, `MYOB`, `Kas`, `Tax`, `Word`): **wajib whole-word boundary** `(?<![a-zA-Z0-9])(kw)(?![a-zA-Z0-9])` agar `"ERP"` tidak pernah cocok ke `"P[erp]ajakan"` atau `"b[erp]engalaman"`.
   - Kata `>= 5` huruf: izinkan awalan/akhiran bahasa Indonesia yang sah (`pe|per|pen|pem|peng|ber|ter|me|men|mem|meng|ke|se` dan `an|kan|i|nya|s`).
2. **Pembersihan Nama Perusahaan (`stripCompanyNamesFromWork`)**:
   - Baris yang diawali `PT`, `CV`, `UD`, `KKP`, `KJPP`, `KAP`, `Bank`, `Koperasi`, `Yayasan`, `Toko`, `Kantor`, `Perumda`, `BUMN`, `RS`, `RSU`, `Klinik` dihapus sebelum mencocokkan kata kunci jabatan agar pelamar yang bekerja di `"PT BCA FINANCE"` sebagai kurir tidak salah lolos filter `"Finance"`.
3. **Skoring Dinamis 0–100%**:
   - Total bobot aktif dari syarat yang diisi dikonversi otomatis ke skala `0%–100%`.
   - Mendukung logika `AND` / `OR` pada Skill dan Pengalaman, pemisah `/` sebagai OR dalam satu item (`Excel / Google Sheets`), mode lokasi (`Domisili ATAU Preferensi` vs `Domisili Saja`), pendidikan (`SMA < D3 < S1/D4 < S2 < S3`), status kerja (`Siap Kerja Segera` vs `Masih Bekerja`), tipe pengalaman (`Full-Time` vs `Magang`), keaktifan pelamar, indikator kejujuran jawaban HRD (`claimsUnder1YearInField`), serta `custom_rules`.
4. **Urutan Tie-Breaker Konsisten**:
   - `score` desc → `allPassed` desc → `qualityPoints` desc → `pengalaman_tahun` desc → `jarak_km` asc → `gaji_rp` asc.

---

## 7. Peta Eksekusi Bertahap

### Sprint 1 — Fondasi, Auth, Kotak Lowongan & Migrasi Data Awal
- Inisialisasi `web/` Next.js + Tailwind + komponen UI dasar sesuai `DESIGN.md`.
- Setup Supabase migrations (`profiles`, `jobs`, `job_members`, `candidates`, `candidate_notes`, `screening_presets`, `api_tokens`, RLS, private storage bucket `resumes`).
- Halaman `/login` + SSR session middleware + halaman `/jobs` (*Kotak Lowongan*, buat/edit kotak seperti **Finance**) + `/settings` (manajemen user & buat API Token Extension).
- Script import satu kali untuk memindahkan data existing `data/candidates.json` & `data/presets.json` ke Kotak Lowongan perdana di Supabase.

### Sprint 2 — Ruang Screening Modern, Drawer, Comparison & Excel Export
- Halaman `/jobs/[slug]`: Collapsible Criteria Panel, Responsive Desktop Table + Mobile Cards, Stabilo Keyword Highlighting, Filter Platform & Stage, Bulk Actions.
- Right Slide-Over Candidate Drawer (Profil Terstruktur + PDF Viewer + Catatan Kolaboratif HR + Indikator Duplikat).
- Side-by-Side Comparison Modal & Server Export `.xlsx` (menggunakan `exceljs` dengan format rapi setara versi Flask lama).

### Sprint 3 — Multi-Platform Intake & Panduan HR Mandiri
- Upgrade `extension/` (Manifest V3 v2): Popup pilih Kotak Lowongan + kirim langsung ke `/api/ext/import` (Glints adapter siap pakai, kerangka JobStreet adapter siap).
- Halaman `/import` + API `/api/candidates/parse-cv` (Bulk PDF/DOCX upload + AI SDK v6 structured extraction + deduplikasi).
- Halaman publik `/apply/[slug]` + API `/api/public/apply/[slug]` (tangkap `?src=facebook|linkedin|whatsapp`).
- Halaman `/panduan` lengkap di dalam aplikasi.
