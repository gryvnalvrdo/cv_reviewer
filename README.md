# Glints Smart Screening Dashboard (HR Assistant)

Aplikasi Web Lokal untuk membantu HR mengambil seluruh data dari tab **"Profil Pelamar"** di Glints Employer (**tanpa menekan "Terima CV"**, sehingga kuota 10 CV tetap utuh 100%) dan melakukan **penyaringan (screening) serta penilaian skor kandidat secara dinamis** tanpa perlu mengubah kodingan (*no hardcode*).

---

## Fitur Utama

1. **Scraper Tab `Profil Pelamar` (100% Aman Kuota CV)**
   - Mengambil data tabel + seluruh isi tab **Profil Pelamar**:
     - *Tentang Saya*
     - *Pengalaman Kerja* (otomatis mengklik tombol `Selengkapnya` agar deskripsi tidak terpotong)
     - *Pendidikan*
     - *Skill & Kriteria*
     - *Preferensi Kerja*
     - *Sertifikat & Pelatihan*
     - *Pengalaman Organisasi & Relawan*
     - *Informasi Tambahan* (Jawaban Pertanyaan Otomatis dari HRD)
   - **Auto-Save & Auto-Resume**: Setiap kandidat yang selesai diambil langsung tersimpan di `data/candidates.json`. Jika proses dihentikan atau diulang, kandidat yang sudah ada tidak perlu diambil ulang.

2. **Pengaturan Kualifikasi HR Dinamis di Web UI (Tanpa Hardcode)**
   - HR dapat mengatur syarat langsung dari tampilan web:
     - Gaji Maksimal (Rp), Minimal Pengalaman Kerja (Tahun), Rentang Usia, Gender, Minimal Jenjang Pendidikan, Jarak Maksimal (km).
     - Kata kunci Lokasi/Domisili, Jurusan Pendidikan, Skill/Software, Pengalaman Kerja, dan Sertifikat.
     - **Kriteria Kustom Tambahan (`+ Tambah Kriteria Kustom`)**: HR bisa menambah aturan baru sebanyak apa pun (misalnya mengecek jawaban pertanyaan HRD di *Informasi Tambahan*, mewajibkan kata tertentu, atau mengecualikan kata tertentu) beserta bobot poinnya.
   - **Simpan Preset Lowongan**: Kriteria untuk lowongan tertentu (misal *Akuntan*, *Admin*, *Marketing*) bisa disimpan sebagai Preset dan dipakai kembali kapan saja.

3. **Auto-Link LinkedIn & Penanda Top 10 CV**
   - Setiap kandidat dilengkapi tombol pencarian LinkedIn otomatis (`Nama + Kampus` dan `Nama + Perusahaan`).
   - HR bisa menandai bintang (**Top 10 ⭐**) pada kandidat terbaik yang layak dibuka PDF CV-nya di Glints.

4. **Export ke Excel (`.xlsx`)**
   - Mengunduh hasil akhir yang sudah diurutkan dari Skor Kecocokan tertinggi lengkap dengan warna rekomendasi, rincian kriteria yang lolos/kurang, seluruh isi profil, dan hyperlink LinkedIn aktif.

---

## Cara Menjalankan

1. **Klik 2x file `JALANKAN_APLIKASI.bat`** (atau jalankan `python app.py` di terminal).
2. Browser akan otomatis terbuka di **`http://localhost:5000`**.
3. Untuk mengambil data dari Glints:
   - Tempelkan **URL halaman daftar pelamar Glints** pada bagian atas dashboard.
   - Klik **Mulai Scrape**.
   - Jendela browser Chrome/Edge akan terbuka. Jika belum login ke Glints Employer, silakan login satu kali (sesi login akan disimpan otomatis di folder `glints_browser_profile`).
   - Begitu halaman daftar pelamar tampil, script akan otomatis membaca profil kandidat satu per satu dan menampilkannya secara *real-time* di dashboard.
