# DESIGN.md — Design System & UI Specification (`CV Reviewer`)

> **Dokumen ini adalah sumber kebenaran tunggal (Single Source of Truth) untuk seluruh antarmuka, komponen, warna, tipografi, interaksi, dan responsivitas aplikasi web `CV Reviewer` (Internal HR Screening & Mini-ATS Hub).**

---

## 1. Filosofi Desain: *"Calm Precision HR Workspace"*

HR sering meninjau **200+ pelamar dalam satu kotak lowongan** (seperti *Finance*, *Admin*, *Marketing*). Antarmuka tidak boleh terasa penuh sesak, gelap/berat, atau inkonsisten.

Prinsip utama:
1. **Light-Mode-First & High-Density Scannability**: Latar kanvas hangat bersih (`#FAFAFA` / `bg-zinc-50`) dengan kartu putih (`#FFFFFF`) agar mata HR tidak cepat lelah saat membaca ratusan baris profil.
2. **Border-First Elevation**: Gunakan garis tepi halus (`1px solid #E4E4E7` / `border-zinc-200`) sebagai pemisah hirarki utama daripada bayangan (*drop shadow*) yang berat.
3. **Konsistensi Kontrol & Ikon**: Setiap tombol, input, badge platform, dan pil status memakai varian dan ukuran baku. Gunakan **ikon `lucide-react` (`16px`, `strokeWidth={1.75}`)** di dalam tombol dan label kontrol: **dilarang** memakai emoji mentah di dalam komponen tombol atau navigasi UI.
4. **Anti-AI-Slop**: Hindari warna ungu/indigo SaaS generik untuk CTA utama, hindari hero panel pemasaran pada halaman login internal, hindari kontainer setengah layar tanpa keseimbangan grid, serta hindari kartu KPI berikon pastel dekoratif. Gunakan tombol solid obsidian (`#18181B`) dan metric strip tipografis.
4. **Bahasa Indonesia HR-Friendly**: Seluruh microcopy jelas, ringkas, dan menggunakan istilah sehari-hari HR Indonesia (contoh: *"Kotak Lowongan"*, *"Lolos Filter"*, *"Siap Kerja Segera"*, *"Catatan HR"*).
5. **Responsive Without Compromising Data**: Desktop menampilkan tabel screening berdensitas tinggi; tablet & mobile (`< 1024px`) otomatis beralih ke susunan kartu kandidat yang rapi dengan target sentuh minimal `44px`.

---

## 2. Design Tokens (Warna, Tipografi, Spasi, Radius)

### 2.1 Color Tokens

Simpan sebagai CSS custom properties di `app/globals.css` dan petakan ke utility Tailwind CSS.

#### Surfaces & Borders
| Token | Hex | Tailwind Class | Penggunaan |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#F7F7F8` | `bg-zinc-50` | Latar utama halaman dashboard |
| `--bg-surface` | `#FFFFFF` | `bg-white` | Kartu, tabel, modal, drawer, topbar, sidebar |
| `--bg-subtle` | `#F4F4F5` | `bg-zinc-100` | Header tabel, input non-aktif, hover latar ringan |
| `--border-default` | `#E4E4E7` | `border-zinc-200` | Garis pemisah standar kartu, tabel, divider |
| `--border-strong` | `#D4D4D8` | `border-zinc-300` | Garis tepi input, select, tombol secondary |

#### Text Colors
| Token | Hex | Tailwind Class | Penggunaan |
| :--- | :--- | :--- | :--- |
| `--text-primary` | `#18181B` | `text-zinc-900` | Judul halaman, nama kandidat, angka metrik utama |
| `--text-secondary` | `#52525B` | `text-zinc-600` | Teks isi profil, label form, subjudul |
| `--text-muted` | `#71717A` | `text-zinc-500` | Metadata tanggal, placeholder, teks bantuan (minimal WCAG AA di atas putih) |

#### Brand Primary (Obsidian Neutral)
Aksen primer memakai solid obsidian (`#18181B`) agar seluruh fokus HR tertuju pada data kandidat dan warna status semantik.

