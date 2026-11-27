(function () {
  const pipeline = window.ykContentPipeline || null;
  const POLL_INTERVAL_MS = 15000;
  let lastSignature = "";

  const maintenanceBanner = document.createElement("div");
  maintenanceBanner.id = "maintenanceOverlay";
  maintenanceBanner.textContent = "Site is temporarily in maintenance mode.";
  maintenanceBanner.style.cssText =
    "display:none;position:fixed;inset:0;z-index:9999;background:#08111fcc;color:white;padding:32px;font:600 24px sans-serif;backdrop-filter:blur(16px);align-items:center;justify-content:center;text-align:center;";
  document.body.appendChild(maintenanceBanner);

  function applySiteControl(data) {
    if (!data) return;

    if (pipeline) {
      pipeline.applySiteControl(document, data);
    }

    maintenanceBanner.style.display = data.maintenanceMode ? "flex" : "none";
  }

  function applyContentItems(items) {
    if (!pipeline || !Array.isArray(items)) {
      return;
    }

    items.forEach((item) => pipeline.applyContentItem(document, item));
  }

  function buildSignature(payload) {
    return JSON.stringify({
      siteControls: payload?.siteControls || {},
      items: Array.isArray(payload?.items)
        ? payload.items.map((item) => ({
            id: item.id,
            status: item.status,
            updatedAt: item.updatedAt,
            targetPath: item.targetPath,
            textContent: item.textContent,
            externalUrl: item.externalUrl
          }))
        : []
    });
  }

  async function fetchLiveContent() {
    try {
      const response = await fetch(`/api/content/live?ts=${Date.now()}`, {
        cache: "no-store"
      });

      if (!response.ok) {
        return;
      }

      const payload = await response.json();
      const nextSignature = buildSignature(payload);
      if (nextSignature === lastSignature) {
        return;
      }

      lastSignature = nextSignature;
      applySiteControl(payload.siteControls || {});
      applyContentItems(payload.items || []);
    } catch (_error) {
      // Keep the page usable even if admin sync is temporarily unavailable.
    }
  }

  if ("BroadcastChannel" in window) {
    const channel = new BroadcastChannel("yk_admin_channel");
    channel.onmessage = (event) => {
      if (event.data?.type === "SITE_CONTENT_REFRESH") {
        fetchLiveContent();
      }
    };
  }

  window.addEventListener("storage", (event) => {
    if (event.key === "yk_site_controls_refresh") {
      fetchLiveContent();
    }
  });

  fetchLiveContent();
  window.setInterval(fetchLiveContent, POLL_INTERVAL_MS);
})();
