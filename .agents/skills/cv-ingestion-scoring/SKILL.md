---
name: cv-ingestion-scoring
description: >-
  Use this skill when building or modifying candidate ingestion channels
  (Chrome Extension adapters for Glints/JobStreet, Bulk PDF/DOCX AI CV Parser,
  Smart Apply Link), candidate deduplication, or the weighted scoring engine
  in CV Reviewer.
---

# CV Reviewer Ingestion & Scoring Skill

Panduan teknis untuk menjaga keseragaman skema kandidat lintas platform, deduplikasi, ekstraksi AI, dan akurasi algoritma scoring HR.

## 1. Kontrak Skema Kandidat Terpadu
Setiap jalur masuk (`glints`, `jobstreet`, `linkedin`, `facebook`, `email`, `whatsapp`, `apply_link`, `manual_upload`) wajib dinormalisasi ke skema `candidates` yang dijelaskan di [ARCHITECTURE.md](../../../ARCHITECTURE.md):
- Wajib memiliki `job_id`, `source_platform`, `nama`, dan `dedup_hash`.
- Kolom teks profil (`tentang_saya`, `pengalaman_kerja`, `pendidikan`, `skill_kriteria`, `skills_list`, `preferensi_kerja`, `sertifikat`, `organisasi`, `informasi_tambahan`) harus selalu diisi string kosong `""` atau array `[]` jika tidak tersedia (hindari `null` agar mesin scoring dan highlight selalu aman).
- Nilai numerik (`usia`, `gaji_rp`, `pengalaman_tahun`) dinormalisasi dari teks mentah (`gaji_raw`, `pengalaman_raw`) di modul `web/src/lib/normalize.ts`.

## 2. Deduplikasi Sebelum Insert
1. Hitung `dedup_hash` memakai urutan prioritas:
   - Email ter-normalisasi (`email:<lowercase>`)
   - Nomor HP/WhatsApp ter-normalisasi (`phone:<628...>`)
   - Fallback `name_loc:<nama_normal>|<kota_normal>`
2. Cek apakah di `job_id` yang sama sudah ada baris dengan `external_key` (jika ada) atau `dedup_hash` yang sama.
3. Jika sudah ada:
   - Jangan buat baris duplikat.
   - Tambahkan sumber baru ke `secondary_sources` jika berbeda dari `source_platform` utama.
   - Lengkapi kolom yang sebelumnya kosong (`email`, `phone`, `cv_file_path`, `informasi_tambahan`) tanpa mengubah `stage`, `shortlisted`, atau `candidate_notes`.

## 3. Jalur AI CV Parser (Bulk PDF / DOCX)
- Simpan file PDF/DOCX terlebih dahulu di bucket privat Supabase Storage `resumes` (`{job_id}/{uuid}.{ext}`).
- Pada server route `POST /api/candidates/parse-cv`:
  - Validasi autentikasi & akses user ke `job_id`.
  - Gunakan **Vercel AI SDK v6** (`generateText` + `output: Output.object({ schema })` dengan `zod`). Jangan gunakan `generateObject`.
  - Gunakan model string AI Gateway (`"provider/model"`), bukan konstruktor provider langsung.
  - Simpan ringkasan singkat ke `ai_summary` dan teks hasil ekstraksi terstruktur ke kolom standar kandidat.

## 4. Sanitasi Lintas Bagian 3 Lapis (Anti Salah Taruh Kualifikasi)
- **Parser (`ai-cv-parser.ts`)**: Dilarang memakai pola tahun generik (`20\d{2}|19\d{2}`) atau fallback seluruh teks CV ke `pengalaman_kerja` agar nama kampus/tahun kuliah tidak bocor menjadi pengalaman kerja pada CV fresh graduate.
- **Normalisasi & Scoring (`profile-sections.ts`, `normalize.ts`, `scoring.ts`)**: Jalankan `untangleCandidateSections` saat kandidat masuk maupun saat evaluasi/tampil untuk merutekan ulang blok salah tempat lintas `pendidikan`, `pengalaman_kerja`, `sertifikat`, `organisasi`, dan `tentang_saya`.

## 5. Invarian Mesin Scoring (`web/src/lib/scoring.ts`)
Setiap perubahan pada fungsi scoring wajib mempertahankan 4 aturan akurasi berikut:
1. **Whole-word match untuk kata kunci `<= 4` huruf**: pakai boundary `(?<![a-zA-Z0-9])kw(?![a-zA-Z0-9])` (mencegah `"ERP"` cocok ke `"Perpajakan"`).
2. **Imbuhan Bahasa Indonesia untuk kata kunci `>= 5` huruf**: izinkan prefiks/sufiks sah tanpa mencocokkan potongan huruf acak di tengah kata.
3. **Filter Nama Perusahaan (`stripCompanyNamesFromWork`)**: buang baris yang diawali `PT`, `CV`, `UD`, `Bank`, `Koperasi`, `KKP`, dll. saat mencocokkan kata kunci jabatan/pengalaman.
4. **Bobot Dinamis 0–100% & Tie-Breaker**: hanya syarat aktif yang dihitung ke `maxPoints`; hasil akhir dinormalisasi `0–100`; urutan tie-breaker: `score` → `allPassed` → `qualityPoints` → `pengalaman_tahun` → `jarak_km` → `gaji_rp`.

## 6. Verifikasi
- Jalankan unit test untuk `normalize.ts` (parsing gaji, pengalaman, usia, dedup_hash) dan `scoring.ts` (kasus `ERP` vs `Perpajakan`, `PT BCA FINANCE`, mode `AND`/`OR`).
- Verifikasi payload impor ekstensi dan upload PDF dengan skema Zod sebelum menulis ke Postgres.