| Token | Hex | Tailwind Class | Penggunaan |
| :--- | :--- | :--- | :--- |
| `--brand-primary` | `#18181B` | `bg-zinc-900` / `text-zinc-900` | CTA utama, tab aktif, focus ring |
| `--brand-hover` | `#27272A` | `hover:bg-zinc-800` | Hover pada tombol primary |
| `--brand-tint` | `#F4F4F5` | `bg-zinc-100` | Latar item sidebar aktif, chip kriteria |
| `--brand-ink` | `#18181B` | `text-zinc-900` | Teks tegas di atas `--brand-tint` |

#### Semantic Status & Screening Highlights
| Status / Fungsi | Hex / Value | Tailwind Classes | Penggunaan |
| :--- | :--- | :--- | :--- |
| **Cocok Tinggi (Skor ≥ 75%)** | `#059669` / `#ECFDF5` | `bg-emerald-50 text-emerald-700 border-emerald-200` | Badge skor tinggi, status lolos kriteria |
| **Pertimbangan (Skor 50–74%)** | `#B45309` / `#FFFBEB` | `bg-amber-50 text-amber-800 border-amber-200` | Badge skor sedang |
| **Shortlist / Bintang HR** | `#F59E0B` | `text-amber-500` (active), `text-slate-300` (idle) | Ikon bintang shortlist & tombol `accent-star` |
| **Kurang Sesuai (< 50%) & Destructive** | `#E11D48` / `#FFF1F2` | `bg-rose-50 text-rose-700 border-rose-200` | Badge skor rendah, peringatan, tombol hapus |
| **Stabilo Kata Kunci (Keyword Match)** | `#FEF08A` / `#0F172A` | `bg-yellow-200 text-slate-950 font-semibold px-1 rounded` | Penanda otomatis kata kunci yang cocok di CV/profil |

#### Standardized Platform Source Badges
Setiap kandidat wajib menampilkan asal platform dengan badge seragam (`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium`):

| `source_platform` | Label Tampil | Tailwind Classes | Ikon (`lucide-react`) |
| :--- | :--- | :--- | :--- |
| `glints` | `Glints` | `bg-sky-50 text-sky-700 border-sky-200` | `Briefcase` |
| `jobstreet` | `JobStreet` | `bg-blue-50 text-blue-700 border-blue-200` | `Building2` |
| `linkedin` | `LinkedIn` | `bg-indigo-50 text-indigo-700 border-indigo-200` | `Linkedin` / `Globe` |
| `facebook` | `Facebook` | `bg-cyan-50 text-cyan-800 border-cyan-200` | `Share2` |
| `email` | `Email` | `bg-violet-50 text-violet-700 border-violet-200` | `Mail` |
| `whatsapp` | `WhatsApp` | `bg-emerald-50 text-emerald-700 border-emerald-200` | `MessageCircle` |
| `apply_link` | `Apply Link` | `bg-teal-50 text-teal-700 border-teal-200` | `Link2` |
| `manual_upload` | `Upload PDF` | `bg-slate-100 text-slate-700 border-slate-300` | `FileUp` |

#### Standardized Pipeline Stage Pills
| `stage` | Label Tampil | Tailwind Classes |
| :--- | :--- | :--- |
| `new` | `Baru Masuk` | `bg-slate-100 text-slate-700 border-slate-200` |
| `shortlisted` | `Shortlisted` | `bg-amber-50 text-amber-800 border-amber-200` |
| `interview` | `Interview` | `bg-indigo-50 text-indigo-700 border-indigo-200` |
| `offer` | `Offer` | `bg-emerald-50 text-emerald-700 border-emerald-200` |
| `rejected` | `Ditolak` | `bg-rose-50 text-rose-700 border-rose-200` |

---

### 2.2 Typography Scale

