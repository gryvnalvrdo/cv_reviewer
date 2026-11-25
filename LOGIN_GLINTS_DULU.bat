@echo off
title Login Glints di Chrome Biasa (Cukup 1 Kali)
echo =====================================================================
echo   Membuka Google Chrome biasa untuk menyimpan sesi Login Glints...
echo   1. Silakan Login ke Glints di jendela Chrome yang terbuka.
echo   2. Setelah berhasil masuk ke Dashboard Glints, TUTUP jendela Chrome tersebut.
echo   3. Lalu kembali ke Dashboard Screening dan klik "Mulai Ambil Data".
echo =====================================================================
start "" chrome.exe --user-data-dir="%~dp0glints_browser_profile" "https://employers.glints.id/"
pause
