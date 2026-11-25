/**
 * Background Service Worker untuk Glints HR Smart Scraper
 * Bertugas mengirim data kandidat dari halaman HTTPS Glints ke server lokal http://127.0.0.1:5000
 * tanpa terhalang blokir Mixed-Content / CSP browser, serta menyimpan cadangan di chrome.storage.local.
 */

async function syncToLocalServer(candidates) {
  if (!candidates || candidates.length === 0) return { ok: false, error: "Kosong" };
  for (const base of ["http://127.0.0.1:5000", "http://localhost:5000"]) {
    try {
      const resp = await fetch(base + "/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidates }),
      });
      if (resp.ok) {
        const data = await resp.json();
        return { ok: true, total: data.total, added: data.added };
      }
    } catch (err) {
      // Server mungkin belum dinyalakan
    }
  }
  return { ok: false, error: "Server Dashboard (http://localhost:5000) belum menyala." };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "SAVE_CANDIDATES") {
    const incoming = msg.candidates || [];
    chrome.storage.local.get(["glints_candidates"], async (res) => {
      const existing = res.glints_candidates || {};
      for (const c of incoming) {
        if (c && c.key) {
          existing[c.key] = c;
        }
      }
      await chrome.storage.local.set({ glints_candidates: existing });
      const allList = Object.values(existing);
      const syncRes = await syncToLocalServer(incoming);
      sendResponse({
        ok: true,
        storedCount: allList.length,
        serverSynced: syncRes.ok,
        serverTotal: syncRes.total || allList.length,
      });
    });
    return true; // asynchronous response
  }

  if (msg.type === "SYNC_ALL_AND_OPEN_DASHBOARD") {
    chrome.storage.local.get(["glints_candidates"], async (res) => {
      const existing = res.glints_candidates || {};
      const allList = Object.values(existing);
      let syncRes = { ok: false };
      if (allList.length > 0) {
        syncRes = await syncToLocalServer(allList);
      }
      if (msg.openTab) {
        chrome.tabs.create({ url: "http://localhost:5000" });
      }
      sendResponse({
        ok: true,
        storedCount: allList.length,
        serverSynced: syncRes.ok,
      });
    });
    return true;
  }

  if (msg.type === "GET_STORED_KEYS") {
    chrome.storage.local.get(["glints_candidates"], (res) => {
      const existing = res.glints_candidates || {};
      sendResponse({
        keys: Object.keys(existing),
        count: Object.keys(existing).length,
        candidates: Object.values(existing),
      });
    });
    return true;
  }

  if (msg.type === "CLEAR_STORAGE") {
    chrome.storage.local.set({ glints_candidates: {} }, () => {
      sendResponse({ ok: true });
    });
    return true;
  }
});