Muat font melalui `next/font/google` agar bebas layout shift:
- **Display / Headings**: `Plus Jakarta Sans` (`--font-display`)
- **UI Body / Forms / Tables**: `Inter` (`--font-sans`)
- **Numeric / Tabular**: `.font-mono-num` dengan `font-variant-numeric: tabular-nums` untuk skor, gaji Rupiah, bobot, dan tanggal agar angka tetap sejajar tanpa layout shift.

| Role | Font Family | Size / Line-Height | Weight | Tracking |
| :--- | :--- | :--- | :--- | :--- |
| Page Title (`h1`) | Plus Jakarta Sans | `22px` / `28px` (`text-[22px] leading-7`) | `700` | `-0.02em` |
| Section Title (`h2`) | Plus Jakarta Sans | `16px` / `24px` (`text-base leading-6`) | `600` | `-0.01em` |
| Card / Drawer Title (`h3`) | Plus Jakarta Sans | `14px` / `20px` (`text-sm leading-5`) | `600` | `normal` |
| Body Default | Inter | `14px` / `20px` (`text-sm`) | `400` / `500` | `normal` |
| Table / Compact UI | Inter | `13px` / `18px` (`text-[13px]`) | `400` / `500` | `normal` |
| Micro Label / Badge | Inter | `11px` / `16px` (`text-[11px]`) | `600` | `0.02em` |
| Numeric Score / Currency | JetBrains Mono | `13px`–`18px` (`tabular-nums`) | `600`–`700` | `normal` |

---

### 2.3 Spacing, Radius & Elevation

- **Spacing Grid**: Basis `4px` (`gap-2` = 8px, `gap-3` = 12px, `gap-4` = 16px, `gap-6` = 24px). Padding kartu utama `p-5` (`20px`) di desktop, `p-4` (`16px`) di mobile.
- **Border Radius**:
  - Tombol, input, select, dropdown item: `rounded-lg` (`8px`)
  - Kartu lowongan, panel kriteria, tabel wrapper, modal, drawer: `rounded-xl` (`12px`)
  - Badge, pill status, chip kata kunci, avatar inisial: `rounded-full`
- **Elevation**:
  - Kartu standar: `border border-slate-200 bg-white shadow-xs`
  - Hover pada kartu interaktif (Kotak Lowongan): `hover:border-indigo-300 hover:shadow-sm transition`
  - Popover / Dropdown / Modal / Slide-Over Drawer: `shadow-xl border border-slate-200`

---

## 3. Spesifikasi Komponen UI Primitif (`web/src/components/ui/`)

Semua halaman **wajib** memakai komponen primitif di `web/src/components/ui/` (dilarang membuat tombol atau input dengan styling ad-hoc yang berbeda).

### 3.1 `<Button>`
- **Varian (5)**:
  1. `primary`: `bg-zinc-900 text-white hover:bg-zinc-800 border border-zinc-900 shadow-2xs`
  2. `secondary`: `bg-white text-zinc-800 hover:bg-zinc-50 border border-zinc-300 shadow-2xs`
  3. `ghost`: `bg-transparent text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 border border-transparent`
  4. `destructive`: `bg-rose-600 text-white hover:bg-rose-700 border border-transparent shadow-2xs` *(untuk aksi fatal di modal konfirmasi)*; atau `destructive-outline`: `bg-white text-rose-600 border border-rose-200 hover:bg-rose-50`
  5. `accent-star`: `bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100` *(aksi shortlist / export kandidat berbintang)*
- **Ukuran (4)**:
  - `sm`: `h-8 px-3 text-xs gap-1.5 rounded-lg` (`32px`) — untuk toolbar filter & aksi di dalam baris tabel
  - `md`: `h-9 px-3.5 text-sm gap-2 rounded-lg` (`36px`) — ukuran default form & header
  - `lg`: `h-10 px-4 text-sm gap-2 rounded-lg font-semibold` (`40px`) — CTA utama (Login, Kirim Lamaran, Simpan Lowongan)
  - `icon`: `h-9 w-9 p-0 rounded-lg justify-center` (`36×36px`; pada mobile touch-critical seperti bintang shortlist gunakan wrapper/area klik minimal `44×44px`) — **wajib memiliki `aria-label` dan `title`**.
