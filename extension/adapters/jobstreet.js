(function () {
  const PANEL_ID = "cvr-jobstreet-panel";
  if (document.getElementById(PANEL_ID)) {
    document.getElementById(PANEL_ID).remove();
  }

  let isRunning = false;

  function sendMsg(payload) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(payload, (resp) => resolve(resp || {}));
      } catch (e) {
        resolve({ ok: false, error: String(e) });
      }
    });
  }

  const panel = document.createElement("div");
  panel.id = PANEL_ID;
  panel.style.cssText =
    "position:fixed;bottom:20px;right:20px;z-index:999999;background:#ffffff;color:#0f172a;padding:14px;border-radius:12px;box-shadow:0 12px 32px rgba(15,23,42,0.16);width:320px;font-family:Inter,-apple-system,sans-serif;border:1px solid #e2e8f0;";

  const header = document.createElement("div");
  header.style.cssText =
    "display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;";
  const titleEl = document.createElement("strong");
  titleEl.textContent = "CV Reviewer Clipper (JobStreet)";
  titleEl.style.cssText = "font-size:13px;color:#0f172a;";
  const minBtn = document.createElement("button");
  minBtn.textContent = "−";
  minBtn.style.cssText =
    "background:#f1f5f9;border:1px solid #cbd5e1;border-radius:6px;width:24px;height:24px;cursor:pointer;font-weight:700;";
  header.appendChild(titleEl);
  header.appendChild(minBtn);

  const bodyEl = document.createElement("div");
  const targetBoxEl = document.createElement("div");
  targetBoxEl.style.cssText =
    "font-size:11px;color:#18181b;background:#f4f4f5;border:1px solid #e4e4e7;padding:6px 9px;border-radius:8px;margin-bottom:8px;font-weight:600;";
  targetBoxEl.textContent = "Target Kotak: Memeriksa koneksi...";

  const statusEl = document.createElement("div");
  statusEl.style.cssText =
    "font-size:11px;color:#334155;background:#f8fafc;border:1px solid #e2e8f0;padding:8px 10px;border-radius:8px;margin-bottom:10px;line-height:1.4;";
  statusEl.textContent =
    "Buka halaman daftar pelamar JobStreet / SEEK Employer lalu klik tombol di bawah.";

  const startBtn = document.createElement("button");
  startBtn.textContent = "Kirim Pelamar Halaman Ini ke Web";
  startBtn.style.cssText =
    "width:100%;height:34px;border-radius:8px;border:none;background:#18181b;color:#fff;font-size:12px;font-weight:600;cursor:pointer;";

  bodyEl.appendChild(targetBoxEl);
  bodyEl.appendChild(statusEl);
  bodyEl.appendChild(startBtn);
  panel.appendChild(header);
  panel.appendChild(bodyEl);
  document.body.appendChild(panel);

  minBtn.onclick = () => {
    bodyEl.style.display = bodyEl.style.display === "none" ? "block" : "none";
  };

  sendMsg({ type: "CVR_GET_STATE" }).then((state) => {
    if (state.connected && state.jobId) {
      targetBoxEl.textContent = `Target Lowongan: ${state.jobTitle || state.jobId}`;
    } else {
      targetBoxEl.textContent =
        "Belum terhubung. Klik ikon CV Reviewer di kanan atas Chrome untuk masuk dengan akun HR Anda.";
    }
  });

  function extractCandidateCards() {
    const selectors = [
      "[data-testid*='candidate']",
      "[data-automation*='candidate']",
      "article",
      "tbody tr",
    ];
    let nodes = [];
    for (const sel of selectors) {
      const found = Array.from(document.querySelectorAll(sel)).filter((el) => {
        const txt = (el.innerText || "").trim();
        return txt.length > 25 && txt.length < 3500;
      });
      if (found.length > 0) {
        nodes = found;
        break;
      }
    }

    const candidates = [];
    const seen = new Set();
    for (const el of nodes) {
      const text = (el.innerText || "").trim();
      const lines = text
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (lines.length === 0) continue;

      const nama = lines[0].slice(0, 120);
      if (!nama || seen.has(nama.toLowerCase())) continue;
      seen.add(nama.toLowerCase());

      const emailMatch = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-z]{2,}/i);
      const phoneMatch = text.match(/(?:\+62|62|0)8[\d\s-]{7,14}/);
      const salaryMatch = text.match(/Rp\.?\s*[\d.,]+\s*(?:jt|juta|rb|ribu)?/i);
      const expLine =
        lines.find((l) => /pengalaman|experience|tahun|year/i.test(l)) || "";
      const eduLine =
        lines.find((l) =>
          /\b(S1|S2|D3|D4|SMA|SMK|Bachelor|Diploma|Universitas|Institut)\b/i.test(l)
        ) || "";
      const locLine =
        lines.find(
          (l) =>
            /,/.test(l) &&
            !/Rp|tahun|year|@/i.test(l) &&
            l.length <= 60 &&
            l !== nama
        ) || "";

      candidates.push({
        key: `${nama}|${new Date().toISOString().slice(0, 10)}|JobStreet`,
        nama,
        email: emailMatch ? emailMatch[0] : "",
        phone: phoneMatch ? phoneMatch[0] : "",
        lokasi: locLine,
        gaji_raw: salaryMatch ? salaryMatch[0].trim() : "",
        pengalaman_raw: expLine,
        pendidikan: eduLine,
        tabel_pendidikan: eduLine,
        pengalaman_kerja: text.slice(0, 2500),
        tabel_pengalaman: expLine,
        profil_lengkap_raw: text,
        tanggal_melamar: new Date().toISOString().slice(0, 10),
        terakhir_aktif: "JobStreet Employer",
      });
    }
    return candidates;
  }

  startBtn.onclick = async () => {
    if (isRunning) return;
    isRunning = true;
    startBtn.disabled = true;
    statusEl.textContent = "Membaca daftar pelamar di halaman JobStreet...";

    const candidates = extractCandidateCards();
    if (candidates.length === 0) {
      statusEl.textContent =
        "Tidak menemukan baris pelamar di halaman ini. Pastikan daftar pelamar sudah tampil.";
      isRunning = false;
      startBtn.disabled = false;
      return;
    }

    let totalSaved = 0;
    for (let i = 0; i < candidates.length; i += 25) {
      const slice = candidates.slice(i, i + 25);
      const res = await sendMsg({
        type: "CVR_PUSH_CANDIDATES",
        sourcePlatform: "jobstreet",
        candidates: slice,
      });
      if (!res.ok) {
        statusEl.textContent = `Gagal mengirim: ${res.error}`;
        isRunning = false;
        startBtn.disabled = false;
        return;
      }
      totalSaved += (res.inserted || 0) + (res.merged || 0);
    }

    statusEl.textContent = `Selesai! ${totalSaved} pelamar JobStreet dikirim ke CV Reviewer.`;
    isRunning = false;
    startBtn.disabled = false;
  };
})();
