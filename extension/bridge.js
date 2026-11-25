if (!window.__cvrBridgeInitialized) {
  window.__cvrBridgeInitialized = true;
  document.documentElement.dataset.cvrExtension = "ready";

  window.addEventListener("message", (event) => {
    if (
      event.source !== window ||
      event.origin !== window.location.origin ||
      !event.data ||
      typeof event.data !== "object"
    ) {
      return;
    }

    if (event.data.type === "CVR_BRIDGE_PING") {
      chrome.runtime.sendMessage({ type: "CVR_GET_STATE" }, (res) => {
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

      chrome.runtime.sendMessage(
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
      chrome.runtime.sendMessage({ type: "CVR_DISCONNECT" }, () => {
        window.postMessage(
          { type: "CVR_BRIDGE_DISCONNECTED", ok: true },
          window.location.origin
        );
      });
    }
  });
}