- **State Interaksi**:
  - `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/25 focus-visible:ring-offset-2`
  - `disabled:opacity-50 disabled:pointer-events-none`
  - `loading={true}`: tampilkan `<Loader2 className="h-4 w-4 animate-spin" />` dan nonaktifkan klik ganda.

### 3.2 Form Primitives (`<Input>`, `<Select>`, `<Textarea>`, `<TagInput>`, `<WeightInput>`)
- **Tinggi Baku**: `h-9` (`36px`) untuk form umum; `h-8` (`32px`) khusus di dalam *Compact Filter Bar* / *Criteria Grid*.
- **Gaya Dasar**: `w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 placeholder:text-zinc-500 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10`.
- **Error State**: `border-rose-400 focus:border-rose-500 focus:ring-rose-500/20` + pesan error `text-xs text-rose-600 mt-1`.
- **`<TagInput>`**: Untuk input kata kunci lokasi, jurusan, skill, jabatan, dan sertifikat. Mendukung ketik + `Enter` atau koma `,` untuk menjadi chip yang mudah dihapus (`×`), sekaligus tetap mendukung pemisah `/` (OR dalam satu item seperti `Excel / Google Sheets`).
- **`<WeightInput>`**: Input angka kompak `w-14 h-7 text-center font-mono-num text-xs font-semibold rounded-md border border-zinc-300 bg-zinc-50 text-zinc-900`.

### 3.3 Navigation Shell (Sidebar + Topbar)
- **Desktop (`≥ 1024px`)**:
  - **Left Sidebar**: Lebar `240px` (dapat diciutkan ke `64px` icon-only), latar `bg-white border-r border-slate-200`.
    - Menu utama:
      1. `Kotak Lowongan` (`/jobs`) — ikon `Briefcase`
      2. `Semua Kandidat` (`/candidates`) — ikon `Users`
      3. `Upload & Import CV` (`/import`) — ikon `UploadCloud`
      4. `Panduan HR` (`/panduan`) — ikon `BookOpen`
      5. `Pengaturan & Tim` (`/settings`) — ikon `Settings` *(khusus role `admin` & `recruiter`)*
    - Bagian bawah sidebar: Profil pengguna login (Nama, Email, Badge Role `HR Admin` / `Recruiter` / `Hiring Manager`) + tombol `Keluar`.
  - **Sticky Topbar (`h-14` / `56px`)**: Latar `bg-white/95 backdrop-blur border-b border-slate-200`. Berisi *Breadcrumb* lokasi aktif (misal `Kotak Lowongan / Finance`), quick search shortcut, dan aksi konteks halaman (seperti `+ Buat Kotak Lowongan` atau `Bandingkan` & `Export Excel`).
- **Tablet & Mobile (`< 1024px`)**:
  - Sidebar berubah menjadi **Slide-Over Navigation Drawer** yang dibuka lewat tombol hamburger (`h-10 w-10`) di Topbar.
  - Saat ada ≥ 1 kandidat dipilih/dibintangi di halaman screening, tampilkan **Contextual Sticky Bottom Bar** di mobile agar HR mudah klik `Bandingkan` atau `Export Excel` tanpa scroll ke atas.

---

## 4. Spesifikasi Komponen Domain Inti

### 4.1 Job Workspace Card ("Kotak Lowongan")
Dipakai pada halaman utama `/jobs` dalam grid responsif (`grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4`).
- **Isi Kartu**:
  - Header: Nama Kotak Lowongan (misal **Finance**, **Admin Gudang**, **Digital Marketing**), departemen/lokasi, dan badge status (`Aktif` emerald / `Draft` slate / `Ditutup` rose).
  - Grid Metrik Ringkas (3 angka `tabular-nums`): `Total Pelamar`, `Lolos Filter (≥75%)`, `Shortlisted ★`.
  - Baris **Platform Breakdown**: mini-pills sumber pelamar yang masuk ke kotak tersebut (misal `Glints 142`, `Facebook 18`, `LinkedIn 9`, `Email 6`).
  - Footer Aksi:
    - Tombol `primary` (`sm`): `Buka Screening` → masuk ke `/jobs/[slug]`
    - Tombol `secondary` (`sm`): `Salin Apply Link` → menyalin link `/apply/[slug]` + toast konfirmasi
    - Menu `⋯` (Dropdown): `Upload Bulk CV`, `Edit Kriteria Default`, `Tutup/Arsipkan Lowongan`.

