#!/usr/bin/env python3
"""
Dashboard Screening Kandidat Glints (Web UI Lokal untuk HR)
-----------------------------------------------------------
Antarmuka web di http://localhost:5000 agar HR bisa:
1. Mengambil data asli dari tab "Profil Pelamar" Glints (100% aman kuota CV).
2. Mengatur kualifikasi & memilih jumlah kandidat terbaik (misal: Top 10 / Top 20 / Bebas).
3. Melihat seluruh jawaban pertanyaan HRD & profil lengkap tanpa terpotong.
4. Export hasil kandidat terbaik ke file Excel (.xlsx).
"""

import importlib
import io
import json
import os
import subprocess
import threading
import webbrowser
from datetime import datetime
from pathlib import Path

from flask import Flask, jsonify, render_template, request, send_file
from flask_cors import CORS
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

import scraper
from scraper import (
    DATA_DIR,
    DATE_RE,
    LOGIN_URL,
    PROFILE_DIR,
    STATUS_FILE,
    load_candidates,
    parse_age_gender,
    parse_distance_location,
    parse_experience_years,
    parse_salary_rp,
    save_candidates,
    update_status,
)

app = Flask(__name__)
app.config["TEMPLATES_AUTO_RELOAD"] = True
app.jinja_env.auto_reload = True
CORS(app)


