const DEFAULT_BASE_URL =
  (globalThis.CVR_EXTENSION_CONFIG &&
    globalThis.CVR_EXTENSION_CONFIG.defaultBaseUrl) ||
  "";

document.addEventListener("DOMContentLoaded", async () => {
  const viewLogin = document.getElementById("viewLogin");
  const viewConnected = document.getElementById("viewConnected");
  const loginForm = document.getElementById("loginForm");
  const emailEl = document.getElementById("email");
  const passwordEl = document.getElementById("password");
  const baseUrlEl = document.getElementById("baseUrl");
  const connectedUserEl = document.getElementById("connectedUser");
  const jobSelectEl = document.getElementById("jobSelect");
  const statusEl = document.getElementById("status");

  function showStatus(msg) {
    if (!msg) {
      statusEl.style.display = "none";
      statusEl.textContent = "";
      return;
    }
    statusEl.style.display = "block";
    statusEl.textContent = msg;
  }

  function renderJobs(jobs, selectedId) {
    jobSelectEl.textContent = "";
    if (!jobs || jobs.length === 0) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "Belum ada lowongan aktif";
      jobSelectEl.appendChild(opt);
      return;
    }
    for (const j of jobs) {
      const opt = document.createElement("option");
      opt.value = j.id;
      opt.textContent = `${j.title}${j.location ? ` (${j.location})` : ""}`;
      if (j.id === selectedId) opt.selected = true;
      jobSelectEl.appendChild(opt);
    }
  }

  function showMode(connected, userName) {
    if (connected) {
      viewLogin.classList.add("hidden");
      viewConnected.classList.remove("hidden");
      connectedUserEl.textContent = userName
        ? `Terhubung: ${userName}`
        : "Terhubung dengan Web HR";
    } else {
      viewConnected.classList.add("hidden");
      viewLogin.classList.remove("hidden");
    }
  }

  const stored = await chrome.storage.local.get([
    "cvr_base_url",
    "cvr_api_token",
    "cvr_user_name",
    "cvr_jobs",
    "cvr_selected_job_id",
  ]);

  baseUrlEl.placeholder = DEFAULT_BASE_URL || "https://domain-hr-anda.com";
  baseUrlEl.value = stored.cvr_base_url || DEFAULT_BASE_URL;

  if (stored.cvr_api_token) {
    showMode(true, stored.cvr_user_name);
    if (stored.cvr_jobs) {
      renderJobs(stored.cvr_jobs, stored.cvr_selected_job_id);
    }
    chrome.runtime.sendMessage({ type: "CVR_FETCH_JOBS" }, (resp) => {
      if (resp && resp.ok) {
        showMode(true, resp.user?.full_name || stored.cvr_user_name);
        renderJobs(resp.jobs, resp.selectedJobId);
      }
    });
  } else {
    showMode(false, "");
  }

  loginForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const baseUrl = (baseUrlEl.value.trim() || DEFAULT_BASE_URL).replace(
      /\/+$/,
      ""
    );
    const email = emailEl.value.trim();
    const password = passwordEl.value;
    if (!email || !password) {
      showStatus("Isi email dan kata sandi terlebih dahulu.");
      return;
    }

    showStatus("Sedang masuk...");
    chrome.runtime.sendMessage(
      { type: "CVR_LOGIN_EMAIL", baseUrl, email, password },
      (resp) => {
        if (!resp || !resp.ok) {
          showStatus(resp?.error || "Gagal masuk. Periksa email atau sandi.");
          return;
        }
        passwordEl.value = "";
        showMode(true, resp.user?.full_name || email);
        renderJobs(resp.jobs, resp.selectedJobId);
        showStatus("");
      }
    );
  });

  document.getElementById("openWebBtn").addEventListener("click", () => {
    const baseUrl = (baseUrlEl.value.trim() || DEFAULT_BASE_URL).replace(
      /\/+$/,
      ""
    );
    chrome.tabs.create({ url: `${baseUrl}/import` });
  });

  jobSelectEl.addEventListener("change", async () => {
    const jobId = jobSelectEl.value;
    const jobTitle =
      jobSelectEl.options[jobSelectEl.selectedIndex]?.textContent || "";
    await chrome.storage.local.set({
      cvr_selected_job_id: jobId,
      cvr_selected_job_title: jobTitle,
    });
    showStatus(jobId ? `Target lowongan disimpan: ${jobTitle}` : "");
  });

  document.getElementById("refreshJobsBtn").addEventListener("click", () => {
    showStatus("Memperbarui daftar lowongan...");
    chrome.runtime.sendMessage({ type: "CVR_FETCH_JOBS" }, (resp) => {
      if (!resp || !resp.ok) {
        showStatus(resp?.error || "Gagal memuat ulang daftar lowongan.");
        return;
      }
      renderJobs(resp.jobs, resp.selectedJobId);
      showStatus(`Daftar diperbarui (${resp.jobs.length} lowongan aktif).`);
    });
  });

  document.getElementById("logoutBtn").addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "CVR_DISCONNECT" }, () => {
      showMode(false, "");
      showStatus("Akun ekstensi telah dikeluarkan.");
    });
  });
});