### 4.2 Collapsible Screening Criteria Panel (di `/jobs/[slug]`)
Menggantikan form raksasa yang selalu terbuka di halaman lama agar ruang layar fokus pada tabel kandidat.
- **State Tertutup (Default saat HR meninjau hasil)**:
  - Bar ringkas menampilkan judul `"Filter & Bobot Screening"`, indikator `Total Bobot Aktif`, dan deretan **Active Filter Chips** (misal `Min. S1`, `Jurusan: Akuntansi`, `Lokasi: Makassar`, `Top 20`), plus tombol `Atur Kriteria` dan dropdown `Preset`.
- **State Terbuka**:
  - Dibagi menjadi 4 tab rapi agar tidak melelahkan mata:
    1. **Syarat Dasar & Bobot**: Pendidikan Min., Pengalaman (Thn), Gaji Maks (Rp), Rentang Usia, Gender, Jarak Maks (km), Keaktifan, Tipe Pengalaman, Status Kerja.
    2. **Kata Kunci & Logika**: Jurusan Pendidikan, Kota/Lokasi (`Domisili / Preferensi`), Skill/Software (`AND / OR`), Pengalaman/Jabatan (`any / all`), Sertifikat.
    3. **Kualitas & Syarat Kustom**: Filter Kualitas & Kejujuran Jawaban HRD + builder `+ Tambah Syarat Baru` (target bagian profil, logika `any/all/not`, kata kunci, bobot).
    4. **Preset & Batas Top-N**: Muat/Simpan Preset Lowongan, tombol cepat `Top 10`, `Top 20`, `Top 50`, `Semua`.

### 4.3 Candidate Screening View (Desktop Table + Mobile Cards)
- **Toolbar Atas Tabel**:
  - Pencarian cepat (`Cari nama, kampus, perusahaan, skill...`)
  - Filter Sumber Platform (`Semua Platform`, `Glints`, `JobStreet`, `LinkedIn`, `Facebook`, `Email`, `WhatsApp`, `Apply Link`)
  - Filter Pipeline Stage (`Semua Stage`, `Baru Masuk`, `Shortlisted`, `Interview`, `Offer`, `Ditolak`)
  - Mode Skor (`Bobot ≥ 70%`, `100% Sempurna`, `Longgar ≥ 50%`, `Semua Pelamar`, `Hanya Shortlisted ★`)
  - Aksi kanan: `Bandingkan (N)`, `Export Excel`.
- **Desktop (`≥ 1024px`): Sticky-Header 5-Column Table**:
  1. `Rank & ★`: Checkbox pilih massal, nomor urut (`tabular-nums`), dan tombol bintang shortlist.
  2. `Skor & Stage`: Pil skor persentase ringkas satu baris (`tabular-nums`), tanda `Gagal Wajib` bila ada, dan pil `Stage` (hanya tampil untuk tahap `Interview`, `Offer`, atau `Ditolak`; tidak menduplikasi status `Baru Masuk` maupun `Shortlisted` yang sudah ditandai ikon bintang).
  3. `Kandidat`: Nama lengkap (klik untuk buka Drawer) dan asal platform (`Glints`, `Drop CV`, dll.). Tanpa bulatan unread, tanpa ikon di samping nama, tanpa badge Red Flag otomatis, dan tanpa baris alert tambahan.
  4. `Pendidikan`: Pendidikan terakhir ditampilkan utuh dengan wrap natural tanpa pemotongan `...` (baris 1 jenjang & jurusan lengkap, baris 2 nama kampus beserta tahun/IPK jika tersedia).
  5. `Aksi`: Tombol `Lihat detail` (buka Drawer) dan menu aksi cepat `⋯` (`Interview`, `Tolak`, `Hapus`).
