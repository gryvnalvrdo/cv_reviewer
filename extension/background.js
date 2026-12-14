importScripts("config.js");

const EXT_CFG = globalThis.CVR_EXTENSION_CONFIG || {
  version: "2.5.0",
  defaultBaseUrl: "",
  portalUrlPatterns: [],
};
const DEFAULT_BASE_URL = EXT_CFG.defaultBaseUrl;
const CACHE_SCHEMA_VERSION = EXT_CFG.version;
const PORTAL_URL_PATTERNS = EXT_CFG.portalUrlPatterns;

function detectDeviceLabel() {
  if (typeof navigator === "undefined") return "Chrome Desktop";
  const ua = navigator.userAgent || "";
  const browser = /Edg\//.test(ua) ? "Edge" : "Chrome";
  const os = /Windows/i.test(ua)
    ? "Windows"
    : /Macintosh|Mac OS/i.test(ua)
      ? "macOS"
      : /Linux/i.test(ua)
        ? "Linux"
        : "Desktop";
  return `${browser} · ${os}`;
}

async function getConfig() {
  const res = await chrome.storage.local.get([
    "cvr_base_url",
    "cvr_api_token",
    "cvr_user_name",
    "cvr_jobs",
    "cvr_selected_job_id",
    "cvr_selected_job_title",
    "cvr_cached_keys",
  ]);
  return {
    baseUrl: (res.cvr_base_url || DEFAULT_BASE_URL).replace(/\/+$/, ""),
    apiToken: res.cvr_api_token || "",
    userName: res.cvr_user_name || "",
    jobs: Array.isArray(res.cvr_jobs) ? res.cvr_jobs : [],
    jobId: res.cvr_selected_job_id || "",
    jobTitle: res.cvr_selected_job_title || "",
    cachedKeys: res.cvr_cached_keys || [],
  };
}

