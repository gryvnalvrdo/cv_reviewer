(function () {
  const PANEL_ID = "cvr-glints-panel";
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

  const BADGE_LABEL_RE =
    /^(?:undangan\s+diterima|undangan\s+terkirim|undangan\s+ditolak|diundang|mengundang|invitation\s+accepted|invitation\s+sent|invited|pelamar\s+baru|kandidat\s+baru|kandidat\s+pilihan|kandidat\s+terbaik|rekomendasi(?:\s+glints|\s+ai)?|recommended|top\s+match|strong\s+match|good\s+match|best\s+match|sangat\s+cocok|cukup\s+cocok|cocok|sesuai|belum\s+sesuai|shortlisted|disaring|terpilih|interview|wawancara|ditolak|rejected|chat\s+dimulai|terhubung|connected|dilihat|viewed|baru|new|applied|melamar|lamaran\s+baru|siap\s+kerja|available\s+immediately|verified|terverifikasi|fast\s+response|respon\s+cepat|membalas\s+cepat|online|featured|unggulan|sponsored|dipromosikan|ditandai|saved|disimpan|prioritas|priority)$/i;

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
    if (/\b\d{1,2}\s*(?:tahun|thn)\b/i.test(cleaned)) return true;
    if (/\bpengalaman\b|\bexperience\b|\bfresh\s+graduate\b|\blulusan\s+baru\b/i.test(cleaned)) return true;
    if (/^\d+(?:[.,]\d+)?\s*km\b/i.test(cleaned)) return true;
    if (/^(?:aktif|active)\b/i.test(cleaned)) return true;
    if (/bersedia\s+relokasi|willing\s+to\s+relocate/i.test(cleaned)) return true;
    if (/@/.test(cleaned) || /^\+?\d[\d\s-]{6,}$/.test(cleaned)) return true;
    if (/^(?:status\s*:|match\s+\d)/i.test(cleaned)) return true;
    if (/\d+%\s*(?:cocok|match)/i.test(cleaned)) return true;
    if (
      /^(?:s1|s2|d3|d4|sma|smk|diploma|sarjana|minimal|min\.?|maksimal|maks\.?)\s+(?:atau|ke\s+atas|lebih\s+tinggi)/i.test(
        cleaned
      )
    ) {
      return true;
    }
    if (/^memiliki\s+pengalaman/i.test(cleaned)) return true;
    if (BADGE_LABEL_RE.test(cleaned)) return true;
    return false;
  }

  function extractCandidateName(lines) {
    const anchorIdx = lines.findIndex(
      (ln) =>
        /^\d{1,2}\s*(?:tahun|thn)\b/i.test(cleanCandidateLine(ln)) ||
        /\bpengalaman\b/i.test(ln) ||
        /\b(?:fresh\s+graduate|lulusan\s+baru)\b/i.test(ln)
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
    "glints",
    "glints employer",
    "glints for employers",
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
    "pesan",
    "chat",
    "messages",
    "profil pelamar",
    "talent search",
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
      if (isUsablePageTitle(part) && !/glints|employer/i.test(part)) {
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
  titleEl.textContent = "CV Reviewer Clipper (Glints)";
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

  bodyEl.appendChild(targetWrap);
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

  stopBtn.onclick = () => {
    isRunning = false;
    statusEl.textContent = "Menghentikan setelah kandidat saat ini selesai...";
  };

  function parseSalaryRp(text) {
    if (!text) return 0;
    const mRangeJt = text.match(
      /Rp\.?\s*([\d.,]+)\s*(?:jt|juta)?\s*[-–—]\s*(?:Rp\.?\s*)?([\d.,]+)\s*(jt|juta)/i
    );
    if (mRangeJt) {
      const low = parseFloat(mRangeJt[1].replace(",", "."));
      const high = parseFloat(mRangeJt[2].replace(",", "."));
      const val = !Number.isNaN(low) ? low : high;
      if (!Number.isNaN(val)) return Math.round(val * 1000000);
    }
    const mRangeRb = text.match(
      /Rp\.?\s*([\d.,]+)\s*(?:rb|ribu)?\s*[-–—]\s*(?:Rp\.?\s*)?([\d.,]+)\s*(rb|ribu)/i
    );
    if (mRangeRb) {
      const low = parseFloat(mRangeRb[1].replace(",", "."));
      const high = parseFloat(mRangeRb[2].replace(",", "."));
      const val = !Number.isNaN(low) ? low : high;
      if (!Number.isNaN(val)) return Math.round(val * 1000);
    }
    const mJt = text.match(/Rp\.?\s*([\d.,]+)\s*(jt|juta)/i);
    if (mJt) return Math.round(parseFloat(mJt[1].replace(",", ".")) * 1000000) || 0;
    const mRb = text.match(/Rp\.?\s*([\d.,]+)\s*(rb|ribu)/i);
    if (mRb) return Math.round(parseFloat(mRb[1].replace(",", ".")) * 1000) || 0;
    return 0;
  }

  function isSalaryCell(text) {
    const clean = String(text || "")
      .replace(/[\s\u00a0]+/g, " ")
      .trim();
    if (!clean || clean.length > 45) return false;
    return /^(?:[A-Z]\s+)?(?:Rp|IDR)\.?\s*[\d.,]+(?:\s*(?:jt|juta|rb|ribu))?(?:\s*[-–—]\s*(?:(?:Rp|IDR)\.?\s*)?[\d.,]+)?\s*(?:jt|juta|rb|ribu)?$/i.test(
      clean
    );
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

  const MODAL_SECTION_RE =
    /(?:Profil\s+Pelamar|Applicant\s+Profile|Pengalaman\s+Kerja|Work\s+Experience|Tentang\s+Saya|About\s+Me|Skill\s*&\s*Kriteria|Kontak\s+Kandidat|Preferensi\s+Kerja|Pertanyaan\s+Skrining|Informasi\s+Tambahan)/i;

  const SECTION_HEADING_ALIASES = [
    ["Tentang Saya", ["Tentang Saya", "About Me", "Summary"]],
    ["Pengalaman Kerja", ["Pengalaman Kerja", "Work Experience", "Experience"]],
    ["Pendidikan", ["Pendidikan", "Education"]],
    ["Skill & Kriteria", ["Skill & Kriteria", "Skills & Criteria", "Skills"]],
    ["Preferensi Kerja", ["Preferensi Kerja", "Job Preferences", "Work Preferences"]],
    ["Sertifikat", ["Sertifikat", "Certificates", "Certifications"]],
    [
      "Pengalaman Organisasi & Relawan",
      [
        "Pengalaman Organisasi & Relawan",
        "Organization & Volunteer Experience",
      ],
    ],
    [
      "Informasi Tambahan",
      [
        "Informasi Tambahan",
        "Additional Information",
        "Screening Questions",
        "Pertanyaan Skrining",
      ],
    ],
  ];

  function parseSections(modalText) {
    const res = {};
    for (const [canonical] of SECTION_HEADING_ALIASES) {
      res[canonical] = "";
    }
    if (!modalText) return res;

    const aliasToCanonical = new Map();
    const allAliases = [];
    for (const [canonical, aliases] of SECTION_HEADING_ALIASES) {
      for (const alias of aliases) {
        aliasToCanonical.set(alias.toLowerCase(), canonical);
        allAliases.push(alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
      }
    }

    const re = new RegExp(
      "(?:^|\\n)\\s*(" + allAliases.join("|") + ")\\s*(?:\\n|$)",
      "gi"
    );
    const matches = [];
    let m;
    while ((m = re.exec(modalText)) !== null) {
      matches.push({ header: m[1].trim(), start: m.index, end: re.lastIndex });
    }
    let passedSkills = false;
    const seenHeaders = new Set();
    for (let i = 0; i < matches.length; i++) {
      const canonical =
        aliasToCanonical.get(matches[i].header.toLowerCase()) ||
        matches[i].header;
      if (canonical === "Skill & Kriteria") {
        passedSkills = true;
      }
      if (seenHeaders.has(canonical)) continue;
      if (canonical === "Pendidikan" && passedSkills) continue;
      seenHeaders.add(canonical);
      const nextStart = i + 1 < matches.length ? matches[i + 1].start : modalText.length;
      let content = modalText.slice(matches[i].end, nextStart).trim();
      content = content.replace(/\n\s*(?:Belum Sesuai|Status:\s*Chat Dimulai|Chat Kandidat)[\s\S]*$/i, "").trim();
      content = content.replace(/^Jawaban ini berasal dari pelamar yang menjawab pertanyaan otomatis[^\n]*\n*/i, "").trim();
      res[canonical] = content;
    }
    return res;
  }

  function countDialogSignals(text) {
    if (!text) return 0;
    const signals = [
      /Profil\s+Pelamar|Applicant\s+Profile/i,
      /Pengalaman\s+Kerja|Work\s+Experience/i,
      /Pendidikan|Education/i,
      /Tentang\s+Saya|About\s+Me/i,
      /Skill\s*&\s*Kriteria|Skills\s*&\s*Criteria/i,
      /Kontak\s+Kandidat|Contact/i,
      /Preferensi\s+Kerja|Job\s+Preferences/i,
      /Informasi\s+Tambahan|Pertanyaan\s+Skrining/i,
    ];
    let count = 0;
    for (const re of signals) {
      if (re.test(text)) count += 1;
    }
    return count;
  }

  function findCandidateDialog() {
    const candidates = new Set(
      document.querySelectorAll(
        '[role="dialog"], [aria-modal="true"], [class*="Modal"], [class*="Drawer"], [class*="modal"], [class*="drawer"], [class*="SidePanel"], [class*="SlideOver"], [class*="Sheet"]'
      )
    );
    for (const child of Array.from(document.body.children)) {
      if (child.id === PANEL_ID) continue;
      const pos = window.getComputedStyle(child).position;
      if (pos === "fixed") {
        candidates.add(child);
      }
    }

    let bestEl = null;
    let bestArea = Number.POSITIVE_INFINITY;

    for (const el of candidates) {
      if (el.id === PANEL_ID || el.closest(`#${PANEL_ID}`)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 260 || rect.height < 200) continue;
      const txt = el.innerText || "";
      if (txt.length < 40) continue;
      const hasProfileHeading = /Profil\s+Pelamar|Applicant\s+Profile/i.test(txt);
      const signalCount = countDialogSignals(txt);
      if (!hasProfileHeading && signalCount < 2) continue;

      const area = rect.width * rect.height;
      if (area < bestArea) {
        bestArea = area;
        bestEl = el;
      }
    }

    return bestEl;
  }

  function findProfileTab(root) {
    if (!root) return null;
    const els = Array.from(root.querySelectorAll('button, [role="tab"], a, div, span'));
    for (const el of els) {
      if (el.children.length > 0) continue;
      const txt = (el.innerText || "").replace(/\s+/g, " ").trim();
      if (/^(?:profil\s*pelamar|applicant\s*profile|profil|profile)$/i.test(txt)) {
        return el.closest('button, [role="tab"], a') || el;
      }
    }
    return null;
  }

  function findDialogCloseButton(dlg) {
    if (!dlg) return null;
    const byLabel = dlg.querySelector(
      'button[aria-label*="close" i], button[aria-label*="tutup" i]'
    );
    if (byLabel) return byLabel;

    const dlgRect = dlg.getBoundingClientRect();
    const btns = Array.from(dlg.querySelectorAll("button"));
    for (const b of btns) {
      const txt = (b.innerText || "").trim();
      if (txt === "×" || txt === "X" || txt === "✕") {
        return b;
      }
      if (!txt && b.querySelector("svg")) {
        const r = b.getBoundingClientRect();
        if (
          r.top >= dlgRect.top - 10 &&
          r.top <= dlgRect.top + 80 &&
          r.right >= dlgRect.right - 80
        ) {
          return b;
        }
      }
    }
    return null;
  }

  async function closeCandidateDialog() {
    for (let attempt = 0; attempt < 10; attempt++) {
      const dlg = findCandidateDialog();
      if (!dlg) return true;
      if (attempt === 0 || attempt === 4) {
        const closeBtn = findDialogCloseButton(dlg);
        if (closeBtn) closeBtn.click();
        document.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Escape",
            keyCode: 27,
            bubbles: true,
          })
        );
      }
      await sleep(120);
    }
    return !findCandidateDialog();
  }

  function findRowClickTarget(row, nama, nameCell) {
    const normalizedName = nama.replace(/\s+/g, " ").trim().toLowerCase();
    const els = Array.from(row.querySelectorAll("td *"));
    for (const el of els) {
      const txt = (el.innerText || "").replace(/\s+/g, " ").trim().toLowerCase();
      if (txt !== normalizedName) continue;
      const clickable = el.closest("a, button");
      if (clickable) {
        const aria = (clickable.getAttribute("aria-label") || "").toLowerCase();
        if (/chat|tolak|reject|checkbox/.test(aria)) continue;
        return clickable;
      }
      return el;
    }
    return nameCell || row.querySelectorAll("td")[1] || row;
  }

  async function openAndReadCandidateModal(row, nama, nameCell) {
    await closeCandidateDialog();

    const primaryTarget = findRowClickTarget(row, nama, nameCell);
    const fallbackTarget = nameCell || row;
    if (primaryTarget && typeof primaryTarget.click === "function") {
      primaryTarget.click();
    }

    let dlg = null;
    let retriedFallback = false;
    for (let elapsed = 0; elapsed < 3200; elapsed += 160) {
      await sleep(160);
      const found = findCandidateDialog();
      if (found && (found.innerText || "").trim().length > 120) {
        dlg = found;
        break;
      }
      if (!retriedFallback && elapsed >= 1100) {
        retriedFallback = true;
        if (fallbackTarget && fallbackTarget !== primaryTarget && typeof fallbackTarget.click === "function") {
          fallbackTarget.click();
        } else if (primaryTarget && typeof primaryTarget.click === "function") {
          primaryTarget.click();
        }
      }
    }

    if (!dlg) {
      dlg = findCandidateDialog();
    }
    if (!dlg) return "";

    const profilTab = findProfileTab(dlg);
    if (profilTab) {
      const selectedAttr = profilTab.getAttribute("aria-selected");
      if (selectedAttr !== "true" && typeof profilTab.click === "function") {
        profilTab.click();
        for (let waitMs = 0; waitMs < 1200; waitMs += 150) {
          await sleep(150);
          const curTxt = dlg.innerText || "";
          if (MODAL_SECTION_RE.test(curTxt) && curTxt.length > 200) break;
        }
      }
    }

    const moreBtns = Array.from(
      dlg.querySelectorAll("button, span, a, div")
    ).filter((el) => {
      if (el.children.length > 0) return false;
      const txt = (el.innerText || "").replace(/\s+/g, " ").trim().toLowerCase();
      return (
        txt === "selengkapnya" ||
        txt === "lihat selengkapnya" ||
        txt === "see more" ||
        txt === "show more"
      );
    });
    for (const btn of moreBtns.slice(0, 10)) {
      try {
        btn.click();
        await sleep(80);
      } catch {}
    }

    dlg.scrollTop = dlg.scrollHeight;
    for (const child of Array.from(dlg.querySelectorAll("div, section"))) {
      if (child.scrollHeight > child.clientHeight + 20) {
        child.scrollTop = child.scrollHeight;
      }
    }
    await sleep(220);

    const modalText = dlg.innerText || "";
    await closeCandidateDialog();
    return modalText;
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
    startBtn.style.display = "none";
    stopBtn.style.display = "block";
    jobSelectEl.disabled = true;
    refreshJobsBtn.disabled = true;

    const limit = parseInt(limitInput.value || "0", 10);
    const openModal = modeSel.value === "modal";
    const skipExisting = skipCheck.checked;
    const doneKeys = new Set(state.cachedKeys || []);

    let pageNum = 1;
    const initInfo = getPaginationInfo();
    if (initInfo.start > 1) pageNum = Math.floor((initInfo.start - 1) / 25) + 1;

    let batch = [];
    let totalInserted = 0;
    let totalMerged = 0;
    let totalSkipped = 0;
    let totalNoModal = 0;
    let totalSession = 0;

    async function flushBatch() {
      if (batch.length === 0) return;
      const payload = batch.splice(0, batch.length);
      const res = await sendMsg({
        type: "CVR_PUSH_CANDIDATES",
        jobId: activeJobId,
        sourcePlatform: "glints",
        candidates: payload,
      });
      if (!res.ok) {
        statusEl.textContent = `Gagal kirim: ${res.error}`;
        isRunning = false;
      } else {
        totalInserted += res.inserted || 0;
        totalMerged += res.merged || 0;
        for (const item of payload) {
          if (item.key) doneKeys.add(`${activeJobId}:${item.key}`);
        }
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
        if (row.closest(`#${PANEL_ID}`) || row.closest('[role="dialog"]')) continue;
        row.scrollIntoView({ behavior: "instant", block: "center" });
        await sleep(180);

        const cellEls = Array.from(row.querySelectorAll("td"));
        const cells = cellEls.map((td) => td.innerText.trim());
        const fullRowText = row.innerText;
        const nameCellIdx = cells.findIndex(
          (c) => /\d+\s*tahun/i.test(c) || /pengalaman/i.test(c)
        );
        const nameCell =
          nameCellIdx >= 0 ? cellEls[nameCellIdx] : cellEls[1] || cellEls[0] || null;
        const nameInfo =
          (nameCellIdx >= 0 ? cells[nameCellIdx] : "") || cells[1] || "";
        const lines = nameInfo.split("\n").map((s) => s.trim()).filter(Boolean);

        const nama = extractCandidateName(lines);
        if (!nama) continue;

        let gajiRaw = "";
        for (const ln of lines) {
          if (/^Rp[\s\u00a0]*[\d.,]+/i.test(ln)) {
            gajiRaw = ln.replace(/[\s\u00a0]+/g, " ").trim();
            break;
          }
        }
        if (!gajiRaw) {
          const salaryCell = cells.find((c) => isSalaryCell(c));
          if (salaryCell) {
            gajiRaw = salaryCell
              .replace(/^(?:[A-Z]\s+)/, "")
              .replace(/[\s\u00a0]+/g, " ")
              .trim();
          }
        }

        const mDate = fullRowText.match(/([A-Z][a-z]{2}\s+\d{1,2},\s+\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/);
        const tanggalMelamar = mDate ? mDate[0] : "";
        const key = `${nama}|${tanggalMelamar}|Glints`;

        let usia = 0;
        let gender = "";
        const mAge = nameInfo.match(/(\d{2})\s*tahun\s*[·•-]\s*(Perempuan|Laki-laki|Pria|Wanita)/i);
        if (mAge) {
          usia = parseInt(mAge[1], 10);
          gender = /perempuan|wanita/i.test(mAge[2]) ? "Perempuan" : "Laki-laki";
        }

        const { jarakKm, lokasi } = parseDistanceLocation(nameInfo);
        const expRaw = lines.find((l) => /pengalaman/i.test(l)) || "";
        let terakhirAktif = cells.find((c) => /Aktif/i.test(c) && !c.includes("\n")) || "";
        const tabelPendidikan =
          cells.find((c) => /(S1|S2|D3|D4|SMA|SMK)\s+di\s+bidang|Universitas|Institut|Politeknik|STIE|UIN/i.test(c)) || "";

        if (!tanggalMelamar && !usia && !lokasi && !tabelPendidikan) {
          continue;
        }

        if (skipExisting && doneKeys.has(`${activeJobId}:${key}`)) {
          totalSkipped++;
          statusEl.textContent = `Melewati ${nama} (Hal ${pageNum} · sudah dikirim)...`;
          continue;
        }

        const expCandidates = cells.filter(
          (c) =>
            c !== nameInfo &&
            c !== tabelPendidikan &&
            c !== tanggalMelamar &&
            c !== terakhirAktif &&
            !isSalaryCell(c) &&
            c.length > 5 &&
            !/^(?:chat|lihat|baru|belum\s+sesuai|ditolak|shortlist|terpilih|undangan|terhubung|kandidat|pelamar|aksi|status)$/i.test(
              c.trim()
            )
        );
        const tabelPengalaman =
          expCandidates.find((c) => c.includes("\n") || /\d{4}|thn|bln|pt\b/i.test(c)) ||
          expCandidates[0] ||
          "";

        totalSession++;
        statusEl.textContent = `Mengambil [Hal ${pageNum} · ${totalSession}/${pInfo.total || "?"}]: ${nama}`;

        let secs = {};
        let skillsList = [];
        let modalText = "";

        if (openModal) {
          modalText = await openAndReadCandidateModal(row, nama, nameCell);
          if (modalText.length <= 80) {
            totalNoModal++;
          }
          if (!gajiRaw && modalText) {
            const mModalSalary = modalText.match(/^Rp[\s\u00a0]*[\d.,]+[^\n]{0,24}/im);
            if (mModalSalary) {
              gajiRaw = mModalSalary[0].replace(/[\s\u00a0]+/g, " ").trim();
            }
          }
          if (!terakhirAktif && modalText) {
            const mModalActive = modalText.match(/Aktif\s+[^\n]{2,40}/i);
            if (mModalActive) {
              terakhirAktif = mModalActive[0].trim();
            }
          }
          secs = parseSections(modalText);
          skillsList = (secs["Skill & Kriteria"] || "")
            .split(/[\n\r]+/)
            .map((s) => s.trim())
            .filter(Boolean);
        }

        const safeTabelPengalaman = isSalaryCell(tabelPengalaman)
          ? ""
          : tabelPengalaman;
        const safePengalamanKerja =
          secs["Pengalaman Kerja"] || safeTabelPengalaman;

        batch.push({
          key,
          cacheable:
            !openModal ||
            modalText.length > 80 ||
            Boolean(secs["Pengalaman Kerja"] && !isSalaryCell(secs["Pengalaman Kerja"])),
          nama,
          usia,
          gender,
          gaji_raw: gajiRaw,
          gaji_rp: parseSalaryRp(gajiRaw),
          pengalaman_raw: expRaw,
          pengalaman_tahun: parseExpYears(nameInfo),
          jarak_km: jarakKm,
          lokasi,
          tabel_pengalaman: safeTabelPengalaman,
          tabel_pendidikan: tabelPendidikan,
          tanggal_melamar: tanggalMelamar,
          terakhir_aktif: terakhirAktif,
          tentang_saya: secs["Tentang Saya"] || "",
          pengalaman_kerja: safePengalamanKerja,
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
    jobSelectEl.disabled = false;
    refreshJobsBtn.disabled = false;
    statusEl.textContent =
      totalNoModal > 0
        ? `Selesai! ${totalInserted} baru, ${totalMerged} diperbarui, ${totalSkipped} dilewati (${totalNoModal} profil tanpa detail modal).`
        : `Selesai! ${totalInserted} baru, ${totalMerged} diperbarui, ${totalSkipped} dilewati (sudah ada).`;
  };
})();
