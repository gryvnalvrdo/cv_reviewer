---
name: anti-ai-slop-ui
description: >-
  Use this skill whenever designing, reviewing, or refactoring UI screens in
  CV Reviewer so the interface stays crisp, editorial, full-width, fast, and
  free from generic AI-generated SaaS patterns (purple/indigo clichés, split
  marketing hero logins, pastel icon KPI cards, half-screen forms, and skeleton
  loading flashes).
---

# Anti-AI-Slop UI Skill (`CV Reviewer`)

Aturan desain visual dan ergonomi HR untuk memastikan tampilan terasa seperti alat kerja profesional yang tenang, cepat, dan mudah dipahami siapa saja.

## Larangan Tegas (Anti-AI-Slop)

1. **Dilarang memakai aksen ungu/indigo generik (`indigo-600`, gradien ungu)** sebagai warna tombol utama, fokus, atau highlight aktif. Gunakan palet netral editorial:
   - Kanvas latar: `#FAFAFA` (`bg-zinc-50`)
   - Permukaan kartu & tabel: `#FFFFFF` (`bg-white`) dengan garis tepi `1px` `#E4E4E7` (`border-zinc-200`)
   - Teks utama & tombol primer: Obsidian `#18181B` (`bg-zinc-900 text-white hover:bg-zinc-800`)
   - Warna semantik hanya untuk makna data: Emerald (`Cocok` / `Aktif` / `Offer`), Amber (`Pertimbangan` / `Shortlist`), Rose (`Kurang` / `Red Flag` / `Ditolak`), Sky (`Interview` / info netral).
2. **Dilarang membuat panel hero marketing berwarna pekat pada halaman login internal**. Portal internal cukup satu kartu terpusat (`max-w-[400px]`) di atas latar netral tenang.
3. **Dilarang membiarkan separuh layar kosong** akibat kontainer `max-w-3xl` / `max-w-4xl` / `max-w-5xl` tanpa keseimbangan grid. Halaman kerja di dalam dashboard harus memakai lebar penuh (`w-full`) dengan komposisi 12 kolom atau daftar penuh yang proporsional.
4. **Dilarang memakai kartu KPI dengan kotak ikon pastel di kanan**. Gunakan **Typographic Metric Strip** (1 kontainer putih dengan pembatas vertikal tipis `divide-x divide-zinc-200` dan angka `font-mono-num`).
5. **Dilarang menduplikasi tombol navigasi sidebar di topbar**. Sidebar memegang seluruh navigasi utama (`Beranda`, `Kandidat`, `Tambah CV`, `Pengaturan`), sedangkan topbar hanya menampilkan judul halaman aktif.
6. **Dilarang memakai skeleton flash (`loading.tsx`)** apabila data dapat diambil ringan secara SSR. Hapus kolom berat (`profil_lengkap_raw`, `raw_payload`) dari query daftar agar perpindahan halaman terasa instan.
7. **Utamakan urutan informasi dari sudut pandang user non-teknis & HR**:
   - Beranda menampilkan metrik ringkas, daftar lowongan siap klik ("Mulai Screening"), serta kandidat skor tertinggi yang siap ditinjau.
   - Pengaturan dibuka langsung ke tab **Tim & Akun HR**, bukan halaman token API teknis.
   - Jelaskan fitur teknis (seperti Kunci Ekstensi Chrome) dalam bahasa sehari-hari 1 kalimat agar tidak membingungkan.
