if (!window.__cvrBridgeInitialized) {
  window.__cvrBridgeInitialized = true;
  document.documentElement.dataset.cvrExtension = "ready";

  const safeSendRuntimeMessage = (payload, onReply) => {
    if (typeof chrome === "undefined" || !chrome.runtime?.id) {
      return;
    }
    try {
      chrome.runtime.sendMessage(payload, (res) => {
        if (chrome.runtime.lastError) {
          onReply({
            ok: false,
            error: "Ekstensi sedang memuat ulang. Muat ulang halaman lalu coba lagi.",
          });
          return;
        }
        onReply(res || {});
      });
    } catch {
      onReply({
        ok: false,
        error: "Ekstensi sedang memuat ulang. Muat ulang halaman lalu coba lagi.",
      });
    }
  };

  window.addEventListener("message", (event) => {
    if (
      event.source !== window ||
      event.origin !== window.location.origin ||
      !event.data ||
      typeof event.data !== "object" ||
      !chrome?.runtime?.id
    ) {
      return;
    }

    if (event.data.type === "CVR_BRIDGE_PING") {
      safeSendRuntimeMessage({ type: "CVR_GET_STATE" }, (res) => {
        window.postMessage(
          {
            type: "CVR_BRIDGE_PONG",
            connected: Boolean(res?.connected),
            userName: res?.userName || "",
            selectedJobTitle: res?.jobTitle || "",
            baseUrl: res?.baseUrl || "",
          },
          window.location.origin
        );
      });
      return;
    }

    if (event.data.type === "CVR_BRIDGE_CONNECT") {
      const apiToken =
        typeof event.data.apiToken === "string"
          ? event.data.apiToken.trim()
          : "";
      if (!apiToken.startsWith("cvr_")) {
        window.postMessage(
          {
            type: "CVR_BRIDGE_CONNECTED",
            ok: false,
            error: "Format kredensial ekstensi tidak valid.",
          },
          window.location.origin
        );
        return;
      }

      safeSendRuntimeMessage(
        {
          type: "CVR_CONNECT_WITH_TOKEN",
          baseUrl: window.location.origin,
          apiToken,
          userName:
            typeof event.data.userName === "string" ? event.data.userName : "",
        },
        (res) => {
          window.postMessage(
            {
              type: "CVR_BRIDGE_CONNECTED",
              ok: Boolean(res?.ok),
              error: res?.error || "",
              userName: res?.user?.full_name || event.data.userName || "",
              jobsCount: Array.isArray(res?.jobs) ? res.jobs.length : 0,
            },
            window.location.origin
          );
        }
      );
      return;
    }

    if (event.data.type === "CVR_BRIDGE_DISCONNECT") {
      safeSendRuntimeMessage({ type: "CVR_DISCONNECT" }, () => {
        window.postMessage(
          { type: "CVR_BRIDGE_DISCONNECTED", ok: true },
          window.location.origin
        );
      });
    }
  });

  window.postMessage({ type: "CVR_BRIDGE_READY" }, window.location.origin);
}
