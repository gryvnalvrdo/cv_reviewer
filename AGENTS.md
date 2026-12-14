# AGENTS.md — Aturan Workspace `CV Reviewer`

Aturan ini selalu aktif untuk setiap sesi pengembangan di project `CV Reviewer`.

## 1. Dokumen Referensi Wajib
- Selalu rujuk [DESIGN.md](./DESIGN.md) sebelum membuat atau mengubah komponen UI, tombol, warna, badge, layout, atau microcopy.
- Selalu rujuk [ARCHITECTURE.md](./ARCHITECTURE.md) sebelum mengubah skema database, API route, alur intake kandidat, atau mesin scoring.
- Saat mengerjakan UI web, ingestion/scoring, keamanan/auth/upload, atau penulisan/refactoring kode, aktifkan skill workspace yang relevan di `.agents/skills/` (`anti-ai-slop-ui`, `cv-reviewer-ui`, `cv-ingestion-scoring`, `cv-security`, `clean-code`), serta gunakan skill UI/UX craft (`web-design-guidelines`, `impeccable`, `emil-design-eng`, `mobile-native`, `fix-layout-shift`) untuk audit aksesibilitas, kejelasan copy, responsivitas, dan micro-interaction dengan tetap memprioritaskan palet Obsidian dari `DESIGN.md`.

## 2. Konsistensi UI & Styling
- Gunakan **Tailwind CSS** dan komponen primitif di `web/src/components/ui/` (`Button`, `Input`, `Select`, `Textarea`, `Badge`, `Drawer`, `Modal`, `Toast`). Jangan menduplikasi styling tombol/input secara ad-hoc.
- **Dilarang** menginstal atau mengimpor CSS-in-JS lama (`styled-components`, `@emotion/*`, `@mui/material`, `@chakra-ui/react`).
- Gunakan ikon `lucide-react` (`16px` / `strokeWidth={1.75}`) untuk seluruh tombol dan navigasi; **jangan pakai emoji mentah** di dalam komponen tombol UI.
- Setiap halaman dan komponen baru wajib responsif (desktop table ↔ mobile/tablet card stack, target sentuh minimal `44px` untuk aksi penting, modal/drawer bisa ditutup dengan tombol `Escape`).
- Gunakan Bahasa Indonesia yang jelas, ringkas, dan natural untuk tim HR pada seluruh label, placeholder, empty state, dan pesan error.

## 3. Keamanan & Best Practices Supabase / PostgreSQL
- Aktifkan **Row-Level Security (RLS)** pada setiap tabel di schema `public`.
- **DILARANG** memakai `user_metadata` / `raw_user_meta_data` untuk keputusan otorisasi atau RLS. Simpan role (`admin`, `recruiter`, `reviewer`) di tabel `public.profiles` dan baca via helper di schema `private`.
- **DILARANG** memakai `auth.role()` pada RLS; selalu pakai `TO authenticated` atau `TO anon` dengan predikat kepemilikan/akses yang eksplisit menggunakan `(select auth.uid())`.
- Setiap policy `UPDATE` wajib memiliki `USING (...)` dan `WITH CHECK (...)`, serta didampingi policy `SELECT`.
- Setiap SQL view di Postgres 15+ wajib memakai `WITH (security_invoker = true)`.
- Bucket Storage `resumes` harus **private**; akses preview/download PDF hanya melalui Signed URL berdurasi pendek.
- Kunci `SUPABASE_SERVICE_ROLE_KEY` hanya boleh digunakan di kode server (`route.ts` / server utilities), tidak pernah di `NEXT_PUBLIC_*` atau Client Components.
- Selalu pin versi paket Supabase (`@supabase/supabase-js`, `@supabase/ssr`) dan commit lockfile.
- Terapkan validasi magic-byte pada upload PDF/DOCX, HTTP security headers (`CSP`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`), dan hindari `dangerouslySetInnerHTML`.

## 4. Vercel AI SDK & Next.js Performance
- Gunakan **Vercel AI SDK v6** (`generateText` + `output: Output.object({ schema })` dari `ai` dan `zod`). **Jangan** memakai `generateObject` atau `streamObject` yang sudah deprecated.
- Untuk model LLM, gunakan string ID Vercel AI Gateway (`"provider/model"`) yang terverifikasi, bukan constructor provider langsung yang hardcoded.
- Di Next.js App Router:
  - Prioritaskan Server Components untuk fetch data awal; paralelkan fetch independen dengan `Promise.all`.
  - Lakukan verifikasi sesi & role pengguna di setiap Server Action dan API Route Handler sebelum membaca/mengubah data.
  - Gunakan `next/dynamic` untuk komponen berat (PDF viewer, Comparison modal, Excel exporter).

## 5. Integritas Mesin Screening & Legacy Files
- Pertahankan paritas logika scoring dari aplikasi lama di `web/src/lib/scoring.ts`: whole-word boundary untuk kata kunci `<= 4` huruf, imbuhan bahasa Indonesia untuk `>= 5` huruf, dan `stripCompanyNamesFromWork` agar nama perusahaan tidak memalsukan kecocokan jabatan.
- Jangan hapus folder/file aplikasi Flask lama (atau `legacy-flask/`) sebelum migrasi data dan fitur screening diverifikasi berjalan penuh di aplikasi web baru.

## 6. Kebersihan Kode (Clean Code)
- **Dilarang menulis komentar** saat menulis atau mengubah kode (`//`, `/* */`, `{/* */}`, JSDoc penjelas); gunakan penamaan variabel, fungsi, dan tipe yang jelas sebagai pengganti komentar.
- **Wajib langsung menghapus** seluruh kode yang tidak terpakai (*unused imports*, variabel, fungsi, tipe, *dead branches*, dan kode yang di-comment-out) setiap kali melakukan perubahan.
- **Dilarang memakai simbol dash dekoratif** (`—`, `–`, atau ` - ` pemisah kalimat) di teks UI, label, maupun prosa; gunakan titik tengah (`·`), titik dua (`:`), atau koma (`,`).
