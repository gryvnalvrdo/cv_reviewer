/**
 * Glints HR Smart Scraper - Chrome Extension Content Script (v1.1)
 * - Otomatis scroll bertahap agar semua 25 baris per halaman termuat (tidak berhenti di 11 baris).
 * - Otomatis pindah halaman 1 -> 2 -> 3 ... -> 9 sampai semua 224 pelamar selesai.
 * - Mengirim data lewat background service worker ke http://localhost:5000 + tombol buka Dashboard langsung.
 */
(function () {
  if (document.getElementById("glints-hr-ext-panel")) {
    document.getElementById("glints-hr-ext-panel").remove();
  }

  let isRunning = false;

  const panel = document.createElement("div");
  panel.id = "glints-hr-ext-panel";
  panel.style.cssText =
    "position:fixed;bottom:20px;right:20px;z-index:999999;background:#1e1b4b;color:#fff;padding:16px;border-radius:16px;box-shadow:0 12px 32px rgba(0,0,0,0.45);width:340px;font-family:Inter,sans-serif;border:2px solid #6366f1;";
  panel.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
      <strong style="font-size:13px;color:#a5b4fc;">🤖 Glints HR Screening Assistant</strong>
      <button id="ghe-min" style="background:none;border:none;color:#cbd5e1;font-size:16px;cursor:pointer;" title="Minimize">_</button>
    </div>
    <div id="ghe-body">
      <div style="font-size:12px;color:#e2e8f0;margin-bottom:10px;line-height:1.4;background:#312e81;padding:8px 10px;border-radius:8px;" id="ghe-status">
        Siap mengambil semua data pelamar dari halaman ini.
      </div>
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px;font-size:12px;">
        <label style="flex:1;">Mode Ambil:</label>
        <select id="ghe-mode" style="padding:4px 6px;border-radius:6px;border:1px solid #475569;color:#0f172a;font-size:11px;font-weight:bold;">
          <option value="modal">Detail Lengkap (Profil Pelamar)</option>
          <option value="table">Cepat (Hanya Tabel Depan)</option>
        </select>
      </div>
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px;font-size:12px;">
        <label style="flex:1;">Batas (0 = Semua Hal 1-9):</label>
        <input id="ghe-limit" type="number" value="0" min="0" style="width:70px;padding:4px 8px;border-radius:6px;border:1px solid #475569;color:#0f172a;font-weight:bold;" />
      </div>
      <label style="display:flex;align-items:center;gap:6px;font-size:11px;color:#cbd5e1;margin-bottom:10px;cursor:pointer;">
        <input id="ghe-skip" type="checkbox" checked />
        <span>Lewati kandidat yang sudah pernah diambil</span>
      </label>
      <div style="display:flex;gap:8px;margin-bottom:8px;">
        <button id="ghe-start" style="flex:1;background:#10b981;color:#022c22;border:none;padding:9px 10px;border-radius:10px;font-weight:800;font-size:12px;cursor:pointer;">
          ▶ Mulai Ambil Semua Data
        </button>
        <button id="ghe-stop" style="display:none;flex:1;background:#f43f5e;color:#fff;border:none;padding:9px 10px;border-radius:10px;font-weight:800;font-size:12px;cursor:pointer;">
          ⏹ Hentikan
        </button>
      </div>
      <div style="display:flex;gap:6px;">
        <button id="ghe-open-dash" style="flex:1;background:#4f46e5;color:#fff;border:none;padding:8px 10px;border-radius:10px;font-weight:700;font-size:11px;cursor:pointer;">
          📊 Lihat Hasil di Dashboard HR
        </button>
        <button id="ghe-download-json" style="background:#334155;color:#e2e8f0;border:none;padding:8px 10px;border-radius:10px;font-weight:600;font-size:11px;cursor:pointer;" title="Download file cadangan JSON">
          💾 JSON
        </button>
      </div>
    </div>
  `;
  document.body.appendChild(panel);

  const bodyEl = document.getElementById("ghe-body");
  document.getElementById("ghe-min").onclick = () => {
    bodyEl.style.display = bodyEl.style.display === "none" ? "block" : "none";
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const setStatus = (msg) => {
    const el = document.getElementById("ghe-status");
    if (el) el.innerText = msg;
  };

  function sendMsg(payload) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(payload, (resp) => resolve(resp || {}));
      } catch (e) {
        resolve({});
      }
    });
  }

  // Tampilkan jumlah kandidat yang sudah tersimpan saat ini
  sendMsg({ type: "GET_STORED_KEYS" }).then((res) => {
    if (res && res.count > 0) {
      setStatus(`📦 Tersimpan ${res.count} pelamar. Klik "📊 Lihat Hasil di Dashboard HR" atau lanjutkan ambil data.`);
    }
  });

  document.getElementById("ghe-open-dash").onclick = async () => {
    setStatus("Menyinkronkan data & membuka Dashboard HR (http://localhost:5000)...");
    const res = await sendMsg({ type: "SYNC_ALL_AND_OPEN_DASHBOARD", openTab: true });
    if (res.serverSynced) {
      setStatus(`✅ ${res.storedCount} pelamar sudah masuk ke Dashboard HR!`);
    } else {
      setStatus(`⚠️ Membuka http://localhost:5000 (Pastikan JALANKAN_APLIKASI.bat sudah dinyalakan).`);
    }
  };

  document.getElementById("ghe-download-json").onclick = async () => {
    const res = await sendMsg({ type: "GET_STORED_KEYS" });
    const list = res.candidates || [];
    if (list.length === 0) {
      alert("Belum ada data kandidat yang tersimpan.");
      return;
    }
    const blob = new Blob([JSON.stringify(list, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "data_pelamar_glints.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  document.getElementById("ghe-stop").onclick = () => {
    isRunning = false;
    setStatus("Menghentikan setelah kandidat ini selesai...");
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
      "(?:^|\\n)\\s*(" +
        headers.map((h) => h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") +
        ")\\s*(?:\\n|$)",
      "gi"
    );
    const matches = [];
    let m;
    while ((m = re.exec(modalText)) !== null) {
      matches.push({ header: m[1].trim(), start: m.index, end: re.lastIndex });
    }
    for (let i = 0; i < matches.length; i++) {
      const canonical =
        headers.find((h) => h.toLowerCase() === matches[i].header.toLowerCase()) ||
        matches[i].header;
      const nextStart = i + 1 < matches.length ? matches[i + 1].start : modalText.length;
      let content = modalText.slice(matches[i].end, nextStart).trim();
      content = content.replace(/\n\s*(?:Belum Sesuai|Status:\s*Chat Dimulai|Chat Kandidat)[\s\S]*$/i, "").trim();
      content = content.replace(/^Jawaban ini berasal dari pelamar yang menjawab pertanyaan otomatis[^\n]*\n*/i, "").trim();
      res[canonical] = content;
    }
    return res;
  }

  function getPaginationInfo() {
    const txt = document.body.innerText;
    const m = txt.match(/(\d+)\s*-\s*(\d+)\s*(?:dari|of)\s*(\d+)/i);
    if (m) return { start: parseInt(m[1], 10), end: parseInt(m[2], 10), total: parseInt(m[3], 10) };
    return { start: 0, end: 0, total: 0 };
  }

  async function scrollAllRowsInCurrentPage() {
    /**
     * Glints me-render sekitar 10-11 baris di awal. Fungsi ini men-scroll ke baris paling bawah
     * berulang kali sampai semua 25 baris di halaman ini (dan bar pagination di bawahnya) muncul semua!
     */
    let lastCount = 0;
    let sameCount = 0;
    for (let step = 0; step < 15; step++) {
      const rows = document.querySelectorAll("tbody tr");
      if (rows.length === 0) break;
      rows[rows.length - 1].scrollIntoView({ behavior: "instant", block: "end" });
      window.scrollBy(0, 600);
      await sleep(350);
      const newCount = document.querySelectorAll("tbody tr").length;
      if (newCount === lastCount) {
        sameCount++;
        if (sameCount >= 2) break;
      } else {
        sameCount = 0;
        lastCount = newCount;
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
    const prevStr = String(targetPageNum - 1);

    let clicked = false;
    const numEls = Array.from(document.querySelectorAll("button, a, li, span, div")).filter((el) => {
      if (el.children.length > 0) return false;
      if ((el.innerText || "").trim() !== targetStr) return false;
      const r = el.getBoundingClientRect();
      return r.width > 6 && r.width < 90 && r.height > 6 && r.height < 90;
    });

    if (numEls.length > 0) {
      const targetEl = numEls[numEls.length - 1];
      targetEl.scrollIntoView({ behavior: "instant", block: "center" });
      await sleep(200);
      (targetEl.closest("button, a, li") || targetEl).click();
      clicked = true;
    } else if (targetPageNum > 1) {
      const prevEls = Array.from(document.querySelectorAll("button, a, li, span, div")).filter((el) => {
        if (el.children.length > 0) return false;
        const r = el.getBoundingClientRect();
        return (el.innerText || "").trim() === prevStr && r.width > 6 && r.width < 90;
      });
      if (prevEls.length > 0) {
        const container = prevEls[prevEls.length - 1].closest("ul, nav, div");
        if (container) {
          const btns = Array.from(container.querySelectorAll("button, a, li"));
          if (btns.length > 0) {
            btns[btns.length - 1].click();
            clicked = true;
          }
        }
      }
    }

    if (!clicked) return false;

    for (let k = 0; k < 25; k++) {
      await sleep(500);
      const infoNow = getPaginationInfo();
      const firstRowNow = document.querySelector("tbody tr")?.innerText.trim() || "";
      if ((infoBefore.start && infoNow.start && infoNow.start !== infoBefore.start) || (firstRowNow && firstRowNow !== firstRowBefore)) {
        await sleep(600);
        return true;
      }
    }
    return false;
  }

  document.getElementById("ghe-start").onclick = async () => {
    if (isRunning) return;
    isRunning = true;
    document.getElementById("ghe-start").style.display = "none";
    document.getElementById("ghe-stop").style.display = "block";

    const limit = parseInt(document.getElementById("ghe-limit").value || "0", 10);
    const openModal = document.getElementById("ghe-mode").value === "modal";
    const skipExisting = document.getElementById("ghe-skip").checked;

    const storedInfo = await sendMsg({ type: "GET_STORED_KEYS" });
    const doneKeys = new Set(storedInfo.keys || []);

    setStatus("Memuat semua baris di halaman ini...");
    await scrollAllRowsInCurrentPage();

    const initInfo = getPaginationInfo();
    let pageNum = 1;
    if (initInfo.start > 1) {
      pageNum = Math.floor((initInfo.start - 1) / 25) + 1;
    }

    let totalDoneSession = 0;

    while (isRunning) {
      await scrollAllRowsInCurrentPage();
      const pInfo = getPaginationInfo();
      let i = 0;

      while (isRunning) {
        const currentRows = Array.from(document.querySelectorAll("tbody tr"));
        if (i >= currentRows.length) {
          // Coba scroll sekali lagi siapa tahu masih ada baris baru di halaman ini
          if (currentRows.length > 0) {
            currentRows[currentRows.length - 1].scrollIntoView({ behavior: "instant", block: "end" });
            await sleep(400);
          }
          if (i >= document.querySelectorAll("tbody tr").length) {
            break;
          }
        }

        if (limit > 0 && totalDoneSession >= limit) {
          isRunning = false;
          break;
        }

        const row = document.querySelectorAll("tbody tr")[i];
        i++;
        if (!row) continue;

        row.scrollIntoView({ behavior: "instant", block: "center" });
        await sleep(200);

        const cells = Array.from(row.querySelectorAll("td")).map((td) => td.innerText.trim());
        const fullRowText = row.innerText;
        let nameInfo = cells.find((c) => /\d+\s*tahun/i.test(c) || /pengalaman/i.test(c)) || cells[1] || "";
        const lines = nameInfo.split("\n").map((s) => s.trim()).filter(Boolean);

        let nama = "";
        let gajiRaw = "";
        for (const ln of lines) {
          if (/^Rp[\s\u00a0]*[\d.,]+/i.test(ln)) gajiRaw = ln.replace(/[\s\u00a0]+/g, " ").trim();
          else if (!nama && !/^\d+\s*tahun/i.test(ln)) nama = ln;
        }
        if (!gajiRaw) {
          const mSal = fullRowText.match(/Rp[\s\u00a0]*[\d.,]+[\s\u00a0]*(?:jt|juta|rb|ribu)?/i);
          if (mSal) gajiRaw = mSal[0].replace(/[\s\u00a0]+/g, " ").trim();
        }
        if (!nama) continue;

        const mDate = fullRowText.match(/([A-Z][a-z]{2}\s+\d{1,2},\s+\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/);
        const tanggalMelamar = mDate ? mDate[0] : "";
        const key = `${nama}|${tanggalMelamar}|Chat Dimulai`;

        if (skipExisting && doneKeys.has(key)) {
          setStatus(`Melewati ${nama} (Hal ${pageNum} - sudah tersimpan)...`);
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

        totalDoneSession++;
        setStatus(`Mengambil [Hal ${pageNum} - Baris ${i} | Total ${doneKeys.size + 1}/${pInfo.total || "?"}]: ${nama}...`);

        let secs = {};
        let skillsList = [];
        let modalText = "";

        if (openModal) {
          const nameEl = Array.from(row.querySelectorAll("td *")).find(
            (el) => el.children.length === 0 && el.innerText && el.innerText.trim() === nama
          );
          if (nameEl) nameEl.click();
          else if (row.querySelectorAll("td")[1]) row.querySelectorAll("td")[1].click();

          await sleep(850);

          const profilTab = Array.from(document.querySelectorAll("div, button, span, a")).find(
            (el) => el.children.length === 0 && el.innerText && el.innerText.trim() === "Profil Pelamar"
          );
          if (profilTab) {
            profilTab.click();
            await sleep(450);
          }

          const moreBtns = Array.from(document.querySelectorAll("button, span, a, div")).filter(
            (el) => el.children.length === 0 && el.innerText && el.innerText.trim() === "Selengkapnya"
          );
          for (const btn of moreBtns) {
            try {
              btn.click();
              await sleep(100);
            } catch (e) {}
          }

          const dialogs = Array.from(
            document.querySelectorAll('[role="dialog"], [class*="Modal"], [class*="Drawer"], [class*="modal"], [class*="drawer"]')
          ).filter((el) => el.innerText && el.innerText.includes("Profil Pelamar"));
          if (dialogs.length > 0) {
            const dlg = dialogs[dialogs.length - 1];
            dlg.scrollTop = dlg.scrollHeight;
            await sleep(250);
            modalText = dlg.innerText;
          } else {
            modalText = document.body.innerText;
          }

          secs = parseSections(modalText);
          const rawSkills = (secs["Skill & Kriteria"] || "")
            .split(/[\n\r]+/)
            .map((s) => s.trim())
            .filter(Boolean);
          skillsList = [];
          for (const s of rawSkills) {
            if (!skillsList.some((x) => x.toLowerCase() === s.toLowerCase())) {
              skillsList.push(s);
            }
          }

          document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true }));
          const closeBtn = Array.from(
            document.querySelectorAll('[role="dialog"] button, [class*="Modal"] button, [class*="modal"] button')
          ).find((b) => b.innerText.trim() === "×" || b.innerText.trim() === "X" || b.getAttribute("aria-label") === "Close");
          if (closeBtn) closeBtn.click();
          await sleep(550);
        }

        const record = {
          key,
          tab: "Chat Dimulai",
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
        };

        doneKeys.add(key);
        await sendMsg({ type: "SAVE_CANDIDATES", candidates: [record] });
      }

      if (!isRunning) break;
      const nextP = pageNum + 1;
      setStatus(`Pindah ke Halaman ${nextP}...`);
      const moved = await goToPage(nextP);
      if (!moved) break;
      pageNum = nextP;
    }

    isRunning = false;
    document.getElementById("ghe-start").style.display = "block";
    document.getElementById("ghe-stop").style.display = "none";

    const finalRes = await sendMsg({ type: "SYNC_ALL_AND_OPEN_DASHBOARD", openTab: false });
    setStatus(
      `✅ Selesai! Total ${finalRes.storedCount || doneKeys.size} pelamar tersimpan. Klik tombol "📊 Lihat Hasil di Dashboard HR" di bawah!`
    );
  };
})();