async function fetchAndStoreJobs(baseUrl, apiToken, fallbackUserName) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const resp = await fetch(`${cleanBase}/api/ext/jobs`, {
    headers: { Authorization: `Bearer ${apiToken}` },
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.ok) {
    return {
      ok: false,
      error: data.error || `HTTP ${resp.status}`,
    };
  }

  const stored = await chrome.storage.local.get(["cvr_selected_job_id"]);
  const prevJobId = stored.cvr_selected_job_id || "";
  const selectedJobId =
    prevJobId && data.jobs.some((j) => j.id === prevJobId)
      ? prevJobId
      : data.jobs[0]?.id || "";
  const selectedTitle =
    data.jobs.find((j) => j.id === selectedJobId)?.title || "";
  const resolvedUser = data.user?.full_name || fallbackUserName || "";

  await chrome.storage.local.set({
    cvr_base_url: cleanBase,
    cvr_api_token: apiToken,
    cvr_user_name: resolvedUser,
    cvr_jobs: data.jobs,
    cvr_selected_job_id: selectedJobId,
    cvr_selected_job_title: selectedTitle,
  });

  return {
    ok: true,
    jobs: data.jobs,
    user: data.user,
    selectedJobId,
    selectedTitle,
  };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "CVR_FETCH_JOBS") {
    getConfig()
      .then(async (cfg) => {
        if (!cfg.apiToken) {
          sendResponse({
            ok: false,
            error: "Buka ikon ekstensi CV Reviewer lalu masuk dengan akun HR Anda.",
          });
          return;
        }
        const res = await fetchAndStoreJobs(cfg.baseUrl, cfg.apiToken, cfg.userName);
        sendResponse(res);
      })
      .catch((err) => {
        sendResponse({ ok: false, error: String(err) });
      });
    return true;
  }

  if (msg.type === "CVR_CONNECT_WITH_TOKEN") {
    const cleanBase = String(msg.baseUrl || DEFAULT_BASE_URL).replace(
      /\/+$/,
      ""
    );
    const apiToken = String(msg.apiToken || "").trim();
    const userName = String(msg.userName || "").trim();
    if (!apiToken) {
      sendResponse({ ok: false, error: "Kredensial tidak ditemukan." });
      return true;
    }
    fetchAndStoreJobs(cleanBase, apiToken, userName)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (msg.type === "CVR_LOGIN_EMAIL") {
    const cleanBase = String(msg.baseUrl || DEFAULT_BASE_URL).replace(
      /\/+$/,
      ""
    );
    fetch(`${cleanBase}/api/ext/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: msg.email,
        password: msg.password,
        device_label: detectDeviceLabel(),
      }),
    })
      .then(async (resp) => {
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data.ok) {
          sendResponse({
            ok: false,
            error: data.error || `HTTP ${resp.status}`,
          });
          return;
        }
        const jobs = data.jobs || [];
        const selectedJobId = jobs[0]?.id || "";
        const selectedTitle = jobs[0]?.title || "";
        await chrome.storage.local.set({
          cvr_base_url: cleanBase,
          cvr_api_token: data.token,
          cvr_user_name: data.user?.full_name || data.user?.email || "HR",
          cvr_jobs: jobs,
          cvr_selected_job_id: selectedJobId,
          cvr_selected_job_title: selectedTitle,
        });
        sendResponse({
          ok: true,
          jobs,
          user: data.user,
          selectedJobId,
          selectedTitle,
        });
      })
      .catch((err) => {
        sendResponse({ ok: false, error: String(err) });
      });
    return true;
  }

  if (msg.type === "CVR_DISCONNECT") {
    chrome.storage.local
      .remove([
        "cvr_api_token",
        "cvr_user_name",
        "cvr_jobs",
        "cvr_selected_job_id",
        "cvr_selected_job_title",
      ])
      .then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === "CVR_GET_STATE") {
    getConfig().then((cfg) =>
      sendResponse({
        ok: true,
        connected: Boolean(cfg.apiToken),
        userName: cfg.userName,
        jobs: cfg.jobs,
        jobId: cfg.jobId,
        jobTitle: cfg.jobTitle,
        baseUrl: cfg.baseUrl,
        cachedKeys: cfg.cachedKeys,
      })
    );
    return true;
  }

  if (msg.type === "CVR_SET_JOB") {
    const jobId = String(msg.jobId || "").trim();
    const jobTitle = String(msg.jobTitle || "").trim();
    chrome.storage.local
      .set({
        cvr_selected_job_id: jobId,
        cvr_selected_job_title: jobTitle,
      })
      .then(() => sendResponse({ ok: true, jobId, jobTitle }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (msg.type === "CVR_PUSH_CANDIDATES") {
    getConfig()
      .then(async (cfg) => {
        const targetJobId = String(msg.jobId || cfg.jobId || "").trim();
        if (!cfg.apiToken || !targetJobId) {
          sendResponse({
            ok: false,
            error:
              "Pilih lowongan tujuan atau buka ikon CV Reviewer di kanan atas Chrome untuk masuk.",
          });
          return;
        }
        const candidates = msg.candidates || [];
        if (candidates.length === 0) {
          sendResponse({ ok: true, inserted: 0, merged: 0 });
          return;
        }

        const resp = await fetch(`${cfg.baseUrl}/api/ext/import`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${cfg.apiToken}`,
          },
          body: JSON.stringify({
            job_id: targetJobId,
            source_platform: msg.sourcePlatform || "glints",
            candidates,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data.ok) {
          sendResponse({
            ok: false,
            error: data.error || `HTTP ${resp.status}`,
          });
          return;
        }

        const keySet = new Set(cfg.cachedKeys);
        for (const c of candidates) {
          if (c.key && c.cacheable !== false) {
            keySet.add(`${targetJobId}:${c.key}`);
          }
        }
        await chrome.storage.local.set({
          cvr_cached_keys: Array.from(keySet).slice(-10000),
        });

        sendResponse({
          ok: true,
          inserted: data.inserted || 0,
          merged: data.merged || 0,
        });
      })
      .catch((err) => {
        sendResponse({ ok: false, error: String(err) });
      });
    return true;
  }
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(["cvr_cache_schema_version"], (res) => {
    if (res.cvr_cache_schema_version !== CACHE_SCHEMA_VERSION) {
      chrome.storage.local.remove(["cvr_cached_keys"], () => {
        chrome.storage.local.set({
          cvr_cache_schema_version: CACHE_SCHEMA_VERSION,
        });
      });
    }
  });
  chrome.tabs.query(
    {
      url: PORTAL_URL_PATTERNS,
    },
    (tabs) => {
      for (const tab of tabs || []) {
        if (!tab.id) continue;
        chrome.scripting
          .executeScript({
            target: { tabId: tab.id },
            files: ["bridge.js"],
          })
          .catch(() => {});
      }
    }
  );
});