- **Tablet & Mobile (`< 1024px`): Card Stack**:
  - Setiap kandidat dirender sebagai kartu putih `rounded-xl border border-zinc-200 p-4 space-y-3`:
    - Baris atas: Checkbox, nomor urut, Nama lengkap, sumber platform, Stage Pill (hanya untuk `Interview`, `Offer`, atau `Ditolak`), dan Skor Pill ringkas satu baris.
    - Baris tengah: Pendidikan terakhir tampil utuh tanpa terpotong `...`.
    - Baris bawah: Tombol Bintang Shortlist (`44×44px`) + tombol `Lihat Profil & CV` (`min-h-[44px]`).
  - Data lengkap (pengalaman kerja, daftar skill, domisili, usia, ekspektasi gaji, berkas CV PDF, dan riwayat/catatan HR) seluruhnya ditampilkan di dalam Right Slide-Over Profile Drawer (`4.4`).

### 4.4 Right Slide-Over Profile Drawer (Detail Kandidat)
Dibuka saat mengklik baris/nama kandidat tanpa meninggalkan halaman tabel.
- Lebar `max-w-2xl w-full` di desktop, full-screen di mobile.
- **Header Sticky**: Nama kandidat, skor total, asal platform & tanggal melamar, dropdown ubah Stage, tombol Bintang ★, menu `Lainnya` teks saja tanpa ikon titik tiga (`Edit & Rapikan Profil`, `Talent Pool`, `Pindahkan Lowongan`, `Blacklist`, `Hapus Pelamar`), dan tombol tutup `×` (wajib bisa ditutup dengan tombol `Escape`).
- **Duplicate Alert Banner** (jika terdeteksi duplikat): *"Kandidat ini juga melamar lebih dari sekali pada lowongan ini. Data terbaru telah digabungkan otomatis."*
- **4 Tab Konten (Tab Sekunder Lazy-Load)**:
  1. **Profil**: Ringkasan kontak ringkas (salin Email/WA, tombol cepat `Undang WA` & `Lihat CV`), Ringkasan Otomatis CV, Pendidikan, Pengalaman Kerja Lengkap, Skill, Sertifikat, Rincian Evaluasi Kriteria (`+poin` per syarat), serta Editor Profil dengan tombol pindah isi antar bagian.
  2. **Dokumen CV (PDF)**: Dimuat saat tab dibuka, memakai Signed URL privat dari Supabase Storage + tombol `Baca Ulang CV`, `Ganti File CV`, `Download`, & `Buka Tab Baru`.
  3. **Interview & WA**: Template undangan WhatsApp 1 klik, penjadwalan interview, dan scorecard penilaian (dimuat saat tab dibuka).
  4. **Catatan**: Daftar catatan kolaboratif antar-HR (menampilkan nama penulis, role, timestamp) + form tambah catatan baru.

### 4.5 Side-by-Side Comparison Modal
- Untuk membandingkan 2–5 kandidat yang sudah dibintangi (`shortlisted`).
- Layout kolom horizontal (`min-w-[320px] flex-1`) dengan scroll vertikal mandiri per kolom.
- Header tiap kolom tetap menempel saat di-scroll, menampilkan Nama, Skor, Platform, quick Stage selector, dan tombol hapus bintang `×`.
- Tombol header modal: `Export Excel Kandidat Terpilih` dan `Tutup`.

