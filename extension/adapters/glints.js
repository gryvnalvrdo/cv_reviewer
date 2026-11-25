(function () {
  const PANEL_ID = "cvr-glints-panel";
  if (document.getElementById(PANEL_ID)) {
    document.getElementById(PANEL_ID).remove();
  }

  let isRunning = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  titleEl.textContent = "CV Reviewer Clipper (Glints)";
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
  statusEl.textContent = "Siap mengambil daftar pelamar dari halaman ini.";

  const controlsRow = document.createElement("div");
  controlsRow.style.cssText =
    "display:flex;gap:8px;align-items:center;margin-bottom:8px;font-size:11px;";
  const modeSel = document.createElement("select");
  modeSel.style.cssText =
    "flex:1;height:30px;border-radius:6px;border:1px solid #cbd5e1;padding:0 6px;font-size:11px;";
  const optModal = document.createElement("option");
  optModal.value = "modal";
  optModal.textContent = "Detail Lengkap (Profil Pelamar)";
  const optTable = document.createElement("option");
  optTable.value = "table";
  optTable.textContent = "Cepat (Tabel Depan)";
  modeSel.appendChild(optModal);
  modeSel.appendChild(optTable);

  const limitInput = document.createElement("input");
  limitInput.type = "number";
  limitInput.min = "0";
  limitInput.value = "0";
  limitInput.title = "Batas jumlah (0 = Semua)";
  limitInput.style.cssText =
    "width:64px;height:30px;border-radius:6px;border:1px solid #cbd5e1;padding:0 6px;font-size:11px;";
  controlsRow.appendChild(modeSel);
  controlsRow.appendChild(limitInput);

  const skipLabel = document.createElement("label");
  skipLabel.style.cssText =
    "display:flex;align-items:center;gap:6px;font-size:11px;color:#475569;margin-bottom:10px;cursor:pointer;";
  const skipCheck = document.createElement("input");
  skipCheck.type = "checkbox";
  skipCheck.checked = true;
  const skipTxt = document.createElement("span");
  skipTxt.textContent = "Lewati pelamar yang sudah pernah dikirim";
  skipLabel.appendChild(skipCheck);
  skipLabel.appendChild(skipTxt);

  const startBtn = document.createElement("button");
  startBtn.textContent = "Mulai Ambil & Kirim ke Web";
  startBtn.style.cssText =
    "width:100%;height:34px;border-radius:8px;border:none;background:#18181b;color:#fff;font-size:12px;font-weight:600;cursor:pointer;";

  const stopBtn = document.createElement("button");
  stopBtn.textContent = "Hentikan";
  stopBtn.style.cssText =
    "display:none;width:100%;height:34px;border-radius:8px;border:none;background:#e11d48;color:#fff;font-size:12px;font-weight:600;cursor:pointer;";

  bodyEl.appendChild(targetBoxEl);
  bodyEl.appendChild(statusEl);
  bodyEl.appendChild(controlsRow);
  bodyEl.appendChild(skipLabel);
  bodyEl.appendChild(startBtn);
  bodyEl.appendChild(stopBtn);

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

  stopBtn.onclick = () => {
    isRunning = false;
    statusEl.textContent = "Menghentikan setelah kandidat saat ini selesai...";
  };

  function parseSalaryRp(text) {
    if (!text) return 0;
    const mJt = text.match(/Rp\.?\s*([\d.,]+)\s*(jt|juta)/i);
    if (mJt) return Math.round(parseFloat(mJt[1].replace(",", ".")) * 1000000) || 0;
    const mRb = text.match(/Rp\.?\s*([\d.,]+)\s*(rb|ribu)/i);
    if (mRb) return Math.round(parseFloat(mRb[1].replace(",", ".")) * 1000) || 0;
    return 0;
  }

  function parseExpYears(text) {
    if (!text) return 0;
    const m = text.match(/(\d+)\s*(?:tahun|thn)(?:\s*(\d+)\s*(?:bulan|bln))?\s*(?:total\s*)?pengalaman/i);
    if (m) return Math.round((parseFloat(m[1]) + parseFloat(m[2] || 0) / 12) * 100) / 100;
    const mMo = text.match(/(\d+)\s*(?:bulan|bln)\s*(?:total\s*)?pengalaman/i);
    if (mMo) return Math.round((parseFloat(mMo[1]) / 12) * 100) / 100;
    return 0;
  }

  function parseDistanceLocation(nameInfo) {
    let jarakKm = null;
    let lokasi = "";
    const mDist = nameInfo.match(/([\d.,]+)\s*km(?:\s*dari\s*lokasi\s*kerja)?\s*[·•-]\s*([^\n\r]+)/i);
    if (mDist) {
      jarakKm = parseFloat(mDist[1].replace(",", "."));
      lokasi = mDist[2].trim();
      return { jarakKm, lokasi };
    }
    const lines = nameInfo.split("\n").map((s) => s.trim()).filter(Boolean);
    for (const ln of lines) {
      if (ln.includes(",") && !/(tahun|thn|bulan|bln|pengalaman|relokasi|Rp)/i.test(ln) && ln.length <= 60) {
        lokasi = ln;
        break;
      }
    }
    return { jarakKm, lokasi };
  }

  function parseSections(modalText) {
    const headers = [
      "Tentang Saya",
      "Pengalaman Kerja",
      "Pendidikan",
      "Skill & Kriteria",
      "Preferensi Kerja",
      "Sertifikat",
      "Pengalaman Organisasi & Relawan",
      "Informasi Tambahan",
    ];
    const res = {};
    headers.forEach((h) => (res[h] = ""));
    if (!modalText) return res;
    const re = new RegExp(
      "(?:^|\\n)\\s*(" + headers.map((h) => h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")\\s*(?:\\n|$)",
      "gi"
    );
    const matches = [];
    let m;
    while ((m = re.exec(modalText)) !== null) {
      matches.push({ header: m[1].trim(), start: m.index, end: re.lastIndex });
    }
    for (let i = 0; i < matches.length; i++) {
      const canonical =
        headers.find((h) => h.toLowerCase() === matches[i].header.toLowerCase()) || matches[i].header;
      const nextStart = i + 1 < matches.length ? matches[i + 1].start : modalText.length;
      let content = modalText.slice(matches[i].end, nextStart).trim();
      content = content.replace(/\n\s*(?:Belum Sesuai|Status:\s*Chat Dimulai|Chat Kandidat)[\s\S]*$/i, "").trim();
      content = content.replace(/^Jawaban ini berasal dari pelamar yang menjawab pertanyaan otomatis[^\n]*\n*/i, "").trim();
      res[canonical] = content;
    }
    return res;
  }

  function getPaginationInfo() {
    const m = document.body.innerText.match(/(\d+)\s*-\s*(\d+)\s*(?:dari|of)\s*(\d+)/i);
    if (m) return { start: parseInt(m[1], 10), end: parseInt(m[2], 10), total: parseInt(m[3], 10) };
    return { start: 0, end: 0, total: 0 };
  }

  async function scrollAllRowsInCurrentPage() {
    let lastCount = 0;
    let same = 0;
    for (let step = 0; step < 15; step++) {
      const rows = document.querySelectorAll("tbody tr");
      if (rows.length === 0) break;
      rows[rows.length - 1].scrollIntoView({ behavior: "instant", block: "end" });
      window.scrollBy(0, 600);
      await sleep(350);
      const count = document.querySelectorAll("tbody tr").length;
      if (count === lastCount) {
        same++;
        if (same >= 2) break;
      } else {
        same = 0;
        lastCount = count;
      }
    }
  }

  async function goToPage(targetPageNum) {
    await scrollAllRowsInCurrentPage();
    const infoBefore = getPaginationInfo();
    if (targetPageNum > 1 && infoBefore.total > 0 && infoBefore.end >= infoBefore.total) {
      return false;
    }
    const firstRowBefore = document.querySelector("tbody tr")?.innerText.trim() || "";
    const targetStr = String(targetPageNum);
    const numEls = Array.from(document.querySelectorAll("button, a, li, span, div")).filter((el) => {
      if (el.children.length > 0) return false;
      if ((el.innerText || "").trim() !== targetStr) return false;
      const r = el.getBoundingClientRect();
      return r.width > 6 && r.width < 90 && r.height > 6 && r.height < 90;
    });
    if (numEls.length === 0) return false;
    const el = numEls[numEls.length - 1];
    (el.closest("button, a, li") || el).click();

    for (let k = 0; k < 25; k++) {
      await sleep(500);
      const infoNow = getPaginationInfo();
      const firstRowNow = document.querySelector("tbody tr")?.innerText.trim() || "";
      if ((infoBefore.start && infoNow.start !== infoBefore.start) || (firstRowNow && firstRowNow !== firstRowBefore)) {
        await sleep(600);
        return true;
      }
    }
    return false;
  }

  startBtn.onclick = async () => {
    if (isRunning) return;
    const state = await sendMsg({ type: "CVR_GET_STATE" });
    if (!state.connected || !state.jobId) {
      statusEl.textContent =
        "Belum terhubung. Klik ikon CV Reviewer di kanan atas Chrome untuk masuk dengan akun HR Anda.";
      return;
    }

    isRunning = true;
    startBtn.style.display = "none";
    stopBtn.style.display = "block";

    const limit = parseInt(limitInput.value || "0", 10);
    const openModal = modeSel.value === "modal";
    const skipExisting = skipCheck.checked;
    const doneKeys = new Set(state.cachedKeys || []);

    let pageNum = 1;
    const initInfo = getPaginationInfo();
    if (initInfo.start > 1) pageNum = Math.floor((initInfo.start - 1) / 25) + 1;

    let batch = [];
    let totalSent = 0;
    let totalSession = 0;

    async function flushBatch() {
      if (batch.length === 0) return;
      const payload = batch.splice(0, batch.length);
      const res = await sendMsg({
        type: "CVR_PUSH_CANDIDATES",
        sourcePlatform: "glints",
        candidates: payload,
      });
      if (!res.ok) {
        statusEl.textContent = `Gagal kirim: ${res.error}`;
        isRunning = false;
      } else {
        totalSent += (res.inserted || 0) + (res.merged || 0);
      }
    }

    while (isRunning) {
      await scrollAllRowsInCurrentPage();
      const pInfo = getPaginationInfo();
      let i = 0;

      while (isRunning) {
        const rows = document.querySelectorAll("tbody tr");
        if (i >= rows.length) break;
        if (limit > 0 && totalSession >= limit) {
          isRunning = false;
          break;
        }

        const row = rows[i++];
        row.scrollIntoView({ behavior: "instant", block: "center" });
        await sleep(180);

        const cells = Array.from(row.querySelectorAll("td")).map((td) => td.innerText.trim());
        const fullRowText = row.innerText;
        const nameInfo = cells.find((c) => /\d+\s*tahun/i.test(c) || /pengalaman/i.test(c)) || cells[1] || "";
        const lines = nameInfo.split("\n").map((s) => s.trim()).filter(Boolean);

        let nama = "";
        let gajiRaw = "";
        for (const ln of lines) {
          if (/^Rp[\s\u00a0]*[\d.,]+/i.test(ln)) gajiRaw = ln.replace(/[\s\u00a0]+/g, " ").trim();
          else if (!nama && !/^\d+\s*tahun/i.test(ln)) nama = ln;
        }
        if (!nama) continue;

        const mDate = fullRowText.match(/([A-Z][a-z]{2}\s+\d{1,2},\s+\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/);
        const tanggalMelamar = mDate ? mDate[0] : "";
        const key = `${nama}|${tanggalMelamar}|Glints`;

        if (skipExisting && doneKeys.has(`${state.jobId}:${key}`)) {
          statusEl.textContent = `Melewati ${nama} (Hal ${pageNum} - sudah dikirim)...`;
          continue;
        }

        let usia = 0;
        let gender = "";
        const mAge = nameInfo.match(/(\d{2})\s*tahun\s*[·•-]\s*(Perempuan|Laki-laki|Pria|Wanita)/i);
        if (mAge) {
          usia = parseInt(mAge[1], 10);
          gender = /perempuan|wanita/i.test(mAge[2]) ? "Perempuan" : "Laki-laki";
        }

        const { jarakKm, lokasi } = parseDistanceLocation(nameInfo);
        const expRaw = lines.find((l) => /pengalaman/i.test(l)) || "";
        const terakhirAktif = cells.find((c) => /Aktif/i.test(c) && !c.includes("\n")) || "";
        const tabelPendidikan =
          cells.find((c) => /(S1|S2|D3|D4|SMA|SMK)\s+di\s+bidang|Universitas|Institut|Politeknik|STIE|UIN/i.test(c)) || "";
        const tabelPengalaman =
          cells.find(
            (c) =>
              c !== nameInfo &&
              c !== tabelPendidikan &&
              c !== tanggalMelamar &&
              c !== terakhirAktif &&
              c.length > 5
          ) || "";

        totalSession++;
        statusEl.textContent = `Mengambil [Hal ${pageNum} - ${totalSession}/${pInfo.total || "?"}]: ${nama}`;

        let secs = {};
        let skillsList = [];
        let modalText = "";

        if (openModal) {
          const nameEl = Array.from(row.querySelectorAll("td *")).find(
            (el) => el.children.length === 0 && el.innerText && el.innerText.trim() === nama
          );
          if (nameEl) nameEl.click();
          else if (row.querySelectorAll("td")[1]) row.querySelectorAll("td")[1].click();
          await sleep(800);

          const profilTab = Array.from(document.querySelectorAll("div, button, span, a")).find(
            (el) => el.children.length === 0 && el.innerText && el.innerText.trim() === "Profil Pelamar"
          );
          if (profilTab) {
            profilTab.click();
            await sleep(400);
          }

          const moreBtns = Array.from(document.querySelectorAll("button, span, a, div")).filter(
            (el) => el.children.length === 0 && el.innerText && el.innerText.trim() === "Selengkapnya"
          );
          for (const btn of moreBtns) {
            try {
              btn.click();
              await sleep(90);
            } catch {}
          }

          const dialogs = Array.from(
            document.querySelectorAll('[role="dialog"], [class*="Modal"], [class*="Drawer"], [class*="modal"], [class*="drawer"]')
          ).filter((el) => el.innerText && el.innerText.includes("Profil Pelamar"));
          if (dialogs.length > 0) {
            const dlg = dialogs[dialogs.length - 1];
            dlg.scrollTop = dlg.scrollHeight;
            await sleep(220);
            modalText = dlg.innerText;
          }

          secs = parseSections(modalText);
          skillsList = (secs["Skill & Kriteria"] || "")
            .split(/[\n\r]+/)
            .map((s) => s.trim())
            .filter(Boolean);

          document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true }));
          const closeBtn = Array.from(
            document.querySelectorAll('[role="dialog"] button, [class*="Modal"] button, [class*="modal"] button')
          ).find((b) => ["×", "X"].includes(b.innerText.trim()) || b.getAttribute("aria-label") === "Close");
          if (closeBtn) closeBtn.click();
          await sleep(500);
        }

        batch.push({
          key,
          nama,
          usia,
          gender,
          gaji_raw: gajiRaw,
          gaji_rp: parseSalaryRp(gajiRaw),
          pengalaman_raw: expRaw,
          pengalaman_tahun: parseExpYears(nameInfo),
          jarak_km: jarakKm,
          lokasi,
          tabel_pengalaman: tabelPengalaman,
          tabel_pendidikan: tabelPendidikan,
          tanggal_melamar: tanggalMelamar,
          terakhir_aktif: terakhirAktif,
          tentang_saya: secs["Tentang Saya"] || "",
          pengalaman_kerja: secs["Pengalaman Kerja"] || tabelPengalaman,
          pendidikan: secs["Pendidikan"] || tabelPendidikan,
          skill_kriteria: skillsList.join(", "),
          skills_list: skillsList,
          preferensi_kerja: secs["Preferensi Kerja"] || "",
          sertifikat: secs["Sertifikat"] || "",
          organisasi: secs["Pengalaman Organisasi & Relawan"] || "",
          informasi_tambahan: secs["Informasi Tambahan"] || "",
          profil_lengkap_raw: modalText,
        });

        if (batch.length >= 10) {
          await flushBatch();
        }
      }

      if (!isRunning) break;
      const moved = await goToPage(pageNum + 1);
      if (!moved) break;
      pageNum++;
    }

    await flushBatch();
    isRunning = false;
    startBtn.style.display = "block";
    stopBtn.style.display = "none";
    statusEl.textContent = `Selesai! ${totalSent} pelamar berhasil disinkronkan ke CV Reviewer.`;
  };
})();
