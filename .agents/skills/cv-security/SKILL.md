---
name: cv-security
description: >-
  Use this skill whenever writing or reviewing auth, Supabase RLS, file uploads,
  AI CV parsing, public apply routes, Chrome Extension tokens, or HTTP security
  headers in CV Reviewer to prevent IDOR, XSS, SSRF, prompt injection, and secret leaks.
---

# CV Reviewer Security Skill

Standar keamanan wajib untuk seluruh kode web, Supabase, API, dan Chrome Extension di `CV Reviewer`.

## 1. Autentikasi & RBAC
- **Middleware / Proxy (`web/src/proxy.ts`)**: Gunakan `supabase.auth.getClaims()` untuk verifikasi ringan session dan refresh cookie. Jangan jalankan logic kustom di antara `createServerClient` dan `getClaims()`.
- **Server Components, Server Actions & API Route Handlers**: Selalu gunakan `supabase.auth.getUser()` (verifikasi langsung ke Supabase Auth server) + cek baris aktif di `public.profiles` (`is_active = true`).
- **Role Source of Truth**: Simpan role (`admin`, `recruiter`, `reviewer`) **hanya** di `public.profiles`. **DILARANG** memakai `user_metadata` / `raw_user_meta_data` untuk otorisasi.
- **Scoped Access**: `reviewer` (Hiring Manager) hanya boleh mengakses lowongan yang terdaftar di `public.job_members`.

## 2. Supabase RLS & Private Storage
- Aktifkan RLS pada **setiap** tabel di schema `public`.
- Helper fungsi RLS (`private.current_user_role()`, `private.can_access_job()`) ditempatkan di schema `private` (tidak diekspos ke Data API), memakai `SECURITY DEFINER`, `set search_path = ''`, dan `(select auth.uid())`.
- Gunakan `TO authenticated` atau `TO anon` pada policy — **dilarang** memakai `auth.role()`.
- Setiap policy `UPDATE` wajib menyertakan `USING (...)` dan `WITH CHECK (...)`, serta didampingi policy `SELECT`.
- Bucket `resumes` wajib **private** (`public = false`). Preview/download PDF/DOCX hanya lewat `createSignedUrl(path, 300)` (durasi pendek).
- `SUPABASE_SERVICE_ROLE_KEY` hanya boleh diakses di file server (`web/src/lib/supabase/admin.ts` dan Route Handler server).

## 3. Keamanan Upload File (PDF / DOCX)
- Validasi ukuran sebelum memproses: maksimal **10 MB** untuk HR bulk upload, **5 MB** untuk form publik `/apply/[slug]`.
- **Magic-Byte Verification** (`validateFileMagicBytes`):
  - PDF wajib diawali `%PDF-` (`0x25 0x50 0x44 0x46 0x2D`).
  - DOCX wajib diawali signature ZIP `PK\x03\x04` (`0x50 0x4B 0x03 0x04`).
- Tolak file yang hanya mengganti ekstensi atau MIME header palsu.
- Jangan pernah memakai nama file asli dari user sebagai path penyimpanan; gunakan `resumes/${jobId}/${crypto.randomUUID()}.${ext}`.

## 4. Pertahanan AI Prompt Injection & Output Clamping
- Perlakukan seluruh teks hasil ekstrak CV sebagai **data tidak tepercaya (untrusted input)**.
- Sertakan instruksi sistem eksplisit agar model mengabaikan perintah atau instruksi tersembunyi di dalam isi CV.
- Validasi seluruh output LLM dengan **Zod** (`Output.object({ schema })`) dan batasi panjang string/array agar UI & database tidak kebanjiran payload.

## 5. Proteksi Endpoint Publik (`/api/public/apply/[slug]`)
- Terapkan **honeypot field** tersembunyi (tolak jika terisi).
- Terapkan **IP sliding-window rate limiter** (maks 10 pengajuan / 15 menit per IP).
- Validasi seluruh field form dengan Zod; jangan beri role `anon` akses langsung ke tabel `candidates`.
- Respon sukses tidak boleh membocorkan data HR internal, skor kandidat, atau daftar lowongan lain.

## 6. XSS & HTTP Security Headers
- Render highlight kata kunci **hanya** menggunakan komponen React `<HighlightText />` (pemecahan array JSX). **DILARANG** memakai `dangerouslySetInnerHTML`, `innerHTML`, atau `eval`.
- Konfigurasikan header keamanan di `web/next.config.ts`:
  - `Content-Security-Policy`: batasi `default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, dan izinkan `frame-src 'self' https://*.supabase.co blob:` khusus preview PDF di drawer.
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`

## 7. Keamanan Chrome Extension MV3 & Git Hygiene
- Token ekstensi (`cvr_...`) hanya disimpan sebagai hash **SHA-256** di `public.api_tokens` dan dikirim melalui header `Authorization: Bearer <token>`.
- Di script ekstensi (`extension/adapters/glints.js`), selalu gunakan `textContent` / DOM API aman (hindari menyisipkan data luar ke `innerHTML`).
- `.gitignore` wajib mengecualikan `.env*`, `glints_browser_profile/`, `data/candidates.json`, dan file kredensial lainnya sebelum commit/push ke GitHub.