### 4.6 Bulk PDF/DOCX Upload Dropzone (`/import` & Modal di dalam Kotak Lowongan)
- Langkah 1: Pilih **Kotak Lowongan Tujuan** (misal `Finance`) dan **Asal Platform** (`LinkedIn DM`, `Facebook DM`, `Email`, `WhatsApp`, `Upload Manual`).
- Langkah 2: Drag-and-drop area (`border-2 border-dashed border-slate-300 rounded-xl p-8 bg-slate-50/70`) menerima hingga **50 file PDF/DOCX** sekaligus (maks 10 MB/file).
- Daftar antrean file real-time: Nama file, ukuran, status (`Menunggu` → `Mengunggah` → `AI Membaca CV...` → `Selesai (Skor 84%)` atau `Duplikat Digabungkan` atau `Gagal — Coba Ulang`).

### 4.7 Public Smart Apply Form (`/apply/[slug]`)
Halaman publik khusus pelamar yang mengklik link dari postingan loker Facebook, LinkedIn, Instagram, atau WhatsApp.
- Layout tunggal bersih (`max-w-xl mx-auto px-4 py-8`), tanpa sidebar HR.
- Header lowongan: Nama Perusahaan, Posisi (`Finance`), Lokasi, Tipe Kerja, dan deskripsi singkat.
- Form terstruktur:
  - Nama Lengkap, Email, No. WhatsApp, Usia, Gender, Domisili (Kota), Ekspektasi Gaji (Rp), Pendidikan Terakhir & Jurusan, Lama Pengalaman (Tahun).
  - Pertanyaan Screening Dinamis dari Kotak Lowongan (jika HR menambahkan pertanyaan seperti *"Software akuntansi yang dikuasai?"*).
  - Upload CV (PDF, maks 5 MB).
  - Input tersembunyi otomatis membaca query `?src=facebook|linkedin|whatsapp|ig` untuk tagging sumber otomatis.
- Halaman Sukses: Konfirmasi lamaran diterima dengan nomor referensi, tanpa membocorkan data internal/skor HR.

### 4.8 Halaman Panduan HR (`/panduan`)
Halaman dokumentasi interaktif di dalam web agar setiap anggota HR bisa langsung mandiri tanpa bertanya ke tim IT:
- **Tab 1 — Glints (Chrome Extension)**: Cara pasang ekstensi `CV Reviewer Clipper` 1x di Chrome, cara salin API Token dari menu `Pengaturan & Tim`, lalu klik `Kirim ke Kotak Lowongan`.
- **Tab 2 — LinkedIn & Facebook (Posting Loker)**: Cara klik `Salin Apply Link` dengan parameter sumber (`?src=linkedin` atau `?src=facebook`) untuk ditempel di caption loker.
- **Tab 3 — CV dari DM / WhatsApp / Email**: Cara pakai **Bulk Upload PDF** untuk memasukkan puluhan CV sekaligus dan membiarkan AI merapikan profilnya.
- **Tab 4 — Screening, Shortlist & Kolaborasi**: Cara atur bobot kriteria, baca stabilo keyword, bandingkan kandidat, beri catatan HR, dan Export Excel.

---

## 5. Aksesibilitas, Loading, Empty & Error States

1. **Keyboard & Focus**: Semua tombol, tab, drawer, dan modal wajib dapat dinavigasi dengan `Tab`/`Shift+Tab`. Modal dan Drawer wajib menutup saat `Escape` ditekan.
2. **Kontras Warna**: Semua teks di atas badge berwarna wajib memenuhi rasio kontras minimal WCAG AA (`4.5:1`).
3. **Loading States**: Prioritaskan render SSR instan tanpa kedipan `loading.tsx` di rute utama dashboard; gunakan indikator loading inline pada tombol/aksi asinkron.
4. **Optimistic Feedback & Toasts**: Perubahan status Stage, Bintang Shortlist, dan penyimpanan Catatan HR langsung memperbarui UI secara optimis dengan toast notifikasi halus di pojok kanan atas (`"Disimpan"`, atau rollback + pesan error jika gagal).
5. **Empty States yang Arahnya Jelas**:
   - Kotak lowongan kosong kandidat → tampilkan 3 tombol aksi langsung: `Upload PDF CV`, `Salin Apply Link`, `Buka Panduan Extension Glints`.
   - Hasil filter kosong → tampilkan tombol cepat `Reset Filter`.