@app.after_request
def add_pna_headers(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    response.headers["Access-Control-Allow-Private-Network"] = "true"
    return response

PRESETS_FILE = DATA_DIR / "presets.json"
SCRAPER_THREAD = None

DEFAULT_PRESETS = [
    {
        "id": "default-kosong",
        "name": "-- Pilih / Muat Preset Kualifikasi --",
        "criteria": {
            "max_salary_rp": 0,
            "min_exp_years": 0,
            "min_age": 0,
            "max_age": 0,
            "gender": "Semua",
            "max_distance_km": 0,
            "location_keywords": [],
            "min_education_level": "Semua",
            "edu_keywords": [],
            "skill_keywords": [],
            "work_keywords": [],
            "cert_keywords": [],
            "work_status": "Semua",
            "exp_type": "Semua",
            "weights": {
                "edu": 35,
                "location": 25,
                "skill": 20,
                "work": 15,
                "exp_years": 15,
                "salary": 10,
                "age": 10,
                "gender": 10,
                "cert": 10,
                "work_status": 15,
                "exp_type": 15,
            },
            "custom_rules": [],
        },
    },
    {
        "id": "akuntan-makassar",
        "name": "Contoh Preset: Lowongan Akuntan / Finance Makassar",
        "criteria": {
            "max_salary_rp": 4500000,
            "min_exp_years": 0.5,
            "min_age": 20,
            "max_age": 35,
            "gender": "Semua",
            "max_distance_km": 0,
            "location_keywords": ["Makassar"],
            "min_education_level": "S1",
            "edu_keywords": ["Akuntansi", "Accountancy", "Keuangan", "Finance"],
            "skill_keywords": [
                "Accurate",
                "Zahir",
                "Excel",
                "Google Sheets",
                "Rekonsiliasi",
                "Buku besar",
            ],
            "work_keywords": ["Akuntan", "Accounting", "Finance", "Kasir", "Pajak"],
            "cert_keywords": ["Accurate", "Brevet"],
            "work_status": "Semua",
            "exp_type": "Semua",
            "weights": {
                "edu": 35,
                "location": 25,
                "skill": 20,
                "work": 15,
                "exp_years": 15,
                "salary": 10,
                "age": 10,
                "gender": 10,
                "cert": 10,
                "work_status": 15,
                "exp_type": 15,
            },
            "custom_rules": [],
        },
    },
]


def load_presets() -> list:
    if not PRESETS_FILE.exists():
        PRESETS_FILE.write_text(json.dumps(DEFAULT_PRESETS, ensure_ascii=False, indent=2), encoding="utf-8")
        return DEFAULT_PRESETS
    try:
        data = json.loads(PRESETS_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, list) and data else DEFAULT_PRESETS
    except Exception:
        return DEFAULT_PRESETS


def save_presets(presets: list):
    PRESETS_FILE.write_text(json.dumps(presets, ensure_ascii=False, indent=2), encoding="utf-8")


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/candidates", methods=["GET"])
def api_get_candidates():
    candidates = load_candidates()
    return jsonify({"candidates": candidates, "count": len(candidates)})


@app.route("/api/import", methods=["POST", "OPTIONS"])
def api_import_candidates():
    """
    Menerima data kandidat yang dikirim langsung dari script di tab Chrome Glints
    yang sudah login (atau dari upload file JSON).
    """
    if request.method == "OPTIONS":
        return jsonify({"ok": True})

    body = request.get_json(force=True, silent=True) or {}
    incoming = body.get("candidates")
    if isinstance(body, list):
        incoming = body
    elif not incoming and body.get("nama"):
        incoming = [body]

    if not incoming or not isinstance(incoming, list):
        return jsonify({"ok": False, "error": "Data kandidat tidak ditemukan."}), 400

    existing = load_candidates()
    by_key = {c.get("key"): c for c in existing if c.get("key")}

    added = 0
    for item in incoming:
        if not isinstance(item, dict) or not item.get("nama"):
            continue
        key = item.get("key") or f"{item.get('nama')}|{item.get('tanggal_melamar', '')}|{item.get('tab', 'Chat Dimulai')}"
        item["key"] = key
        by_key[key] = item
        added += 1

    merged = list(by_key.values())
    save_candidates(merged)
    update_status("completed", f"Berhasil menerima {added} data pelamar dari tab Chrome Anda (Total: {len(merged)}).")
    return jsonify({"ok": True, "added": added, "total": len(merged)})


@app.route("/api/parse_pasted_text", methods=["POST"])
def api_parse_pasted_text():
    """
    Cara alternatif tercepat tanpa bot: HR menekan Ctrl+A lalu Ctrl+C di halaman tabel Glints,
    kemudian Ctrl+V ke dashboard ini. Fungsi ini memecah teks mentah menjadi daftar kandidat.
    """
    import re

    body = request.get_json(force=True, silent=True) or {}
    raw_text = (body.get("text") or "").strip()
    if not raw_text:
        return jsonify({"ok": False, "error": "Teks masih kosong."}), 400

    # Cari setiap blok kandidat yang memiliki pola "<angka> tahun · Perempuan/Laki-laki"
    lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip()]
    age_indices = [
        idx
        for idx, ln in enumerate(lines)
        if re.search(r"\b\d{2}\s*tahun\s*[·•-]\s*(Perempuan|Laki-laki|Pria|Wanita)", ln, re.I)
    ]

    if not age_indices:
        return jsonify(
            {
                "ok": False,
                "error": "Tidak menemukan pola daftar pelamar di teks yang ditempel. Pastikan Anda menekan Ctrl+A lalu Ctrl+C di halaman daftar pelamar Glints.",
            }
        ), 400

    existing = load_candidates()
    by_key = {c.get("key"): c for c in existing if c.get("key")}
    added = 0

    for pos, age_idx in enumerate(age_indices):
        # Nama kandidat biasanya berada 1 atau 2 baris sebelum baris "<usia> tahun · <gender>"
        start_idx = max(0, age_idx - 2)
        end_idx = age_indices[pos + 1] - 1 if (pos + 1 < len(age_indices)) else min(len(lines), age_idx + 14)

        nama = lines[age_idx - 1] if age_idx >= 1 else f"Pelamar {pos + 1}"
        if re.match(r"^Rp\s*[\d.,]+", nama, re.I) and age_idx >= 2:
            nama = lines[age_idx - 2]

        block_lines = lines[start_idx:end_idx]
        block_text = "\n".join(block_lines)

        age, gender = parse_age_gender(block_text)
        exp_years = parse_experience_years(block_text)
        distance_km, location = parse_distance_location(block_text)

        gaji_raw = ""
        m_sal = re.search(r"(Rp\.?\s*[\d.,]+\s*(?:jt|juta|rb|ribu)?)", block_text, re.I)
        if m_sal:
            gaji_raw = m_sal.group(1).strip()

        exp_raw = next((ln for ln in block_lines if "pengalaman" in ln.lower()), "")
        m_date = DATE_RE.search(block_text)
        apply_date = m_date.group(0).strip() if m_date else ""
        last_active = next((ln for ln in block_lines if re.search(r"\bAktif\b", ln, re.I)), "")

        edu_lines = []
        work_lines = []
        for ln in block_lines:
            if ln in (nama, gaji_raw, exp_raw, apply_date, last_active) or ln == lines[age_idx]:
                continue
            if location and location in ln:
                continue
            if re.search(r"\b(S1|S2|S3|D1|D2|D3|D4|SMA|SMK)\s+di\s+bidang\b|\b(Universitas|Institut|Politeknik|STIE|UIN|Sekolah)\b", ln, re.I):
                edu_lines.append(ln)
            elif re.search(r"^(Jan|Feb|Mar|Apr|Mei|May|Jun|Jul|Agt|Aug|Sep|Okt|Oct|Nov|Des|Dec)'\d{2}", ln, re.I):
                edu_lines.append(ln)
            elif not re.search(r"(\d+\s*-\s*\d+\s*dari\s*\d+|Tindakan|Nama & Info|Bersedia relokasi)", ln, re.I):
                work_lines.append(ln)

        edu_str = "\n".join(edu_lines)
        work_str = "\n".join(work_lines)
        key = f"{nama}|{apply_date}|Chat Dimulai"

        record = {
            "key": key,
            "tab": "Chat Dimulai",
            "job_title": "Import Teks Glints",
            "scraped_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "nama": nama,
            "usia": age,
            "gender": gender,
            "gaji_raw": gaji_raw,
            "gaji_rp": parse_salary_rp(gaji_raw),
            "pengalaman_raw": exp_raw,
            "pengalaman_tahun": exp_years,
            "jarak_km": distance_km,
            "lokasi": location,
            "tabel_pengalaman": work_str,
            "tabel_pendidikan": edu_str,
            "tanggal_melamar": apply_date,
            "terakhir_aktif": last_active,
            "tentang_saya": "",
            "pengalaman_kerja": work_str,
            "pendidikan": edu_str,
            "skill_kriteria": "",
            "skills_list": [],
            "preferensi_kerja": "",
            "sertifikat": "",
            "organisasi": "",
            "informasi_tambahan": "",
            "profil_lengkap_raw": block_text,
        }
        by_key[key] = record
        added += 1

    merged = list(by_key.values())
    save_candidates(merged)
    return jsonify({"ok": True, "added": added, "total": len(merged)})


