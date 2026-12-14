---
name: cv-reviewer-ui
description: >-
  Use this skill when designing, building, or updating any UI page, layout,
  modal, drawer, table, badge, or form component in the CV Reviewer web app
  so all controls stay consistent, responsive, accessible, and aligned with DESIGN.md.
---

# CV Reviewer UI Implementation Skill

Panduan langkah-demi-langkah untuk memastikan seluruh tampilan web `CV Reviewer` konsisten, modern, responsif, dan ramah untuk pengguna HR.

## Langkah Kerja Wajib

1. **Baca Spesifikasi Design System Terlebih Dahulu**
   - Baca [DESIGN.md](../../../DESIGN.md) dan skill [anti-ai-slop-ui](../anti-ai-slop-ui/SKILL.md) sebelum menulis atau mengubah JSX/TSX/CSS.
   - Gunakan palet netral editorial (`bg-zinc-50`, kartu `bg-white border-zinc-200`, tombol utama solid obsidian `bg-zinc-900 text-white`). Hindari warna ungu/indigo generik SaaS sebagai aksen primer.
   - Cek token warna semantic (Cocok `≥75%` emerald, Sedang `50-74%` amber, Kurang `<50%` rose), badge sumber platform (`glints`, `jobstreet`, `linkedin`, `facebook`, `email`, `whatsapp`, `apply_link`, `manual_upload`), dan pil pipeline stage (`new`, `shortlisted`, `interview`, `offer`, `rejected`).

2. **Pakai Komponen Primitif yang Sudah Ada**
   - Periksa `web/src/components/ui/` terlebih dahulu. Gunakan `Button`, `Input`, `Select`, `Textarea`, `Badge`, `Drawer`, `Modal`, dan `Toast` yang tersedia.
   - Pastikan varian tombol hanya berasal dari 5 varian resmi (`primary`, `secondary`, `ghost`, `destructive`, `accent-star`) dengan ukuran seragam (`sm`, `md`, `lg`, `icon`).
   - Pakai ikon dari `lucide-react` (`h-4 w-4`, `strokeWidth={1.75}`). Jangan menaruh emoji mentah di dalam komponen tombol atau menu navigasi.

3. **Terapkan Pola Responsif Desktop + Mobile & Detail Drawer Ramah HR**
   - Halaman screening kandidat wajib mendukung dua mode tampilan:
     - **Desktop (`lg:` / `≥1024px`)**: Tabel bersih dengan header lengket (*sticky header*) berisi 5 kolom baku (`Rank & ★`, `Skor & Stage`, `Kandidat`, `Pendidikan`, `Aksi`). Kolom `Kandidat` hanya menampilkan nama dan asal platform tanpa bulatan unread, ikon samping nama, atau alert status. Kolom `Pendidikan` menampilkan pendidikan terakhir secara utuh 2 baris (baris 1 jenjang & jurusan, baris 2 kampus beserta tahun/IPK jika ada) tanpa pemotongan `...`.
     - **Tablet & Mobile (`<1024px`)**: Susunan kartu kandidat (*card stack*) dengan susunan ringkas yang sama (tanpa chip skill dan tanpa teks pendidikan terpotong) serta target sentuh minimal `44×44px` untuk tombol bintang shortlist dan aksi utama.
   - Detail mendalam (pengalaman kerja lengkap, daftar skill, domisili, usia, gaji, berkas CV PDF, dan catatan/riwayat HR) ditampilkan di dalam `CandidateDrawer` dengan header tenang (Stage, Shortlist, menu `Lainnya`) dan lazy-loading pada tab `Dokumen CV` serta `Interview & WA`.
   - Pastikan panel kriteria screening dapat diciutkan (*collapsible*) dengan ringkasan *Active Filter Chips* saat tertutup.

4. **Interaksi, Aksesibilitas & State Lengkap**
   - Gunakan `tabular-nums` (`font-mono`) untuk angka skor persentase, gaji Rupiah, bobot, dan jumlah kandidat.
   - Setiap `<Modal>` dan `<Drawer>` wajib menutup saat menekan `Escape` dan memulihkan fokus dengan benar.
   - Sediakan **Skeleton Loader**, **Empty State** dengan tombol aksi jelas, serta **Error/Toast Feedback** (dengan rollback jika aksi optimis gagal).
   - Gunakan Bahasa Indonesia HR yang natural, singkat, dan bebas jargon teknis untuk seluruh teks UI.

5. **Verifikasi Akhir**
   - Pastikan tidak ada import CSS-in-JS terlarang (`styled-components`, `@mui/*`, `@chakra-ui/*`).
   - Jalankan typecheck & lint/build di `web/` (`npm run typecheck` / `npm run build` sesuai `package.json`) dan periksa tampilan pada viewport desktop (`1280px`) dan mobile (`390px`).
