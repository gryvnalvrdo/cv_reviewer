#!/usr/bin/env python3
"""
Glints Applicant Profile Scraper ("Profil Pelamar" Tab)
-------------------------------------------------------
Mengambil seluruh data ringkasan tabel + isi lengkap tab "Profil Pelamar"
(Tentang Saya, Pengalaman Kerja, Pendidikan, Skill & Kriteria, Preferensi Kerja,
Sertifikat, Pengalaman Organisasi & Relawan, dan Informasi Tambahan / Jawaban HRD)
TANPA mengklik "Terima CV" atau "Tolak" sehingga kuota CV akun Glints aman 100%.
"""

import argparse
import json
import os
import random
import re
import socket
import subprocess
import time
import urllib.request
from datetime import datetime
from pathlib import Path

from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

CANDIDATES_FILE = DATA_DIR / "candidates.json"
STATUS_FILE = DATA_DIR / "scrape_status.json"
PROFILE_DIR = BASE_DIR / "glints_browser_profile"

LOGIN_URL = "https://employers.glints.id/"
ROW_SELECTOR = "tbody tr"
DATE_RE = re.compile(
    r"([A-Z][a-z]{2}\s+\d{1,2},\s+\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})",
    re.I,
)
NEXT_RE = re.compile(r"^(next|selanjutnya|berikutnya|>|›)$", re.I)

SECTION_HEADERS = [
    "Tentang Saya",
    "Pengalaman Kerja",
    "Pendidikan",
    "Skill & Kriteria",
    "Preferensi Kerja",
    "Sertifikat",
    "Pengalaman Organisasi & Relawan",
    "Informasi Tambahan",
]