@app.route("/api/clear", methods=["POST"])
def api_clear_candidates():
    save_candidates([])
    update_status("idle", "Database kandidat lokal telah dikosongkan.")
    return jsonify({"ok": True})


@app.route("/api/shortlist", methods=["POST"])
def api_toggle_shortlist():
    body = request.get_json(force=True) or {}
    key = body.get("key")
    shortlisted = bool(body.get("shortlisted"))
    candidates = load_candidates()
    for c in candidates:
        if c.get("key") == key:
            c["shortlisted"] = shortlisted
            break
    save_candidates(candidates)
    return jsonify({"ok": True})


@app.route("/api/note", methods=["POST"])
def api_save_note():
    """Simpan catatan HR untuk kandidat tertentu."""
    body = request.get_json(force=True) or {}
    key = body.get("key")
    note = (body.get("hr_note") or "").strip()
    candidates = load_candidates()
    for c in candidates:
        if c.get("key") == key:
            c["hr_note"] = note
            break
    save_candidates(candidates)
    return jsonify({"ok": True})


@app.route("/api/presets", methods=["GET", "POST"])
def api_presets():
    if request.method == "GET":
        return jsonify({"presets": load_presets()})
    body = request.get_json(force=True) or {}
    presets = load_presets()
    action = body.get("action", "save")
    if action == "delete":
        pid = body.get("id")
        presets = [p for p in presets if p.get("id") != pid]
        save_presets(presets)
        return jsonify({"ok": True, "presets": presets})

    new_preset = {
        "id": body.get("id") or f"preset-{int(datetime.now().timestamp())}",
        "name": body.get("name") or "Kriteria Baru",
        "criteria": body.get("criteria") or {},
    }
    replaced = False
    for idx, p in enumerate(presets):
        if p.get("id") == new_preset["id"] or p.get("name", "").lower() == new_preset["name"].lower():
            presets[idx] = new_preset
            replaced = True
            break
    if not replaced:
        presets.append(new_preset)
    save_presets(presets)
    return jsonify({"ok": True, "presets": presets, "saved": new_preset})


