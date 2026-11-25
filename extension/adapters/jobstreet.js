(function () {
  const PANEL_ID = "cvr-jobstreet-panel";
  if (document.getElementById(PANEL_ID)) {
    document.getElementById(PANEL_ID).remove();
  }

  let isRunning = false;
  let currentJobs = [];
  let isConnected = false;
  let savedJobId = "";
  let manualOverrideUrl = "";
  let lastUrl = location.href;
  let lastDetectedTitle = "";
  let refreshInFlight = false;

  function sendMsg(payload) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(payload, (resp) => resolve(resp || {}));
      } catch (e) {
        resolve({ ok: false, error: String(e) });
      }
    });
  }

  const BADGE_LABEL_RE =
    /^(?:undangan\s+diterima|undangan\s+terkirim|undangan\s+ditolak|diundang|mengundang|invitation\s+accepted|invitation\s+sent|invited|pelamar\s+baru|kandidat\s+baru|kandidat\s+pilihan|kandidat\s+terbaik|rekomendasi(?:\s+glints|\s+ai)?|recommended|top\s+match|strong\s+match|good\s+match|best\s+match|sangat\s+cocok|cukup\s+cocok|cocok|sesuai|belum\s+sesuai|shortlisted|shortlist|disaring|terpilih|interview|wawancara|ditolak|rejected|unsuitable|chat\s+dimulai|terhubung|connected|dilihat|viewed|baru|new|applied|melamar|lamaran\s+baru|siap\s+kerja|available\s+immediately|verified|terverifikasi|fast\s+response|respon\s+cepat|membalas\s+cepat|online|featured|unggulan|sponsored|dipromosikan|ditandai|saved|disimpan|prioritas|priority|awaiting\s+review|menunggu\s+ulasan)$/i;

  function cleanCandidateLine(rawLine) {
    return String(rawLine || "")
      .replace(/^[^\p{L}\p{N}]+/u, "")
      .trim();
  }

  function isBadgeOrNoiseLine(rawLine) {
    const cleaned = cleanCandidateLine(rawLine);
    if (!cleaned || cleaned.length < 2 || cleaned.length > 90) return true;
    if (!/\p{L}/u.test(cleaned)) return true;
    if (/^(?:Rp|IDR)[\s\u00a0]*[\d.,]+/i.test(cleaned)) return true;
    if (/\b\d{1,2}\s*(?:tahun|thn|years?|yrs?)\b/i.test(cleaned)) return true;
    if (/\bpengalaman\b|\bexperience\b|\bfresh\s+graduate\b|\blulusan\s+baru\b/i.test(cleaned)) return true;
    if (/^\d+(?:[.,]\d+)?\s*km\b/i.test(cleaned)) return true;
    if (/^(?:aktif|active)\b/i.test(cleaned)) return true;
    if (/bersedia\s+relokasi|willing\s+to\s+relocate/i.test(cleaned)) return true;
    if (/@/.test(cleaned) || /^\+?\d[\d\s-]{6,}$/.test(cleaned)) return true;
    if (/^(?:status\s*:|match\s+\d)/i.test(cleaned)) return true;
    if (/\d+%\s*(?:cocok|match)/i.test(cleaned)) return true;
    if (BADGE_LABEL_RE.test(cleaned)) return true;
    return false;
  }

  function extractCandidateName(lines) {
    const anchorIdx = lines.findIndex(
      (ln) =>
        /^\d{1,2}\s*(?:tahun|thn|years?|yrs?)\b/i.test(cleanCandidateLine(ln)) ||
        /\bpengalaman\b|\bexperience\b/i.test(ln)
    );
    if (anchorIdx > 0) {
      for (let idx = anchorIdx - 1; idx >= 0; idx--) {
        if (!isBadgeOrNoiseLine(lines[idx])) {
          return cleanCandidateLine(lines[idx]).slice(0, 120);
        }
      }
    }
    for (const ln of lines) {
      if (!isBadgeOrNoiseLine(ln)) {
        return cleanCandidateLine(ln).slice(0, 120);
      }
    }
    return "";
  }

  const GENERIC_PAGE_TITLES = new Set([
    "jobstreet",
    "jobstreet employer",
    "seek",
    "seek employer",
    "kandidat",
    "pelamar",
    "candidates",
    "applicants",
    "daftar pelamar",
    "semua pelamar",
    "all applicants",
    "all candidates",
    "lowongan",
    "kelola lowongan",
    "manage jobs",
    "jobs",
    "dashboard",
    "beranda",
    "home",
    "messages",
    "pesan",
    "cv reviewer clipper",
  ]);

  const TITLE_STOPWORDS = new Set([
    "lowongan",
    "job",
    "jobs",
    "staff",
    "staf",
    "full",
    "time",
    "fulltime",
    "part",
    "parttime",
    "remote",
    "onsite",
    "hybrid",
    "wfo",
    "wfh",
    "indonesia",
    "pt",
    "cv",
    "dan",
    "and",
    "for",
    "di",
    "in",
    "the",
    "a",
  ]);

  function normalizeJobTitle(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function tokenizeJobTitle(str) {
    return normalizeJobTitle(str)
      .split(" ")
      .filter((t) => t.length >= 2 && !TITLE_STOPWORDS.has(t));
  }

  function isUsablePageTitle(text) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (clean.length < 3 || clean.length > 120) return false;
    const lower = clean.toLowerCase();
    if (GENERIC_PAGE_TITLES.has(lower)) return false;
    if (/^\d+\s*(?:pelamar|kandidat|applicants?|candidates?|lowongan|jobs?)$/i.test(clean)) return false;
    return true;
  }

  function stripPlatformTitleSuffix(rawTitle) {
    const parts = String(rawTitle || "")
      .split(/\s*[|\-–—·•]\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const part of parts) {
      if (isUsablePageTitle(part) && !/jobstreet|seek|employer/i.test(part)) {
        return part;
      }
    }
    return "";
  }

  function detectPageJobTitle() {
    const selectors = [
      "[data-testid*='job-title']",
      "[data-testid*='jobTitle']",
      "[data-automation*='job-title']",
      "[data-automation*='jobTitle']",
      "[class*='JobTitle']",
      "[class*='jobTitle']",
      "[class*='job-title']",
      "main h1",
      "h1",
      "main h2",
      "header h2",
      "[aria-label*='breadcrumb' i] a",
      "[aria-label*='breadcrumb' i] span",
      "[class*='Breadcrumb'] a",
      "[class*='Breadcrumb'] span",
      "[class*='breadcrumb'] a",
      "[class*='breadcrumb'] span",
    ];

    for (const sel of selectors) {
      const nodes = Array.from(document.querySelectorAll(sel));
      for (const node of nodes) {
        if (node.closest(`#${PANEL_ID}`) || node.closest('[role="dialog"]')) continue;
        const rect = node.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) continue;
        const txt = (node.innerText || "").replace(/\s+/g, " ").trim();
        if (isUsablePageTitle(txt)) return txt;
      }
    }

    return stripPlatformTitleSuffix(document.title);
  }

  function scoreJobTitleMatch(pageTitle, job) {
    const normPage = normalizeJobTitle(pageTitle);
    const normJob = normalizeJobTitle(job.title);
    if (!normPage || !normJob) return 0;
    if (normPage === normJob) return 1.0;

    const shorter = Math.min(normPage.length, normJob.length);
    if (shorter >= 4 && (normPage.includes(normJob) || normJob.includes(normPage))) {
      return 0.9;
    }

    const pageTokens = tokenizeJobTitle(pageTitle);
    const jobTokens = tokenizeJobTitle(job.title);
    if (pageTokens.length === 0 || jobTokens.length === 0) return 0;

    const jobSet = new Set(jobTokens);
    let overlap = 0;
    for (const tok of pageTokens) {
      if (jobSet.has(tok)) overlap++;
    }
    if (overlap === 0) return 0;

    return (
      (overlap / Math.min(pageTokens.length, jobTokens.length)) * 0.8 +
      (overlap / Math.max(pageTokens.length, jobTokens.length)) * 0.2
    );
  }

  function findBestMatchingJob(pageTitle, jobs) {
    if (!pageTitle || !Array.isArray(jobs) || jobs.length === 0) {
      return { job: null, ambiguous: false };
    }
    const scored = jobs
      .map((job) => ({ job, score: scoreJobTitleMatch(pageTitle, job) }))
      .filter((item) => item.score >= 0.6)
      .sort((a, b) => b.score - a.score);

    if (scored.length === 0) return { job: null, ambiguous: false };
    if (scored.length > 1 && scored[0].score - scored[1].score < 0.08) {
      return { job: null, ambiguous: true };
    }
    return { job: scored[0].job, ambiguous: false };
  }

  const panel = document.createElement("div");
  panel.id = PANEL_ID;
  panel.style.cssText =
    "position:fixed;bottom:20px;right:20px;z-index:999999;background:#ffffff;color:#0f172a;padding:14px;border-radius:12px;box-shadow:0 12px 32px rgba(15,23,42,0.16);width:332px;font-family:Inter,-apple-system,sans-serif;border:1px solid #e2e8f0;";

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

  const targetWrap = document.createElement("div");
  targetWrap.style.cssText =
    "background:#f8fafc;border:1px solid #e2e8f0;padding:8px 9px;border-radius:8px;margin-bottom:8px;";

  const targetHeaderRow = document.createElement("div");
  targetHeaderRow.style.cssText =
    "display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;";
  const targetLabel = document.createElement("span");
  targetLabel.textContent = "Lowongan Tujuan";
  targetLabel.style.cssText = "font-size:11px;font-weight:600;color:#18181b;";
  const refreshJobsBtn = document.createElement("button");
  refreshJobsBtn.type = "button";
  refreshJobsBtn.textContent = "↻";
  refreshJobsBtn.title = "Muat ulang daftar lowongan";
  refreshJobsBtn.style.cssText =
    "background:#ffffff;border:1px solid #cbd5e1;border-radius:5px;width:22px;height:22px;font-size:12px;line-height:1;cursor:pointer;color:#18181b;";
  targetHeaderRow.appendChild(targetLabel);
  targetHeaderRow.appendChild(refreshJobsBtn);

  const jobSelectEl = document.createElement("select");
  jobSelectEl.style.cssText =
    "width:100%;height:30px;border-radius:6px;border:1px solid #cbd5e1;background:#ffffff;color:#0f172a;padding:0 6px;font-size:11px;font-weight:600;margin-bottom:5px;";

  const matchHintEl = document.createElement("div");
  matchHintEl.style.cssText =
    "font-size:10px;line-height:1.35;padding:4px 6px;border-radius:5px;background:#f4f4f5;color:#52525b;";
  matchHintEl.textContent = "Memeriksa koneksi...";

  targetWrap.appendChild(targetHeaderRow);
  targetWrap.appendChild(jobSelectEl);
  targetWrap.appendChild(matchHintEl);

  const statusEl = document.createElement("div");
  statusEl.style.cssText =
    "font-size:11px;color:#334155;background:#f8fafc;border:1px solid #e2e8f0;padding:8px 10px;border-radius:8px;margin-bottom:10px;line-height:1.4;";
  statusEl.textContent =
    "Buka halaman daftar pelamar JobStreet / SEEK Employer lalu klik tombol di bawah.";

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
  startBtn.textContent = "Kirim Pelamar Halaman Ini ke Web";
  startBtn.style.cssText =
    "width:100%;height:34px;border-radius:8px;border:none;background:#18181b;color:#fff;font-size:12px;font-weight:600;cursor:pointer;";

  bodyEl.appendChild(targetWrap);
  bodyEl.appendChild(statusEl);
  bodyEl.appendChild(skipLabel);
  bodyEl.appendChild(startBtn);
  panel.appendChild(header);
  panel.appendChild(bodyEl);
  document.body.appendChild(panel);

  minBtn.onclick = () => {
    bodyEl.style.display = bodyEl.style.display === "none" ? "block" : "none";
  };

  function setMatchHint(kind, text) {
    matchHintEl.textContent = text;
    if (kind === "matched") {
      matchHintEl.style.background = "#ecfdf5";
      matchHintEl.style.color = "#047857";
    } else if (kind === "warn") {
      matchHintEl.style.background = "#fffbeb";
      matchHintEl.style.color = "#b45309";
    } else if (kind === "error") {
      matchHintEl.style.background = "#fff1f2";
      matchHintEl.style.color = "#be123c";
    } else {
      matchHintEl.style.background = "#f4f4f5";
      matchHintEl.style.color = "#52525b";
    }
  }

  function renderJobOptions(jobs, preferredId) {
    jobSelectEl.textContent = "";
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent =
      jobs.length > 0 ? "Pilih lowongan tujuan..." : "Belum ada lowongan aktif di Web";
    jobSelectEl.appendChild(placeholder);

    for (const j of jobs) {
      const opt = document.createElement("option");
      opt.value = j.id;
      opt.textContent = `${j.title}${j.location ? ` (${j.location})` : ""}`;
      jobSelectEl.appendChild(opt);
    }

    if (preferredId && jobs.some((j) => j.id === preferredId)) {
      jobSelectEl.value = preferredId;
    } else {
      jobSelectEl.value = "";
    }
  }

  function applyPageJobMatching(forceAuto) {
    if (!isConnected) {
      jobSelectEl.disabled = true;
      renderJobOptions([], "");
      setMatchHint(
        "error",
        "Belum terhubung. Klik ikon CV Reviewer di kanan atas Chrome untuk masuk."
      );
      return { matched: false, pageTitle: "" };
    }

    jobSelectEl.disabled = false;
    const pageTitle = detectPageJobTitle();
    lastDetectedTitle = pageTitle;

    if (!forceAuto && manualOverrideUrl === location.href && jobSelectEl.value) {
      const chosen = currentJobs.find((j) => j.id === jobSelectEl.value);
      if (chosen) {
        setMatchHint("manual", `Dipilih manual · ${chosen.title}`);
        return { matched: true, pageTitle };
      }
    }

    if (pageTitle) {
      const result = findBestMatchingJob(pageTitle, currentJobs);
      if (result.job) {
        renderJobOptions(currentJobs, result.job.id);
        savedJobId = result.job.id;
        sendMsg({
          type: "CVR_SET_JOB",
          jobId: result.job.id,
          jobTitle: result.job.title,
        });
        setMatchHint("matched", `Otomatis cocok · ${result.job.title}`);
        return { matched: true, pageTitle };
      }

      renderJobOptions(currentJobs, "");
      if (result.ambiguous) {
        setMatchHint(
          "warn",
          `Beberapa loker mirip "${pageTitle}" · Pilih yang tepat di atas`
        );
      } else {
        setMatchHint(
          "warn",
          `Loker "${pageTitle}" belum cocok · Pilih manual atau buat di Web lalu klik ↻`
        );
      }
      return { matched: false, pageTitle };
    }

    renderJobOptions(currentJobs, savedJobId);
    if (savedJobId && jobSelectEl.value) {
      const chosen = currentJobs.find((j) => j.id === jobSelectEl.value);
      setMatchHint("manual", `Target aktif · ${chosen ? chosen.title : "Lowongan dipilih"}`);
    } else {
      setMatchHint("manual", "Pilih lowongan tujuan di atas sebelum mulai.");
    }
    return { matched: Boolean(jobSelectEl.value), pageTitle: "" };
  }

  async function syncJobsFromServer(forceAuto) {
    if (refreshInFlight) return;
    refreshInFlight = true;
    refreshJobsBtn.disabled = true;
    try {
      const resp = await sendMsg({ type: "CVR_FETCH_JOBS" });
      if (resp && resp.ok && Array.isArray(resp.jobs)) {
        isConnected = true;
        currentJobs = resp.jobs;
        savedJobId = resp.selectedJobId || savedJobId;
        applyPageJobMatching(forceAuto);
      }
    } finally {
      refreshJobsBtn.disabled = false;
      refreshInFlight = false;
    }
  }

  jobSelectEl.addEventListener("change", () => {
    const jobId = jobSelectEl.value;
    const chosen = currentJobs.find((j) => j.id === jobId);
    manualOverrideUrl = location.href;
    savedJobId = jobId;
    if (chosen) {
      sendMsg({
        type: "CVR_SET_JOB",
        jobId: chosen.id,
        jobTitle: chosen.title,
      });
      setMatchHint("manual", `Dipilih manual · ${chosen.title}`);
    } else {
      sendMsg({ type: "CVR_SET_JOB", jobId: "", jobTitle: "" });
      setMatchHint("warn", "Pilih lowongan tujuan di atas sebelum mulai.");
    }
  });

  refreshJobsBtn.addEventListener("click", () => {
    manualOverrideUrl = "";
    setMatchHint("manual", "Memperbarui daftar lowongan...");
    syncJobsFromServer(true);
  });

  sendMsg({ type: "CVR_GET_STATE" }).then(async (state) => {
    isConnected = Boolean(state.connected);
    currentJobs = Array.isArray(state.jobs) ? state.jobs : [];
    savedJobId = state.jobId || "";

    if (!isConnected) {
      applyPageJobMatching(true);
      return;
    }

    const localMatch = applyPageJobMatching(true);
    if (currentJobs.length === 0 || !localMatch.matched) {
      await syncJobsFromServer(true);
    }
  });

  setInterval(() => {
    if (isRunning || !isConnected) return;
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      manualOverrideUrl = "";
      setTimeout(async () => {
        if (isRunning) return;
        const res = applyPageJobMatching(true);
        if (!res.matched && res.pageTitle) {
          await syncJobsFromServer(true);
        }
      }, 650);
      return;
    }

    if (manualOverrideUrl !== location.href) {
      const detectedNow = detectPageJobTitle();
      if (detectedNow && detectedNow !== lastDetectedTitle) {
        applyPageJobMatching(true);
      }
    }
  }, 1200);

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

      const nama = extractCandidateName(lines);
      if (!nama || seen.has(nama.toLowerCase())) continue;
      seen.add(nama.toLowerCase());

      const emailMatch = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-z]{2,}/i);
      const phoneMatch = text.match(/(?:\+62|62|0)8[\d\s-]{7,14}/);
      const salaryMatch = text.match(/Rp\.?\s*[\d.,]+\s*(?:jt|juta|rb|ribu)?/i);
      const dateMatch = text.match(
        /([A-Z][a-z]{2}\s+\d{1,2},\s+\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/
      );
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
            cleanCandidateLine(l) !== nama
        ) || "";

      const email = emailMatch ? emailMatch[0] : "";
      const phone = phoneMatch ? phoneMatch[0] : "";
      const applyDate = dateMatch ? dateMatch[0] : "";
      const stableAnchor =
        email || phone || applyDate || eduLine.slice(0, 40) || "list";

      candidates.push({
        key: `${nama}|${stableAnchor}|JobStreet`,
        nama,
        email,
        phone,
        lokasi: locLine,
        gaji_raw: salaryMatch ? salaryMatch[0].trim() : "",
        pengalaman_raw: expLine,
        pendidikan: eduLine,
        tabel_pendidikan: eduLine,
        pengalaman_kerja: text.slice(0, 2500),
        tabel_pengalaman: expLine,
        profil_lengkap_raw: text,
        tanggal_melamar: applyDate || new Date().toISOString().slice(0, 10),
        terakhir_aktif: "JobStreet Employer",
      });
    }
    return candidates;
  }

  startBtn.onclick = async () => {
    if (isRunning) return;
    const state = await sendMsg({ type: "CVR_GET_STATE" });
    if (!state.connected) {
      statusEl.textContent =
        "Belum terhubung. Klik ikon CV Reviewer di kanan atas Chrome untuk masuk dengan akun HR Anda.";
      return;
    }

    const activeJobId = jobSelectEl.value;
    if (!activeJobId) {
      statusEl.textContent = "Pilih lowongan tujuan pada dropdown di atas terlebih dahulu.";
      return;
    }

    isRunning = true;
    startBtn.disabled = true;
    jobSelectEl.disabled = true;
    refreshJobsBtn.disabled = true;
    statusEl.textContent = "Membaca daftar pelamar di halaman JobStreet...";

    const allCandidates = extractCandidateCards();
    if (allCandidates.length === 0) {
      statusEl.textContent =
        "Tidak menemukan baris pelamar di halaman ini. Pastikan daftar pelamar sudah tampil.";
      isRunning = false;
      startBtn.disabled = false;
      jobSelectEl.disabled = false;
      refreshJobsBtn.disabled = false;
      return;
    }

    const doneKeys = new Set(state.cachedKeys || []);
    const skipExisting = skipCheck.checked;
    let totalSkipped = 0;
    const toPush = [];

    for (const cand of allCandidates) {
      if (skipExisting && doneKeys.has(`${activeJobId}:${cand.key}`)) {
        totalSkipped++;
      } else {
        toPush.push(cand);
      }
    }

    let totalInserted = 0;
    let totalMerged = 0;
    for (let i = 0; i < toPush.length; i += 25) {
      const slice = toPush.slice(i, i + 25);
      const res = await sendMsg({
        type: "CVR_PUSH_CANDIDATES",
        jobId: activeJobId,
        sourcePlatform: "jobstreet",
        candidates: slice,
      });
      if (!res.ok) {
        statusEl.textContent = `Gagal mengirim: ${res.error}`;
        isRunning = false;
        startBtn.disabled = false;
        jobSelectEl.disabled = false;
        refreshJobsBtn.disabled = false;
        return;
      }
      totalInserted += res.inserted || 0;
      totalMerged += res.merged || 0;
    }

    statusEl.textContent = `Selesai! ${totalInserted} baru, ${totalMerged} diperbarui, ${totalSkipped} dilewati (sudah ada).`;
    isRunning = false;
    startBtn.disabled = false;
    jobSelectEl.disabled = false;
    refreshJobsBtn.disabled = false;
  };
})();
