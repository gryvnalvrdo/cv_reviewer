---
name: clean-code
description: >-
  Use this skill whenever writing, editing, or refactoring any code file in
  CV Reviewer to enforce zero comments, immediate removal of unused code, and
  zero decorative dash symbols in UI text or prose.
---

# Clean Code Skill (Zero Comments, Zero Dead Code, Zero Decorative Dashes)

Aturan kebersihan kode wajib saat menulis, mengedit, atau merefaktor kode di seluruh workspace `CV Reviewer`.

## 1. Tanpa Komentar di Kode
1. **DILARANG** menulis komentar inline, komentar blok, docstring boilerplate, atau komentar penjelas langkah demi langkah saat menulis atau mengubah file kode (`.ts`, `.tsx`, `.js`, `.mjs`, `.py`, `.css`).
2. Gunakan penamaan variabel, fungsi, tipe TypeScript, dan pemecahan helper yang deskriptif agar maksud kode langsung terbaca tanpa komentar.

## 2. Hapus Selalu Kode yang Tidak Digunakan
Setiap kali mengedit atau merefaktor file, langsung bersihkan dan hapus:
1. `import` yang sudah tidak terpakai.
2. Variabel, konstanta, state, atau parameter fungsi yang tidak dipakai.
3. Fungsi, komponen React, atau helper yatim yang tidak lagi dipanggil.
4. Tipe atau `interface` TypeScript yang tidak lagi direferensikan.
5. Kode lama yang di-comment-out (jangan pernah menyimpan kode cadangan dalam bentuk komentar).
6. Cabang logika mati atau file stub yang sudah digantikan.

## 3. Tanpa Simbol Dash Dekoratif (`—`, `–`, `-`)
1. **DILARANG** memakai simbol em-dash (`—`), en-dash (`–`), atau tanda hubung (` - `) sebagai pemisah kalimat, judul, label tombol, metadata UI, atau prosa balasan.
2. Gunakan pemisah yang bersih seperti titik tengah (`·`), titik dua (`:`), koma (`,`), atau susunan kalimat natural.
3. Pengecualian hanya untuk sintaks teknis wajib (class Tailwind CSS, URL slug, properti CSS, operator aritmetika, atau kata ulang baku bahasa Indonesia).

## 4. Verifikasi
Jalankan `npm run typecheck` di `web/` dan periksa bahwa tidak ada komentar, kode tak terpakai, atau simbol dash dekoratif sebelum menyelesaikan tugas.