@app.route("/api/scrape/status", methods=["GET"])
def api_scrape_status():
    if not STATUS_FILE.exists():
        return jsonify({"state": "idle", "message": "Siap mengambil data dari Glints.", "current": 0, "total": 0})
    try:
        data = json.loads(STATUS_FILE.read_text(encoding="utf-8"))
        return jsonify(data)
    except Exception:
        return jsonify({"state": "idle", "message": "Siap.", "current": 0, "total": 0})


@app.route("/api/scrape/start", methods=["POST"])
def api_scrape_start():
    global SCRAPER_THREAD
    if SCRAPER_THREAD and SCRAPER_THREAD.is_alive():
        return jsonify({"ok": False, "error": "Proses pengambilan data sedang berjalan."}), 400

    body = request.get_json(force=True) or {}
    job_url = (body.get("job_url") or "").strip()
    tabs = body.get("tabs") or ["Chat Dimulai"]
    if isinstance(tabs, str):
        tabs = [t.strip() for t in tabs.split(",") if t.strip()]
    limit = int(body.get("limit") or 0)
    skip_existing = bool(body.get("skip_existing", True))
    open_modal = bool(body.get("open_modal", True))

    def worker():
        importlib.reload(scraper)
        scraper.run_scraper(
            job_url=job_url,
            tabs=tabs,
            limit=limit,
            skip_existing=skip_existing,
            interactive_cli=False,
            open_modal=open_modal,
        )

    SCRAPER_THREAD = threading.Thread(target=worker, daemon=True)
    SCRAPER_THREAD.start()
    return jsonify({"ok": True, "message": "Browser sedang dibuka..."})


@app.route("/api/scrape/stop", methods=["POST"])
def api_scrape_stop():
    update_status("stopping", "Menghentikan proses setelah kandidat saat ini selesai...")
    return jsonify({"ok": True})