def update_status(state: str, message: str, current: int = 0, total: int = 0, job_title: str = ""):
    """Simpan status scraping secara real-time untuk ditampilkan di Web UI."""
    payload = {
        "state": state,  # idle | waiting_login | running | completed | error | stopped
        "message": message,
        "current": current,
        "total": total,
        "job_title": job_title,
        "updated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }
    try:
        STATUS_FILE.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    except Exception:
        pass


def should_stop() -> bool:
    """Cek apakah user menekan tombol Stop di Web UI."""
    if not STATUS_FILE.exists():
        return False
    try:
        data = json.loads(STATUS_FILE.read_text(encoding="utf-8"))
        return data.get("state") == "stopping"
    except Exception:
        return False


def load_candidates() -> list:
    if not CANDIDATES_FILE.exists():
        return []
    try:
        return json.loads(CANDIDATES_FILE.read_text(encoding="utf-8"))
    except Exception:
        return []


def save_candidates(candidates: list):
    CANDIDATES_FILE.write_text(
        json.dumps(candidates, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def parse_salary_rp(text: str) -> int:
    """
    Ubah teks gaji seperti 'Rp 4 Jt', 'Rp 4,5 jt', 'Rp 4.500.000' menjadi angka Rupiah (int).
    Return 0 jika tidak ditemukan.
    """
    if not text:
        return 0
    m_jt = re.search(r"Rp\.?\s*([\d.,]+)\s*(jt|juta)", text, re.I)
    if m_jt:
        val_str = m_jt.group(1).replace(",", ".")
        try:
            return int(float(val_str) * 1_000_000)
        except ValueError:
            pass
    m_rb = re.search(r"Rp\.?\s*([\d.,]+)\s*(rb|ribu)", text, re.I)
    if m_rb:
        val_str = m_rb.group(1).replace(",", ".")
        try:
            return int(float(val_str) * 1_000)
        except ValueError:
            pass
    m_raw = re.search(r"Rp\.?\s*([\d.]{6,})", text, re.I)
    if m_raw:
        digits = re.sub(r"\D", "", m_raw.group(1))
        if digits:
            return int(digits)
    return 0


def parse_experience_years(text: str) -> float:
    """
    Ubah teks seperti '2 tahun 2 bulan pengalaman' atau '5 bulan pengalaman'
    menjadi angka tahun desimal (contoh: 2.17).
    """
    if not text:
        return 0.0
    for m in re.finditer(
        r"(\d+)\s*(?:tahun|thn)(?:\s*(\d+)\s*(?:bulan|bln))?\s*(?:total\s*)?pengalaman",
        text,
        re.I,
    ):
        years = float(m.group(1))
        months = float(m.group(2)) if m.group(2) else 0.0
        return round(years + (months / 12.0), 2)

    m_only_mo = re.search(r"(\d+)\s*(?:bulan|bln)\s*(?:total\s*)?pengalaman", text, re.I)
    if m_only_mo:
        return round(float(m_only_mo.group(1)) / 12.0, 2)
    return 0.0


def parse_age_gender(text: str):
    """Ambil usia (int) dan gender (Perempuan / Laki-laki) dari teks baris/header."""
    age = 0
    gender = ""
    m_age = re.search(r"(\d{2})\s*tahun\s*[·•-]\s*(Perempuan|Laki-laki|Pria|Wanita)", text, re.I)
    if m_age:
        age = int(m_age.group(1))
        g = m_age.group(2).lower()
        gender = "Perempuan" if g in ("perempuan", "wanita") else "Laki-laki"
    else:
        m_age2 = re.search(r"\b([1-6]\d)\s*tahun\b", text, re.I)
        if m_age2:
            age = int(m_age2.group(1))
        if re.search(r"\b(Perempuan|Wanita)\b", text, re.I):
            gender = "Perempuan"
        elif re.search(r"\b(Laki-laki|Pria)\b", text, re.I):
            gender = "Laki-laki"
    return age, gender


def parse_distance_location(text: str):
    """
    Ambil jarak km (float) dan nama kota/lokasi dari teks seperti:
    '4.9km · Makassar, Sulawesi Selatan' atau 'Makassar, Sulawesi Selatan' (tanpa km).
    """
    distance_km = None
    location = ""
    m_dist = re.search(r"([\d.,]+)\s*km(?:\s*dari\s*lokasi\s*kerja)?\s*[·•-]\s*([^\n\r]+)", text, re.I)
    if m_dist:
        try:
            distance_km = float(m_dist.group(1).replace(",", "."))
        except ValueError:
            distance_km = None
        location = m_dist.group(2).strip()
        return distance_km, location

    for line in text.splitlines():
        line_s = line.strip()
        if not line_s:
            continue
        if "km" in line_s.lower() and ("·" in line_s or "•" in line_s):
            parts = re.split(r"[·•]", line_s, maxsplit=1)
            m_d = re.search(r"([\d.,]+)\s*km", parts[0], re.I)
            if m_d:
                try:
                    distance_km = float(m_d.group(1).replace(",", "."))
                except ValueError:
                    pass
            if len(parts) > 1:
                location = parts[1].strip()
            return distance_km, location

    # Fallback: baris yang memiliki format "Kota, Provinsi" (mengandung koma, bukan usia/pengalaman/Rp/relokasi)
    for line in text.splitlines():
        line_s = line.strip()
        if (
            "," in line_s
            and not re.search(r"\b(tahun|thn|bulan|bln|pengalaman|relokasi|Rp)\b", line_s, re.I)
            and len(line_s) <= 60
        ):
            location = line_s
            break

    return distance_km, location


def extract_row_summary(row, index: int) -> dict:
    """Ambil data ringkasan dari satu baris tabel pelamar Glints."""
    full_text = row.inner_text()
    cells = row.locator("td")
    cell_texts = [cells.nth(i).inner_text().strip() for i in range(cells.count())]

    name_info_text = ""
    for ct in cell_texts:
        if re.search(r"\d+\s*tahun", ct, re.I) or "pengalaman" in ct.lower():
            name_info_text = ct
            break
    if not name_info_text and len(cell_texts) > 1:
        name_info_text = cell_texts[1]

    lines = [ln.strip() for ln in name_info_text.splitlines() if ln.strip()]
    raw_name = ""
    salary_raw = ""
    for ln in lines:
        if re.match(r"^Rp\s*[\d.,]+", ln, re.I):
            salary_raw = ln
        elif not raw_name and not re.search(r"^\d+\s*tahun", ln, re.I):
            raw_name = ln

    if not salary_raw:
        m_sal = re.search(r"(Rp\.?\s*[\d.,]+\s*(?:jt|juta|rb|ribu)?)", full_text, re.I)
        if m_sal:
            salary_raw = m_sal.group(1).strip()

    age, gender = parse_age_gender(name_info_text or full_text)
    exp_years = parse_experience_years(name_info_text or full_text)
    distance_km, location = parse_distance_location(name_info_text or full_text)

    exp_raw = ""
    for ln in lines:
        if "pengalaman" in ln.lower():
            exp_raw = ln
            break

    table_work = ""
    table_edu = ""
    apply_date = ""
    last_active = ""

    m_date = DATE_RE.search(full_text)
    if m_date:
        apply_date = m_date.group(0).strip()

    for ct in cell_texts:
        if not ct or ct == name_info_text:
            continue
        if re.search(
            r"\b(S1|S2|S3|D1|D2|D3|D4|SMA|SMK)\s+di\s+bidang\b|\bUniversitas\b|\bInstitut\b|\bPoliteknik\b|\bSekolah\b|\bUIN\b",
            ct,
            re.I,
        ):
            if not table_edu:
                table_edu = ct
        elif re.search(r"\bAktif\b", ct, re.I) and len(ct.splitlines()) == 1:
            last_active = ct
        elif apply_date and ct == apply_date:
            continue
        elif not table_work and len(ct) > 5 and not DATE_RE.fullmatch(ct):
            table_work = ct

    return {
        "index": index,
        "nama": raw_name,
        "usia": age,
        "gender": gender,
        "gaji_raw": salary_raw,
        "gaji_rp": parse_salary_rp(salary_raw),
        "pengalaman_raw": exp_raw,
        "pengalaman_tahun": exp_years,
        "jarak_km": distance_km,
        "lokasi": location,
        "tabel_pengalaman": table_work,
        "tabel_pendidikan": table_edu,
        "tanggal_melamar": apply_date,
        "terakhir_aktif": last_active,
    }


def parse_modal_sections(modal_text: str) -> dict:
    """
    Pisahkan teks dari tab 'Profil Pelamar' ke dalam masing-masing bagian:
    Tentang Saya, Pengalaman Kerja, Pendidikan, Skill & Kriteria, Preferensi Kerja,
    Sertifikat, Pengalaman Organisasi & Relawan, Informasi Tambahan.
    """
    sections = {h: "" for h in SECTION_HEADERS}
    if not modal_text:
        return sections

    pattern = re.compile(
        r"(?:^|\n)\s*(" + "|".join(re.escape(h) for h in SECTION_HEADERS) + r")\s*(?:\n|$)",
        re.I,
    )
    matches = list(pattern.finditer(modal_text))
    if not matches:
        return sections

    for idx, match in enumerate(matches):
        raw_header = match.group(1).strip()
        canonical = next(
            (h for h in SECTION_HEADERS if h.lower() == raw_header.lower()),
            raw_header,
        )
        start_pos = match.end()
        end_pos = matches[idx + 1].start() if idx + 1 < len(matches) else len(modal_text)
        content = modal_text[start_pos:end_pos].strip()

        # Bersihkan footer tombol modal dan kalimat pengantar standar pada Informasi Tambahan
        content = re.sub(
            r"\n\s*(?:Belum Sesuai|Status:\s*Chat Dimulai|Chat Kandidat)\s*.*$",
            "",
            content,
            flags=re.I | re.S,
        ).strip()
        content = re.sub(
            r"^Jawaban ini berasal dari pelamar yang menjawab pertanyaan otomatis[^\n]*\n*",
            "",
            content,
            flags=re.I,
        ).strip()
        sections[canonical] = content

    return sections


def extract_profile_modal(page, row, candidate_name: str) -> dict:
    """
    Klik nama kandidat untuk membuka modal -> pastikan di tab 'Profil Pelamar'
    -> scroll modal & klik semua tombol 'Selengkapnya' -> ekstrak seluruh bagian profil -> tutup modal.
    """
    result = {
        "tentang_saya": "",
        "pengalaman_kerja": "",
        "pendidikan": "",
        "skill_kriteria": "",
        "skills_list": [],
        "preferensi_kerja": "",
        "sertifikat": "",
        "organisasi": "",
        "informasi_tambahan": "",
        "profil_lengkap_raw": "",
    }

    clicked = False
    if candidate_name:
        name_loc = row.get_by_text(candidate_name, exact=True)
        if name_loc.count() > 0:
            name_loc.first.click()
            clicked = True
    if not clicked:
        cells = row.locator("td")
        if cells.count() > 1:
            cells.nth(1).click()
        else:
            row.click()

    profil_tab = page.get_by_text("Profil Pelamar", exact=True).first
    try:
        profil_tab.wait_for(timeout=8000)
        profil_tab.click()
        page.wait_for_timeout(700)
    except PWTimeout:
        return result

    # Scroll di dalam modal ke bawah agar semua bagian (termasuk Informasi Tambahan di paling bawah) ter-render
    try:
        for _ in range(4):
            page.mouse.wheel(0, 1200)
            page.wait_for_timeout(250)
            more_btns = page.get_by_text("Selengkapnya", exact=True)
            for i in range(min(more_btns.count(), 15)):
                try:
                    btn = more_btns.nth(i)
                    if btn.is_visible():
                        btn.click(timeout=1000)
                        page.wait_for_timeout(120)
                except Exception:
                    pass
    except Exception:
        pass

    modal_text = ""
    try:
        dialog = page.locator(
            "[role='dialog'], [class*='Modal'], [class*='Drawer'], [class*='modal'], [class*='drawer']"
        ).filter(has_text="Profil Pelamar")
        if dialog.count() > 0:
            modal_text = dialog.last.inner_text()
        else:
            container = profil_tab.locator(
                "xpath=ancestor::div[contains(., 'Profil Pelamar') and (contains(., 'Pendidikan') or contains(., 'Pengalaman') or contains(., 'Skill') or contains(., 'Informasi Tambahan'))][1]"
            )
            if container.count() > 0:
                modal_text = container.first.inner_text()
            else:
                modal_text = page.locator("body").inner_text()
    except Exception:
        try:
            modal_text = page.locator("body").inner_text()
        except Exception:
            modal_text = ""

    sections = parse_modal_sections(modal_text)

    skill_text = sections.get("Skill & Kriteria", "")
    skills_list = []
    if skill_text:
        raw_tokens = re.split(r"[\n\r•·,|]+", skill_text)
        for tok in raw_tokens:
            t = tok.strip()
            if t and t.lower() not in [s.lower() for s in skills_list]:
                skills_list.append(t)

    result.update(
        {
            "tentang_saya": sections.get("Tentang Saya", ""),
            "pengalaman_kerja": sections.get("Pengalaman Kerja", ""),
            "pendidikan": sections.get("Pendidikan", ""),
            "skill_kriteria": ", ".join(skills_list) if skills_list else skill_text,
            "skills_list": skills_list,
            "preferensi_kerja": sections.get("Preferensi Kerja", ""),
            "sertifikat": sections.get("Sertifikat", ""),
            "organisasi": sections.get("Pengalaman Organisasi & Relawan", ""),
            "informasi_tambahan": sections.get("Informasi Tambahan", ""),
            "profil_lengkap_raw": modal_text.strip(),
        }
    )

    # Tutup modal dengan Escape
    for _ in range(2):
        page.keyboard.press("Escape")
        page.wait_for_timeout(350)

    return result


def select_tab(page, tab_name: str):
    """Klik tab tahapan pelamar (misal: 'Chat Dimulai')."""
    if not tab_name:
        return
    try:
        loc = page.get_by_text(re.compile(rf"^\s*{re.escape(tab_name)}", re.I)).first
        if loc.count() > 0:
            loc.click()
            page.wait_for_load_state("networkidle", timeout=10000)
            page.wait_for_timeout(1000)
    except Exception:
        pass


def get_pagination_info(page) -> tuple:
    """
    Baca teks informasi halaman seperti '1 - 25 dari 224' atau '26 - 50 dari 224'.
    Return (start_idx, end_idx, total_items). Jika tidak ditemukan, return (0, 0, 0).
    """
    try:
        body_text = page.locator("body").inner_text()
        m = re.search(r"(\d+)\s*-\s*(\d+)\s*(?:dari|of)\s*(\d+)", body_text, re.I)
        if m:
            return int(m.group(1)), int(m.group(2)), int(m.group(3))
    except Exception:
        pass
    return 0, 0, 0


def click_pagination_page(page, target_page_num: int) -> bool:
    """
    Klik nomor halaman tertentu (misal '1', '2', '3') atau tombol panah '>' di komponen
    pagination Glints (< 1 2 3 4 5 ... 9 >).
    Return True jika berhasil berpindah halaman.
    """
    try:
        page.mouse.wheel(0, 15000)
        page.wait_for_timeout(500)

        first_row_before = ""
        if page.locator(ROW_SELECTOR).count() > 0:
            first_row_before = page.locator(ROW_SELECTOR).first.inner_text().strip()
        start_before, end_before, total_before = get_pagination_info(page)

        # Jika kita ingin ke halaman berikutnya dan sudah berada di item terakhir (misal 224 dari 224), berhenti
        if target_page_num > 1 and total_before > 0 and end_before >= total_before:
            return False

        clicked = page.evaluate(
            """(targetNum) => {
                const targetStr = String(targetNum);
                const prevStr = String(targetNum - 1);

                // 1. Cari semua elemen pendek yang teksnya berupa angka halaman (1, 2, 3...)
                const candidates = Array.from(document.querySelectorAll('button, a, li, span, div')).filter(el => {
                    if (el.children.length > 0) return false;
                    const txt = (el.innerText || '').trim();
                    if (txt !== targetStr) return false;
                    const rect = el.getBoundingClientRect();
                    return rect.width > 8 && rect.height > 8 && rect.width < 80 && rect.height < 80;
                });

                // Pilih elemen nomor halaman yang berada di bagian bawah tabel (dekat pagination)
                if (candidates.length > 0) {
                    const targetEl = candidates[candidates.length - 1];
                    const clickable = targetEl.closest('button, a, li') || targetEl;
                    clickable.click();
                    return 'number_clicked';
                }

                // 2. Jika nomor target tidak terlihat langsung (misal tertutup '...'), klik tombol '>' di sebelah kanan
                if (targetNum > 1) {
                    const prevEls = Array.from(document.querySelectorAll('button, a, li, span, div')).filter(el => {
                        if (el.children.length > 0) return false;
                        const txt = (el.innerText || '').trim();
                        const rect = el.getBoundingClientRect();
                        return txt === prevStr && rect.width > 8 && rect.width < 80;
                    });
                    if (prevEls.length > 0) {
                        const prevEl = prevEls[prevEls.length - 1];
                        const container = prevEl.closest('ul, nav, div');
                        if (container) {
                            const buttons = Array.from(container.querySelectorAll('button, a, li'));
                            if (buttons.length > 0) {
                                const lastBtn = buttons[buttons.length - 1];
                                if (!lastBtn.disabled && lastBtn.getAttribute('aria-disabled') !== 'true') {
                                    lastBtn.click();
                                    return 'next_arrow_clicked';
                                }
                            }
                        }
                    }
                }
                return null;
            }""",
            target_page_num,
        )

        if not clicked and target_page_num > 1:
            nxt = page.get_by_role("button", name=NEXT_RE).or_(page.get_by_role("link", name=NEXT_RE)).first
            if nxt.count() > 0 and nxt.is_enabled():
                nxt.click()
                clicked = "role_next"

        if not clicked:
            return False

        # Tunggu sampai isi tabel berubah ke halaman baru (maksimal 10 detik)
        for _ in range(20):
            page.wait_for_timeout(500)
            start_now, end_now, _ = get_pagination_info(page)
            if start_before and start_now and start_now != start_before:
                page.wait_for_timeout(600)
                return True
            if page.locator(ROW_SELECTOR).count() > 0:
                first_row_now = page.locator(ROW_SELECTOR).first.inner_text().strip()
                if first_row_now and first_row_now != first_row_before:
                    page.wait_for_timeout(600)
                    return True

        return False
    except Exception:
        return False


def scroll_load_rows(page):
    """Scroll tabel agar semua baris pada halaman tersebut termuat."""
    last = -1
    for _ in range(25):
        page.mouse.wheel(0, 4000)
        page.wait_for_timeout(500)
        count = page.locator(ROW_SELECTOR).count()
        if count == last and count > 0:
            break
        last = count
    page.mouse.wheel(0, -100000)
    page.wait_for_timeout(400)


CDP_PORT = 9333


def is_cdp_ready(port: int) -> bool:
    """Pastikan port benar-benar merespons endpoint DevTools /json/version (200 OK)."""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/json/version", timeout=1.0) as resp:
            return resp.status == 200
    except Exception:
        return False


def find_browser_exe() -> str:
    candidates_exe = [
        Path(os.environ.get("PROGRAMFILES", "C:\\Program Files")) / "Google/Chrome/Application/chrome.exe",
        Path(os.environ.get("PROGRAMFILES(X86)", "C:\\Program Files (x86)")) / "Google/Chrome/Application/chrome.exe",
        Path(os.environ.get("LOCALAPPDATA", "")) / "Google/Chrome/Application/chrome.exe",
        Path(os.environ.get("PROGRAMFILES(X86)", "C:\\Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe",
        Path(os.environ.get("PROGRAMFILES", "C:\\Program Files")) / "Microsoft/Edge/Application/msedge.exe",
    ]
    for p in candidates_exe:
        if p.exists():
            return str(p)
    raise RuntimeError("Tidak menemukan Google Chrome atau Microsoft Edge di komputer ini.")


def launch_browser_context(playwright, start_url: str = LOGIN_URL):
    """
    Membuka Google Chrome standar Windows (bukan mode automation Playwright)
    agar login Google/Glints berjalan normal tanpa diblokir Google, lalu
    Playwright terhubung lewat port debugging lokal (CDP 9333).
    """
    PROFILE_DIR.mkdir(parents=True, exist_ok=True)
    if not is_cdp_ready(CDP_PORT):
        exe_path = find_browser_exe()
        subprocess.Popen(
            [
                exe_path,
                f"--remote-debugging-port={CDP_PORT}",
                f"--user-data-dir={PROFILE_DIR}",
                "--no-first-run",
                "--no-default-browser-check",
                start_url,
            ]
        )
        for _ in range(30):
            if is_cdp_ready(CDP_PORT):
                break
            time.sleep(0.5)

    browser = playwright.chromium.connect_over_cdp(f"http://127.0.0.1:{CDP_PORT}")
    context = browser.contexts[0] if browser.contexts else browser.new_context()
    return browser, context


def run_scraper(
    job_url: str,
    tabs: list = None,
    limit: int = 0,
    skip_existing: bool = True,
    interactive_cli: bool = False,
    open_modal: bool = True,
):
    """
    Fungsi utama scraping yang dipanggil dari Web UI atau CLI.
    Catatan: Browser otomasi menggunakan profil khusus (glints_browser_profile).
    Jika baru pertama kali dijalankan, HR cukup login 1x di jendela yang terbuka,
    lalu sistem otomatis mengarahkan kembali ke link lowongan yang dimasukkan.
    """
    if not tabs:
        tabs = ["Chat Dimulai"]

    existing_candidates = load_candidates()
    by_key = {c.get("key"): c for c in existing_candidates if c.get("key")}

    update_status(
        "waiting_login",
        "Membuka browser... Jika belum login di jendela browser yang muncul, silakan login terlebih dahulu (cukup 1 kali saja).",
        current=0,
        total=0,
    )

    with sync_playwright() as p:
        browser = None
        try:
            target_url = job_url.strip() if (job_url and job_url.strip().startswith("http")) else LOGIN_URL
            browser, context = launch_browser_context(p, start_url=target_url)
            page = context.pages[0] if context.pages else context.new_page()

            if page.url == "about:blank" or (job_url and job_url.startswith("http") and job_url not in page.url):
                try:
                    page.goto(target_url, timeout=60000)
                except Exception:
                    pass

            if interactive_cli:
                input("Silakan login ke Glints di browser yang terbuka, masuk ke halaman pelamar, lalu tekan Enter di sini...")
                if job_url and page.url != job_url:
                    page.goto(job_url, timeout=60000)
            else:
                waited = 0
                while waited < 300:
                    if should_stop():
                        update_status("stopped", "Proses dihentikan oleh pengguna.")
                        return

                    # Cek apakah tabel kandidat sudah tampil di salah satu tab yang terbuka
                    for pg in context.pages:
                        try:
                            if pg.locator(ROW_SELECTOR).count() > 0 or pg.get_by_text("Nama & Info").count() > 0:
                                page = pg
                                break
                        except Exception:
                            pass

                    if page.locator(ROW_SELECTOR).count() > 0 or page.get_by_text("Nama & Info").count() > 0:
                        break

                    # Jika user sudah berhasil login (ada menu Dashboard / PASANG LOKER) tapi belum berada di halaman lowongan,
                    # arahkan ke job_url!
                    try:
                        body_txt = page.locator("body").inner_text()
                        is_logged_in = ("PASANG LOKER" in body_txt) or ("Kelola Kandidat" in body_txt) or ("manage-candidates" in page.url)
                        if is_logged_in and job_url and job_url.startswith("http") and "manage-candidates" not in page.url:
                            update_status("waiting_login", "Login berhasil! Membuka halaman daftar pelamar lowongan Anda...")
                            page.goto(job_url, timeout=60000)
                    except Exception:
                        pass

                    page.wait_for_timeout(1500)
                    waited += 1.5

            page.wait_for_timeout(1500)
            job_title = page.title() or "Lowongan Glints"
            total_scraped_session = 0
            had_error = False

            for tab in tabs:
                if should_stop():
                    break
                update_status("running", f"Membuka tab '{tab}'...", current=total_scraped_session, job_title=job_title)
                select_tab(page, tab)

                # Jika saat mulai posisi tabel sedang di halaman 2+, kembali ke halaman 1 dulu agar semua terambil
                start_idx, _, total_all = get_pagination_info(page)
                if start_idx > 1:
                    click_pagination_page(page, 1)

                page_num = 1
                while True:
                    if should_stop():
                        break
                    scroll_load_rows(page)
                    rows = page.locator(ROW_SELECTOR)
                    n_rows = rows.count()
                    _, _, total_all = get_pagination_info(page)

                    if n_rows == 0:
                        had_error = True
                        update_status(
                            "error",
                            f"Tidak menemukan daftar pelamar di tab '{tab}'. Pastikan halaman daftar pelamar sudah terbuka di browser.",
                            current=total_scraped_session,
                            job_title=job_title,
                        )
                        break

                    for i in range(n_rows):
                        if should_stop():
                            break
                        if limit and total_scraped_session >= limit:
                            break

                        row = rows.nth(i)
                        try:
                            summary = extract_row_summary(row, i + 1)
                        except Exception:
                            continue

                        raw_name = summary.get("nama", "").strip()
                        if not raw_name:
                            continue

                        key = f"{raw_name}|{summary.get('tanggal_melamar', '')}|{tab}"
                        if skip_existing and key in by_key and (not open_modal or by_key[key].get("profil_lengkap_raw")):
                            update_status(
                                "running",
                                f"Melewati {raw_name} (Hal {page_num} - sudah tersimpan)...",
                                current=len(by_key),
                                total=limit or total_all or n_rows,
                                job_title=job_title,
                            )
                            continue

                        total_scraped_session += 1
                        if open_modal:
                            update_status(
                                "running",
                                f"Mengambil Profil [{i + 1}/{n_rows} di Hal {page_num} - Total {len(by_key) + 1}/{total_all or '?'}]: {raw_name}",
                                current=len(by_key) + 1,
                                total=limit or total_all or n_rows,
                                job_title=job_title,
                            )
                            try:
                                detail = extract_profile_modal(page, row, raw_name)
                            except Exception as e:
                                detail = {"error": str(e)}
                                for _ in range(2):
                                    page.keyboard.press("Escape")
                        else:
                            update_status(
                                "running",
                                f"Mengambil Ringkasan Tabel [{i + 1}/{n_rows} di Hal {page_num}]: {raw_name}",
                                current=len(by_key) + 1,
                                total=limit or total_all or n_rows,
                                job_title=job_title,
                            )
                            detail = {
                                "tentang_saya": "",
                                "pengalaman_kerja": summary.get("tabel_pengalaman", ""),
                                "pendidikan": summary.get("tabel_pendidikan", ""),
                                "skill_kriteria": "",
                                "skills_list": [],
                                "preferensi_kerja": "",
                                "sertifikat": "",
                                "organisasi": "",
                                "informasi_tambahan": "",
                                "profil_lengkap_raw": "",
                            }

                        record = {
                            "key": key,
                            "tab": tab,
                            "job_title": job_title,
                            "scraped_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                            **summary,
                            **detail,
                        }
                        by_key[key] = record
                        save_candidates(list(by_key.values()))

                        time.sleep(random.uniform(1.0, 1.8))

                    if limit and total_scraped_session >= limit:
                        break

                    # Pindah ke halaman berikutnya (1 -> 2 -> 3 ... -> 9)
                    next_page = page_num + 1
                    update_status(
                        "running",
                        f"Pindah ke halaman {next_page}...",
                        current=len(by_key),
                        total=limit or total_all or len(by_key),
                        job_title=job_title,
                    )
                    if not click_pagination_page(page, next_page):
                        break
                    page_num = next_page

            final_count = len(by_key)
            if should_stop():
                update_status(
                    "stopped",
                    f"Dihentikan. Total {final_count} profil kandidat tersimpan di komputer Anda.",
                    current=total_scraped_session,
                    total=final_count,
                    job_title=job_title,
                )
            elif not had_error:
                update_status(
                    "completed",
                    f"Selesai! Berhasil mengambil {total_scraped_session} profil baru (Total tersimpan: {final_count} kandidat).",
                    current=total_scraped_session,
                    total=final_count,
                    job_title=job_title,
                )
        except Exception as exc:
            update_status("error", f"Terjadi kendala saat scraping: {exc}")
        finally:
            # Jangan menutup jendela Chrome agar sesi login tetap terbuka dan bisa dipantau user
            pass


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Scraper Tab Profil Pelamar Glints (Aman Kuota CV)")
    ap.add_argument("job_url", nargs="?", default="", help="URL halaman daftar pelamar Glints")
    ap.add_argument("--tab", nargs="+", default=["Chat Dimulai"], help="Nama tab yang ingin diambil")
    ap.add_argument("--limit", type=int, default=0, help="Batasi jumlah kandidat (0 = semua)")
    ap.add_argument("--force", action="store_true", help="Ambil ulang kandidat walaupun sudah pernah disimpan")
    args = ap.parse_args()

    run_scraper(
        job_url=args.job_url,
        tabs=args.tab,
        limit=args.limit,
        skip_existing=not args.force,
        interactive_cli=True,
    )
