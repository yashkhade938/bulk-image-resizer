/**
 * YK Photo Resize - Real-Time Site Controls & Feature Flags Client
 * Syncs and applies live admin controls (Maintenance Mode, Upload Switches, Content Strings, Announcements, Limits, SEO, Welcome Modal)
 */
(function initSiteControlsClient() {
  const API_ENDPOINT = "/api/site-controls";

  async function fetchAndApplyControls() {
    try {
      const res = await fetch(`${API_ENDPOINT}?_=${Date.now()}`, {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" }
      });
      if (!res.ok) return;
      const data = await res.json();
      const controls = data.controls || data;
      window.YK_SITE_CONTROLS = controls;
      applyControlsToPage(controls);
    } catch (err) {
      console.warn("[Site Controls] Fetch failed:", err);
    }
  }

  function applyControlsToPage(controls) {
    if (!controls) return;

    // 1. Maintenance Mode
    applyMaintenanceMode(Boolean(controls.maintenanceMode));

    // 2. Uploads Enabled
    applyUploadsEnabled(controls.uploadsEnabled !== false);

    // 3. Support Widget Enabled
    applySupportEnabled(controls.supportEnabled !== false);

    // 4. Photo Matcher Access
    applyPhotoMatcherEnabled(controls.enablePhotoMatcher !== false);

    // 5. Rich Announcement Banner
    applyAnnouncementBanner(controls);

    // 6. Homepage Content (on index.html)
    applyHomepageContent(controls);

    // 7. SEO & Meta Tags
    applySeoAndMeta(controls);

    // 8. Workstation Dropzone Limits
    applyWorkstationLimits(controls);

    // 9. Welcome / "What's New" Popup Modal
    applyWelcomeModal(controls);
  }

  function applyMaintenanceMode(isMaintenance) {
    let banner = document.getElementById("yk-maintenance-banner");
    const header = document.querySelector("header");

    if (isMaintenance) {
      if (!banner) {
        banner = document.createElement("div");
        banner.id = "yk-maintenance-banner";
        banner.className = "w-full bg-amber-500 text-slate-950 font-bold py-2.5 px-4 text-center text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-md z-[60]";
        banner.innerHTML = `
          <span class="material-symbols-outlined text-base">warning</span>
          <span>System Notice: Scheduled Maintenance in Progress. Image processing is temporarily paused.</span>
        `;
        if (header) {
          header.prepend(banner);
        } else {
          document.body.prepend(banner);
        }
      }

      // If on workspace, photo-matcher, or bulk-resizer, lock processing controls
      const dropZone = document.getElementById("dropZone") || document.getElementById("bulkDropzone");
      const downloadZipBtn = document.getElementById("downloadZipButton") || document.getElementById("startBulkProcessBtn");
      const fileInput = document.getElementById("fileInput") || document.getElementById("bulkZipFileInput");
      const zipInput = document.getElementById("zipInput");
      const folderInput = document.getElementById("folderInput");

      if (downloadZipBtn) {
        downloadZipBtn.disabled = true;
        downloadZipBtn.title = "Processing is temporarily disabled during maintenance.";
      }
      if (fileInput) fileInput.disabled = true;
      if (zipInput) zipInput.disabled = true;
      if (folderInput) folderInput.disabled = true;

      if (dropZone && !document.getElementById("yk-maintenance-overlay")) {
        const overlay = document.createElement("div");
        overlay.id = "yk-maintenance-overlay";
        overlay.className = "p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 text-xs font-medium text-center my-3 flex items-center justify-center gap-2";
        overlay.innerHTML = '<span class="material-symbols-outlined text-base">build</span> <span>Maintenance Mode Active — New image processing jobs are paused.</span>';
        dropZone.prepend(overlay);
      }
    } else {
      if (banner) banner.remove();
      const overlay = document.getElementById("yk-maintenance-overlay");
      if (overlay) overlay.remove();

      const downloadZipBtn = document.getElementById("downloadZipButton") || document.getElementById("startBulkProcessBtn");
      const fileInput = document.getElementById("fileInput") || document.getElementById("bulkZipFileInput");
      const zipInput = document.getElementById("zipInput");
      const folderInput = document.getElementById("folderInput");

      if (downloadZipBtn) {
        downloadZipBtn.disabled = false;
        downloadZipBtn.removeAttribute("title");
      }
      if (fileInput) fileInput.disabled = false;
      if (zipInput) zipInput.disabled = false;
      if (folderInput) folderInput.disabled = false;
    }
  }

  function applyUploadsEnabled(uploadsEnabled) {
    let uploadWarning = document.getElementById("yk-uploads-disabled-overlay");
    const fileInput = document.getElementById("fileInput") || document.getElementById("bulkZipFileInput");
    const zipInput = document.getElementById("zipInput");
    const folderInput = document.getElementById("folderInput");
    const dropZone = document.getElementById("dropZone") || document.getElementById("bulkDropzone");
    const bulkStartBtn = document.getElementById("startBulkProcessBtn");

    if (!uploadsEnabled) {
      if (fileInput) fileInput.disabled = true;
      if (zipInput) zipInput.disabled = true;
      if (folderInput) folderInput.disabled = true;
      if (bulkStartBtn) bulkStartBtn.disabled = true;

      if (dropZone && !uploadWarning) {
        uploadWarning = document.createElement("div");
        uploadWarning.id = "yk-uploads-disabled-overlay";
        uploadWarning.className = "p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-800 text-xs font-medium text-center my-3 flex items-center justify-center gap-2";
        uploadWarning.innerHTML = '<span class="material-symbols-outlined text-base">block</span> <span>Image uploads are temporarily paused by administrators.</span>';
        dropZone.prepend(uploadWarning);
      }
    } else if (uploadWarning) {
      uploadWarning.remove();
      if (fileInput) fileInput.disabled = false;
      if (zipInput) zipInput.disabled = false;
      if (folderInput) folderInput.disabled = false;
    }
  }

  function applySupportEnabled(supportEnabled) {
    const supportBtn = document.getElementById("supportChaiButton");
    const supportStatus = document.getElementById("supportStatus");
    if (supportBtn) {
      supportBtn.style.display = supportEnabled ? "" : "none";
    }
    if (supportStatus) {
      supportStatus.style.display = supportEnabled ? "" : "none";
    }
  }

  function applyPhotoMatcherEnabled(enabled) {
    const isMatcherPage = window.location.pathname.includes("photo-matcher");
    if (!enabled && isMatcherPage) {
      const mainShell = document.querySelector("main");
      if (mainShell && !document.getElementById("yk-matcher-disabled-card")) {
        const card = document.createElement("div");
        card.id = "yk-matcher-disabled-card";
        card.className = "max-w-xl mx-auto my-16 p-8 rounded-2xl bg-surface-container-high border border-outline-variant text-center space-y-4";
        card.innerHTML = `
          <div class="w-12 h-12 rounded-full bg-amber-500/20 text-amber-600 flex items-center justify-center mx-auto">
            <span class="material-symbols-outlined text-2xl">construction</span>
          </div>
          <h2 class="text-xl font-bold font-headline">Photo Matcher Temporarily Offline</h2>
          <p class="text-xs text-on-surface-variant">The Photo Matcher tool is undergoing scheduled enhancements. Please use the Workstation or check back soon.</p>
          <a href="/workspace" class="inline-block px-5 py-2.5 bg-primary text-white rounded-full text-xs font-semibold no-underline">Go to Workstation</a>
        `;
        mainShell.innerHTML = "";
        mainShell.appendChild(card);
      }
    }
  }

  function applyAnnouncementBanner(controls) {
    let taglineBanner = document.getElementById("yk-tagline-notice-bar");
    const header = document.querySelector("header");
    const text = controls.siteTagline || "";

    if (text && text.trim()) {
      const type = controls.announcementType || "info";
      const colorMap = {
        info: "bg-primary text-on-primary",
        warning: "bg-amber-500 text-slate-950 font-semibold",
        alert: "bg-red-600 text-white font-semibold",
        success: "bg-emerald-600 text-white font-semibold"
      };
      const typeClass = colorMap[type] || colorMap.info;

      if (!taglineBanner) {
        taglineBanner = document.createElement("div");
        taglineBanner.id = "yk-tagline-notice-bar";
        if (header) {
          header.appendChild(taglineBanner);
        } else {
          document.body.prepend(taglineBanner);
        }
      }

      taglineBanner.className = `w-full ${typeClass} py-2 px-4 text-center text-xs font-medium tracking-wide flex items-center justify-center gap-3 shadow-sm transition-all`;

      let ctaHtml = "";
      if (controls.announcementLink && controls.announcementLink.trim()) {
        const ctaLabel = controls.announcementCta || "Learn More →";
        ctaHtml = `<a href="${escapeHtml(controls.announcementLink)}" class="ml-2 px-2.5 py-0.5 rounded-full bg-white/20 hover:bg-white/30 text-current text-[11px] font-bold no-underline transition-colors">${escapeHtml(ctaLabel)}</a>`;
      }

      taglineBanner.innerHTML = `
        <span class="material-symbols-outlined text-sm">campaign</span>
        <span>${escapeHtml(text)}</span>
        ${ctaHtml}
      `;
    } else if (taglineBanner) {
      taglineBanner.remove();
    }
  }

  function applyHomepageContent(controls) {
    const isHomePage = window.location.pathname === "/" || window.location.pathname === "/index.html" || window.location.pathname === "";
    if (!isHomePage) return;

    if (controls.homepageHeadline && controls.homepageHeadline.trim()) {
      const heroH1 = document.getElementById("heroHeadline") || document.querySelector("h1.font-headline");
      if (heroH1) heroH1.innerHTML = escapeHtml(controls.homepageHeadline);
    }

    if (controls.homepageDescription && controls.homepageDescription.trim()) {
      const heroP = document.getElementById("heroDescription") || document.querySelector("section p.font-body");
      if (heroP) heroP.textContent = controls.homepageDescription;
    }
  }

  function applySeoAndMeta(controls) {
    if (controls.siteMetaTitle && controls.siteMetaTitle.trim()) {
      document.title = controls.siteMetaTitle;
    }

    let robotsMeta = document.querySelector('meta[name="robots"]');
    if (controls.enableSearchIndexing === false) {
      if (!robotsMeta) {
        robotsMeta = document.createElement("meta");
        robotsMeta.name = "robots";
        document.head.appendChild(robotsMeta);
      }
      robotsMeta.content = "noindex, nofollow";
    } else if (robotsMeta && robotsMeta.content.includes("noindex")) {
      robotsMeta.content = "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";
    }
  }

  function applyWorkstationLimits(controls) {
    const maxFiles = Number(controls.maxFilesPerBatch || 30000);
    const maxMB = Number(controls.maxFileSizeMB || 25);
    const allowed = Array.isArray(controls.allowedFormats) ? controls.allowedFormats : ["jpg", "jpeg", "png", "webp"];

    // Store in window for dropzone validation in app.js
    window.YK_UPLOAD_CONFIG = {
      maxFiles,
      maxMB,
      allowedFormats: allowed
    };
  }

  function applyWelcomeModal(controls) {
    if (!controls.enableWelcomeModal) {
      const existing = document.getElementById("yk-welcome-modal");
      if (existing) existing.remove();
      return;
    }

    // Only show welcome modal on the landing page (/, /index.html), never inside the workstation (/workspace) or tools
    const path = window.location.pathname.toLowerCase();
    const isLandingPage = path === "/" || path === "/index.html" || path === "";
    if (!isLandingPage) {
      return;
    }

    const title = controls.welcomeModalTitle || "What's New in YK Photo Resize";
    const body = controls.welcomeModalBody || "";
    if (!title && !body) return;

    const frequency = controls.welcomeModalFrequency || "once_per_session";
    const dismissKey = `yk_welcome_modal_${hashString(title + body)}`;

    if (frequency === "once_per_session" && sessionStorage.getItem(dismissKey)) {
      return;
    }
    if (frequency === "once_ever" && localStorage.getItem(dismissKey)) {
      return;
    }

    if (document.getElementById("yk-welcome-modal")) return;

    const modal = document.createElement("div");
    modal.id = "yk-welcome-modal";
    modal.className = "fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md transition-opacity duration-300";

    const ctaLabel = controls.welcomeModalCtaLabel || "Explore Workstation →";
    const ctaLink = controls.welcomeModalCtaLink || "";
    let actionBtnHtml = `<button id="yk-welcome-modal-close" type="button" class="px-6 py-2.5 bg-primary text-white font-semibold text-xs rounded-full hover:bg-primary-container transition-all">Got it</button>`;
    
    if (ctaLink) {
      actionBtnHtml = `
        <div class="flex items-center gap-3">
          <button id="yk-welcome-modal-close" type="button" class="px-4 py-2.5 text-xs text-on-surface-variant hover:text-on-surface font-medium transition-colors">Dismiss</button>
          <a href="${escapeHtml(ctaLink)}" id="yk-welcome-modal-cta" class="px-6 py-2.5 bg-primary text-white font-semibold text-xs rounded-full hover:bg-primary-container transition-all no-underline shadow-md">${escapeHtml(ctaLabel)}</a>
        </div>
      `;
    }

    modal.innerHTML = `
      <div class="bg-surface rounded-2xl max-w-lg w-full border border-outline-variant p-6 md:p-8 space-y-6 shadow-2xl relative transform animate-in fade-in zoom-in-95 duration-200">
        <button id="yk-welcome-modal-x" type="button" class="absolute top-4 right-4 p-2 text-on-surface-variant hover:text-on-surface rounded-full hover:bg-surface-container transition-colors">
          <span class="material-symbols-outlined text-lg">close</span>
        </button>
        
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center">
            <span class="material-symbols-outlined text-xl">auto_awesome</span>
          </div>
          <div>
            <span class="text-[10px] font-mono uppercase text-secondary tracking-wider font-semibold">Announcement</span>
            <h3 class="text-lg md:text-xl font-bold font-headline text-on-surface">${escapeHtml(title)}</h3>
          </div>
        </div>

        <div class="text-xs md:text-sm text-on-surface-variant leading-relaxed space-y-2 whitespace-pre-line font-body">${escapeHtml(body)}</div>

        <div class="flex items-center justify-end pt-2 border-t border-outline-variant/30">
          ${actionBtnHtml}
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const closeHandler = () => {
      if (frequency === "once_per_session") sessionStorage.setItem(dismissKey, "true");
      if (frequency === "once_ever") localStorage.setItem(dismissKey, "true");
      modal.remove();
    };

    modal.querySelector("#yk-welcome-modal-close")?.addEventListener("click", closeHandler);
    modal.querySelector("#yk-welcome-modal-x")?.addEventListener("click", closeHandler);
    modal.querySelector("#yk-welcome-modal-cta")?.addEventListener("click", closeHandler);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeHandler();
    });
  }

  function hashString(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = ((hash << 5) - hash) + str.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash).toString(36);
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str || "";
    return div.innerHTML;
  }

  // Real-time synchronization: listen for admin changes from other tabs
  window.addEventListener("storage", (e) => {
    if (e.key === "yk_site_controls_refresh") {
      fetchAndApplyControls();
    }
  });

  if ("BroadcastChannel" in window) {
    const channel = new BroadcastChannel("yk_admin_channel");
    channel.onmessage = (event) => {
      if (event.data?.type === "SITE_CONTENT_REFRESH" || event.data?.type === "SITE_CONTROLS_REFRESH") {
        fetchAndApplyControls();
      }
    };
  }

  // Lightweight telemetry heartbeat so Admin Panel reflects live page activity
  function sendTelemetryHeartbeat() {
    try {
      fetch("/api/telemetry/heartbeat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ page: window.location.pathname }),
      }).catch(() => {});
    } catch (_err) {}
  }

  // Seamless Admin Panel quick-jump pill (only visible when an admin session exists locally)
  function renderAdminQuickLink() {
    if (window.location.pathname.startsWith("/admin")) return;
    const hasAdminSession = Boolean(
      sessionStorage.getItem("yk_session_id") || localStorage.getItem("yk_session_id")
    );
    if (!hasAdminSession || document.getElementById("yk-admin-quick-pill")) return;

    const link = document.createElement("a");
    link.id = "yk-admin-quick-pill";
    link.href = "/admin/dashboard";
    link.textContent = "Admin Panel →";
    link.style.cssText =
      "position:fixed;right:18px;bottom:18px;z-index:9998;padding:9px 14px;border-radius:999px;background:#0f172a;color:#38bdf8;border:1px solid rgba(56,189,248,0.4);font:600 12px/1 system-ui,sans-serif;text-decoration:none;box-shadow:0 10px 25px rgba(2,6,23,0.28);";
    document.body.appendChild(link);
  }

  // Also sync when user focuses back on the tab
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      fetchAndApplyControls();
    }
  });

  // Periodic poll every 10 seconds to ensure fresh state
  setInterval(fetchAndApplyControls, 10000);
  setInterval(sendTelemetryHeartbeat, 30000);

  // Global manual refresh trigger
  window.refreshSiteControls = fetchAndApplyControls;

  // Initial load
  const boot = () => {
    fetchAndApplyControls();
    sendTelemetryHeartbeat();
    renderAdminQuickLink();
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