@app.route("/api/scrape/open_normal_browser", methods=["POST"])
def api_open_normal_browser():
    """
    Membuka Google Chrome / Microsoft Edge standar (TANPA kendali Playwright)
    dengan folder profil glints_browser_profile agar pengguna bisa login
    (termasuk Login dengan Google) secara normal. Setelah login selesai,
    pengguna menutup browser tersebut lalu menjalankan Mulai Ambil Data.
    """
    if SCRAPER_THREAD and SCRAPER_THREAD.is_alive():
        return jsonify({"ok": False, "error": "Hentikan proses ambil data terlebih dahulu sebelum membuka browser login."}), 400

    PROFILE_DIR.mkdir(parents=True, exist_ok=True)
    candidates_exe = [
        Path(os.environ.get("PROGRAMFILES", "C:\\Program Files")) / "Google/Chrome/Application/chrome.exe",
        Path(os.environ.get("PROGRAMFILES(X86)", "C:\\Program Files (x86)")) / "Google/Chrome/Application/chrome.exe",
        Path(os.environ.get("LOCALAPPDATA", "")) / "Google/Chrome/Application/chrome.exe",
        Path(os.environ.get("PROGRAMFILES(X86)", "C:\\Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe",
        Path(os.environ.get("PROGRAMFILES", "C:\\Program Files")) / "Microsoft/Edge/Application/msedge.exe",
    ]
    exe_path = next((str(p) for p in candidates_exe if p.exists()), None)
    if not exe_path:
        return jsonify({"ok": False, "error": "Tidak menemukan Google Chrome atau Microsoft Edge di komputer ini."}), 404

    subprocess.Popen([exe_path, f"--user-data-dir={PROFILE_DIR}", LOGIN_URL])
    update_status(
        "idle",
        "Browser biasa telah dibuka. Silakan Login ke Glints sampai masuk ke Dashboard, lalu TUTUP jendela browser tersebut dan klik 'Mulai Ambil Data'.",
    )
    return jsonify({"ok": True})


@app.route("/api/export/excel", methods=["POST"])
def api_export_excel():
    """
    Terima daftar kandidat yang sudah difilter & dipotong sesuai Top-N dari Web UI,
    lalu buat file Excel (.xlsx) rapi.
    """
    body = request.get_json(force=True) or {}
    rows = body.get("candidates") or []

    wb = Workbook()
    ws = wb.active
    ws.title = "Hasil Screening Glints"

    headers = [
        "Rank",
        "Skor (%)",
        "Status Rekomendasi",
        "Pilihan HR",
        "Catatan HR",
        "Nama Kandidat",
        "Usia",
        "Gender",
        "Ekspektasi Gaji",
        "Total Pengalaman",
        "Jarak (km)",
        "Lokasi / Domisili",
        "Pendidikan",
        "Skill & Kriteria",
        "Jawaban Pertanyaan HRD (Informasi Tambahan)",
        "Evaluasi Kriteria HR",
        "Tentang Saya",
        "Pengalaman Kerja Lengkap",
        "Sertifikat & Pelatihan",
        "Organisasi & Relawan",
        "Preferensi Kerja",
        "Tanggal Melamar",
        "Terakhir Aktif",
    ]
    ws.append(headers)

    header_fill = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True, size=10)
    thin_border = Border(
        left=Side(style="thin", color="D1D5DB"),
        right=Side(style="thin", color="D1D5DB"),
        top=Side(style="thin", color="D1D5DB"),
        bottom=Side(style="thin", color="D1D5DB"),
    )

    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    fill_green = PatternFill(start_color="DCFCE7", end_color="DCFCE7", fill_type="solid")
    fill_yellow = PatternFill(start_color="FEF9C3", end_color="FEF9C3", fill_type="solid")
    fill_red = PatternFill(start_color="FEE2E2", end_color="FEE2E2", fill_type="solid")

    for idx, c in enumerate(rows, start=1):
        score = c.get("score", 0)
        if score >= 75:
            status_label = "Sangat Direkomendasikan"
            score_fill = fill_green
        elif score >= 50:
            status_label = "Pertimbangan"
            score_fill = fill_yellow
        else:
            status_label = "Kurang Sesuai"
            score_fill = fill_red

        reasons = c.get("reasons") or []
        reasons_text = "\n".join(
            [f"{'✓' if r.get('passed') else '✗'} {r.get('text', '')}" for r in reasons]
        )

        row_values = [
            idx,
            score,
            status_label,
            "TERPILIH" if c.get("shortlisted") else "-",
            c.get("hr_note", ""),
            c.get("nama", ""),
            c.get("usia") or "",
            c.get("gender", ""),
            c.get("gaji_raw", ""),
            c.get("pengalaman_raw") or f"{c.get('pengalaman_tahun', 0)} thn",
            c.get("jarak_km") if c.get("jarak_km") is not None else "",
            c.get("lokasi", ""),
            c.get("pendidikan") or c.get("tabel_pendidikan", ""),
            c.get("skill_kriteria", ""),
            c.get("informasi_tambahan", ""),
            reasons_text,
            c.get("tentang_saya", ""),
            c.get("pengalaman_kerja") or c.get("tabel_pengalaman", ""),
            c.get("sertifikat", ""),
            c.get("organisasi", ""),
            c.get("preferensi_kerja", ""),
            c.get("tanggal_melamar", ""),
            c.get("terakhir_aktif", ""),
        ]
        ws.append(row_values)
        curr_row = ws.max_row

        for col_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=curr_row, column=col_idx)
            cell.border = thin_border
            cell.alignment = Alignment(vertical="top", wrap_text=True)

        ws.cell(row=curr_row, column=2).fill = score_fill
        ws.cell(row=curr_row, column=2).font = Font(bold=True)
        ws.cell(row=curr_row, column=3).fill = score_fill

    col_widths = [6, 10, 22, 14, 30, 22, 8, 12, 14, 18, 11, 24, 30, 32, 42, 38, 38, 42, 36, 28, 26, 15, 15]
    for i, w in enumerate(col_widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = "A2"

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    filename = f"Screening_Kandidat_Glints_{datetime.now().strftime('%Y%m%d_%H%M')}.xlsx"
    return send_file(
        buf,
        as_attachment=True,
        download_name=filename,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )


if __name__ == "__main__":
    load_presets()
    port = 5000
    print("=" * 65)
    print(f" Dashboard Screening Kandidat Glints aktif di: http://localhost:{port}")
    print("=" * 65)
    threading.Timer(1.2, lambda: webbrowser.open(f"http://localhost:{port}")).start()
    app.run(host="127.0.0.1", port=port, debug=False)
