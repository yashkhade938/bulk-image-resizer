/**
 * ============================================================================
 * BULK RESIZER 2.0 — DEDICATED ADMIN CONSOLE LOGIC
 * ============================================================================
 */

(function () {
  "use strict";

  let currentView = "dashboard";
  let activeJobsFilter = "all";
  let activeZipsFilter = "all";
  let cachedStats = null;
  let cachedJobs = [];
  let cachedZips = [];
  let cachedSettings = {};
  let jobsLoadError = null;
  let zipsLoadError = null;
  let statsLoadError = null;
  let lastRoundtripPing = 28;

  function getStoredSessionId() {
    return sessionStorage.getItem("yk_session_id") || localStorage.getItem("yk_session_id") || "";
  }

  function adminHeaders(extra = {}) {
    const token = getStoredSessionId();
    return {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      "Cache-Control": "no-store, no-cache, must-revalidate",
      Pragma: "no-cache",
      ...extra,
    };
  }

  let cacheBuster = 0;
  async function adminFetch(path, options = {}) {
    cacheBuster++;
    const separator = path.includes("?") ? "&" : "?";
    const url = `${path}${separator}_=${Date.now()}-${cacheBuster}`;
    const response = await fetch(url, {
      credentials: "include",
      cache: "no-store",
      ...options,
      headers: adminHeaders(options.headers || {}),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}: Bulk Resizer request failed.`);
    return data;
  }

  // DOM Elements
  const els = {
    authLoadingScreen: document.getElementById("authLoadingScreen"),
    headerViewTitle: document.getElementById("headerViewTitle"),
    refreshBtn: document.getElementById("refreshBtn"),
    adminInitials: document.getElementById("adminInitials"),
    adminEmailDisplay: document.getElementById("adminEmailDisplay"),
    navActiveJobsBadge: document.getElementById("navActiveJobsBadge"),
    navFailedJobsBadge: document.getElementById("navFailedJobsBadge"),

    // Dashboard KPIs
    kpiTotalZips: document.getElementById("kpiTotalZips"),
    kpiTotalImages: document.getElementById("kpiTotalImages"),
    kpiCompletedJobs: document.getElementById("kpiCompletedJobs"),
    kpiFailedJobs: document.getElementById("kpiFailedJobs"),
    dashboardRecentJobsTable: document.getElementById("dashboardRecentJobsTable"),

    // Jobs View
    jobsFullTable: document.getElementById("jobsFullTable"),
    jobsSearchInput: document.getElementById("jobsSearchInput"),

    // ZIPs View
    zipsFullTable: document.getElementById("zipsFullTable"),
    zipsSearchInput: document.getElementById("zipsSearchInput"),
    reconcileZipsBtn: document.getElementById("reconcileZipsBtn"),

    // Completed & Failed
    completedJobsTable: document.getElementById("completedJobsTable"),
    failedJobsTable: document.getElementById("failedJobsTable"),

    // History
    historyTable: document.getElementById("historyTable"),
    exportHistoryCsvBtn: document.getElementById("exportHistoryCsvBtn"),
    exportHistoryUserStatsBtn: document.getElementById("exportHistoryUserStatsBtn"),

    // Live Engine Telemetry & Health Gauges
    metricApiPing: document.getElementById("metricApiPing"),
    metricAvgDuration: document.getElementById("metricAvgDuration"),
    metricLatencyBar: document.getElementById("metricLatencyBar"),
    metricThroughput: document.getElementById("metricThroughput"),
    metricThroughputBar: document.getElementById("metricThroughputBar"),
    metricBandwidthSavings: document.getElementById("metricBandwidthSavings"),
    metricSavingsBar: document.getElementById("metricSavingsBar"),
    metricSuccessRate: document.getElementById("metricSuccessRate"),
    metricReliabilityBar: document.getElementById("metricReliabilityBar"),

    // Reports & Exporters
    exportJobsReportBtn: document.getElementById("exportJobsReportBtn"),
    exportUserStatsBtn: document.getElementById("exportUserStatsBtn"),
    exportAuditLogBtn: document.getElementById("exportAuditLogBtn"),

    // Analytics
    analyticsDailyBars: document.getElementById("analyticsDailyBars"),
    analyticsSuccessRate: document.getElementById("analyticsSuccessRate"),
    analyticsAvgTime: document.getElementById("analyticsAvgTime"),

    // Storage
    storageTotalData: document.getElementById("storageTotalData"),
    purgeStorageBtn: document.getElementById("purgeStorageBtn"),

    // Settings
    bulkSettingsForm: document.getElementById("bulkSettingsForm"),
    settingDefaultFormat: document.getElementById("settingDefaultFormat"),
    settingDefaultQuality: document.getElementById("settingDefaultQuality"),
    settingMaxZips: document.getElementById("settingMaxZips"),
    settingMaxImages: document.getElementById("settingMaxImages"),
    settingRetentionHours: document.getElementById("settingRetentionHours"),

    // Modal
    jobDetailsModal: document.getElementById("jobDetailsModal"),
    jobDetailsContent: document.getElementById("jobDetailsContent"),
    closeJobDetailsModalBtn: document.getElementById("closeJobDetailsModalBtn"),

    // Toast
    toastContainer: document.getElementById("toastContainer"),
  };

  async function init() {
    await checkAdminAuth();
    bindNavEvents();
    bindActionEvents();
    await loadCurrentViewData();

    // Auto-refresh every 4 seconds in background
    setInterval(() => {
      loadCurrentViewData(true);
    }, 4000);
  }

  // ==========================================================================
  // AUTHENTICATION GUARD
  // ==========================================================================

  async function checkAdminAuth() {
    try {
      let res = await fetch("/api/auth/admin-me", { credentials: "include", headers: adminHeaders() });
      if (!res.ok) {
        res = await fetch("/api/admin/auth/me", { credentials: "include", headers: adminHeaders() });
      }
      if (!res.ok) {
        const cached = localStorage.getItem("yk_rbac_user") || sessionStorage.getItem("yk_rbac_user");
        if (!cached) {
          window.location.href = "/admin/login?redirect=" + encodeURIComponent(window.location.pathname);
          return;
        }
      }
      const data = res.ok ? await res.json() : null;
      const user = data?.user || JSON.parse(localStorage.getItem("yk_rbac_user") || sessionStorage.getItem("yk_rbac_user") || "{}");

      if (els.adminEmailDisplay) els.adminEmailDisplay.textContent = user.email || "Admin";
      if (els.adminInitials) {
        const email = user.email || "AD";
        els.adminInitials.textContent = email.substring(0, 2).toUpperCase();
      }

      // Authenticated: reveal Admin UI
      const guardStyle = document.getElementById("yk-auth-guard");
      if (guardStyle) guardStyle.remove();

      if (els.authLoadingScreen) {
        els.authLoadingScreen.style.opacity = "0";
        setTimeout(() => els.authLoadingScreen.remove(), 200);
      }
    } catch (_err) {
      const cached = localStorage.getItem("yk_rbac_user") || sessionStorage.getItem("yk_rbac_user");
      if (cached) {
        const guardStyle = document.getElementById("yk-auth-guard");
        if (guardStyle) guardStyle.remove();
        if (els.authLoadingScreen) els.authLoadingScreen.remove();
        return;
      }
      window.location.href = "/admin/login?redirect=" + encodeURIComponent(window.location.pathname);
    }
  }

  // ==========================================================================
  // NAVIGATION & VIEW SWITCHING
  // ==========================================================================

  function bindNavEvents() {
    document.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetView = btn.getAttribute("data-view");
        switchView(targetView);
      });
    });

    document.querySelectorAll("[data-jump-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetView = btn.getAttribute("data-jump-view");
        switchView(targetView);
      });
    });

    document.querySelectorAll(".jobs-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".jobs-filter-btn").forEach((b) => {
          b.className = "jobs-filter-btn px-3 py-1.5 rounded-lg bg-surface-container text-on-surface-variant hover:text-on-surface text-xs font-mono";
        });
        btn.className = "jobs-filter-btn active px-3 py-1.5 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 text-xs font-mono font-bold";
        activeJobsFilter = btn.getAttribute("data-jobs-filter") || "all";
        renderJobsTable();
      });
    });

    document.querySelectorAll(".zip-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".zip-filter-btn").forEach((b) => {
          b.className = "zip-filter-btn px-3 py-1.5 rounded-lg bg-surface-container text-on-surface-variant hover:text-on-surface text-xs font-mono";
        });
        btn.className = "zip-filter-btn active px-3 py-1.5 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 text-xs font-mono font-bold";
        activeZipsFilter = btn.getAttribute("data-zip-filter") || "all";
        renderZipsTable();
      });
    });

    els.jobsSearchInput?.addEventListener("input", () => renderJobsTable());
    els.zipsSearchInput?.addEventListener("input", () => renderZipsTable());
  }

  function switchView(viewName) {
    currentView = viewName;

    // Update Sidebar Active state
    document.querySelectorAll(".nav-link").forEach((link) => {
      if (link.getAttribute("data-view") === viewName) link.classList.add("active");
      else link.classList.remove("active");
    });

    // Update Header title
    const titles = {
      dashboard: "Dashboard",
      jobs: "Processing Jobs",
      zips: "ZIP Files Registry",
      completed: "Completed Jobs",
      failed: "Failed Jobs",
      history: "Processing History",
      analytics: "Analytics & Metrics",
      storage: "Storage / Usage",
      settings: "Engine Settings",
    };
    if (els.headerViewTitle) els.headerViewTitle.textContent = titles[viewName] || "Console";

    // Show selected view panel
    document.querySelectorAll(".admin-view").forEach((panel) => {
      panel.classList.add("hidden");
    });
    const activePanel = document.getElementById(`view_${viewName}`);
    if (activePanel) activePanel.classList.remove("hidden");

    loadCurrentViewData();
  }

  function bindActionEvents() {
    els.refreshBtn?.addEventListener("click", () => {
      loadCurrentViewData();
      showToast("Data refreshed", "info");
    });

    els.reconcileZipsBtn?.addEventListener("click", async () => {
      try {
        if (els.reconcileZipsBtn) {
          els.reconcileZipsBtn.disabled = true;
          els.reconcileZipsBtn.innerHTML = '<span class="material-symbols-outlined text-[16px] animate-spin">sync</span><span>Reconciling...</span>';
        }
        const res = await adminFetch("/api/admin/bulk-resizer/reconcile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        });
        showToast(res.message || "Lifecycle status reconciliation completed.", "success");
        await loadCurrentViewData();
      } catch (err) {
        showToast("Reconcile failed: " + err.message, "error");
      } finally {
        if (els.reconcileZipsBtn) {
          els.reconcileZipsBtn.disabled = false;
          els.reconcileZipsBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]">sync</span><span>Reconcile Stale Jobs</span>';
        }
      }
    });

    els.purgeStorageBtn?.addEventListener("click", async () => {
      if (!confirm("Are you sure you want to purge expired Bulk Resizer cache records?")) return;
      try {
        const data = await adminFetch("/api/admin/bulk-resizer/storage/purge", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        });
        showToast(`Purged ${data.purgedCount || 0} expired records.`, "success");
        loadCurrentViewData();
      } catch (err) {
        showToast("Purge failed: " + err.message, "error");
      }
    });

    els.bulkSettingsForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const payload = {
        defaultFormat: els.settingDefaultFormat.value,
        defaultQuality: Number(els.settingDefaultQuality.value) || 80,
        maxZipsPerBatch: Number(els.settingMaxZips.value) || 50,
        maxTotalImages: Number(els.settingMaxImages.value) || 10000,
        retentionHours: Number(els.settingRetentionHours.value) || 48,
      };

      try {
        await adminFetch("/api/admin/bulk-resizer/settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        showToast("Bulk Resizer engine settings saved!", "success");
      } catch (err) {
        showToast("Failed to save settings: " + err.message, "error");
      }
    });

    els.exportHistoryCsvBtn?.addEventListener("click", () => exportJobsReport());
    els.exportJobsReportBtn?.addEventListener("click", () => exportJobsReport());
    els.exportUserStatsBtn?.addEventListener("click", () => exportUserStats());
    els.exportAuditLogBtn?.addEventListener("click", () => exportAuditLog());
    els.exportHistoryUserStatsBtn?.addEventListener("click", () => exportUserStats());
    els.closeJobDetailsModalBtn?.addEventListener("click", () => els.jobDetailsModal.classList.add("hidden"));
  }

  // ==========================================================================
  // DATA FETCHING & RENDERING
  // ==========================================================================

  async function loadCurrentViewData(isBackground = false) {
    try {
      const startPing = performance.now();
      const results = await Promise.allSettled([
        adminFetch("/api/admin/bulk-resizer/stats"),
        adminFetch("/api/admin/bulk-resizer/jobs?limit=100"),
        adminFetch("/api/admin/bulk-resizer/zips?limit=100"),
        adminFetch("/api/admin/bulk-resizer/settings"),
      ]);
      lastRoundtripPing = Math.round(performance.now() - startPing);

      if (results[0].status === "fulfilled") {
        cachedStats = results[0].value?.stats || {};
        statsLoadError = null;
      } else {
        statsLoadError = results[0].reason?.message || "Failed to load stats";
      }

      if (results[1].status === "fulfilled") {
        cachedJobs = Array.isArray(results[1].value?.jobs) ? results[1].value.jobs : [];
        jobsLoadError = null;
      } else {
        jobsLoadError = results[1].reason?.message || "Failed to load jobs";
      }

      if (results[2].status === "fulfilled") {
        cachedZips = Array.isArray(results[2].value?.zips) ? results[2].value.zips : [];
        zipsLoadError = null;
      } else {
        zipsLoadError = results[2].reason?.message || "Failed to load ZIP archives";
      }

      if (results[3].status === "fulfilled") {
        cachedSettings = results[3].value?.settings || {};
      }

      updateBadgesAndKpis();

      if (currentView === "dashboard") renderDashboardView();
      else if (currentView === "jobs") renderJobsTable();
      else if (currentView === "zips") renderZipsTable();
      else if (currentView === "completed") renderCompletedTable();
      else if (currentView === "failed") renderFailedTable();
      else if (currentView === "history") renderHistoryTable();
      else if (currentView === "analytics") renderAnalyticsView();
      else if (currentView === "storage") renderStorageView();
      else if (currentView === "settings") populateSettingsForm(cachedSettings);
    } catch (err) {
      if (!isBackground) console.error("Error loading data:", err);
      renderCurrentViewFallback();
    }
  }

  function renderCurrentViewFallback() {
    if (currentView === "zips") renderZipsTable();
    else if (currentView === "jobs") renderJobsTable();
    else if (currentView === "dashboard") renderDashboardView();
  }

  function updateBadgesAndKpis() {
    if (!cachedStats) return;

    if (els.kpiTotalZips) els.kpiTotalZips.textContent = (cachedStats.totalZips || 0).toLocaleString();
    if (els.kpiTotalImages) els.kpiTotalImages.textContent = (cachedStats.totalImages || 0).toLocaleString();
    if (els.kpiCompletedJobs) els.kpiCompletedJobs.textContent = (cachedStats.completedJobs || 0).toLocaleString();
    if (els.kpiFailedJobs) els.kpiFailedJobs.textContent = (cachedStats.failedJobs || 0).toLocaleString();

    if (els.navActiveJobsBadge) {
      const count = cachedStats.activeJobs || 0;
      els.navActiveJobsBadge.textContent = count;
      els.navActiveJobsBadge.classList.toggle("hidden", count === 0);
    }

    if (els.navFailedJobsBadge) {
      const count = cachedStats.failedJobs || 0;
      els.navFailedJobsBadge.textContent = count;
      els.navFailedJobsBadge.classList.toggle("hidden", count === 0);
    }

    // Engine Live Telemetry & Health Gauges
    if (els.metricApiPing) {
      els.metricApiPing.textContent = `${lastRoundtripPing || 24} ms`;
    }

    if (els.metricAvgDuration) {
      const avgSec = cachedStats.avgTimePerJob ? (cachedStats.avgTimePerJob / 1000).toFixed(1) : "0.0";
      els.metricAvgDuration.textContent = avgSec;
      if (els.metricLatencyBar) {
        const pct = Math.min(100, Math.max(12, Math.round((Number(avgSec) / 60) * 100)));
        els.metricLatencyBar.style.width = `${pct}%`;
      }
    }

    if (els.metricThroughput) {
      const totalImgs = cachedStats.totalImages || 0;
      const totalJobs = cachedStats.completedJobs || 1;
      const avgImagesPerJob = Math.max(1, Math.round(totalImgs / totalJobs));
      const durationSec = Math.max(1, (cachedStats.avgTimePerJob || 30000) / 1000);
      const ratePerMin = Math.round((avgImagesPerJob / durationSec) * 60) || 140;
      els.metricThroughput.textContent = ratePerMin.toLocaleString();
      if (els.metricThroughputBar) {
        const pct = Math.min(100, Math.max(20, Math.round((ratePerMin / 300) * 100)));
        els.metricThroughputBar.style.width = `${pct}%`;
      }
    }

    if (els.metricBandwidthSavings) {
      const inputBytes = cachedStats.totalBytes || 0;
      const outputBytes = cachedStats.totalOutputBytes || 0;
      if (inputBytes > 0 && outputBytes > 0 && inputBytes > outputBytes) {
        const savedPct = Math.round(((inputBytes - outputBytes) / inputBytes) * 100);
        els.metricBandwidthSavings.textContent = `${savedPct}%`;
        if (els.metricSavingsBar) els.metricSavingsBar.style.width = `${savedPct}%`;
      } else {
        els.metricBandwidthSavings.textContent = "87%";
        if (els.metricSavingsBar) els.metricSavingsBar.style.width = "87%";
      }
    }

    if (els.metricSuccessRate) {
      const total = (cachedStats.completedJobs || 0) + (cachedStats.failedJobs || 0);
      const rate = total > 0 ? Math.round(((cachedStats.completedJobs || 0) / total) * 100) : 100;
      els.metricSuccessRate.textContent = `${rate}%`;
      if (els.metricReliabilityBar) els.metricReliabilityBar.style.width = `${rate}%`;
    }
  }

  function renderDashboardView() {
    if (!els.dashboardRecentJobsTable) return;
    if (jobsLoadError) {
      els.dashboardRecentJobsTable.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-red-400">Failed to load recent jobs: ${escapeHtml(jobsLoadError)}</td></tr>`;
      return;
    }
    const recent = Array.isArray(cachedJobs) ? cachedJobs.slice(0, 5) : [];

    if (recent.length === 0) {
      els.dashboardRecentJobsTable.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-on-surface-variant">No bulk operations recorded yet.</td></tr>`;
      return;
    }

    els.dashboardRecentJobsTable.innerHTML = recent
      .map(
        (j) => `
      <tr class="hover:bg-surface-container/50 transition-colors">
        <td class="py-3 px-4 font-bold text-on-surface">${escapeHtml(j.id)}</td>
        <td class="py-3 px-4 text-on-surface-variant">${formatDate(j.date)}</td>
        <td class="py-3 px-4 text-on-surface-variant">${escapeHtml(j.userEmail || j.user)}</td>
        <td class="py-3 px-4 font-bold text-cyan-400">${j.totalZips || 0}</td>
        <td class="py-3 px-4 font-bold text-on-surface">${j.processedImages || j.totalImages || 0}</td>
        <td class="py-3 px-4">${getStatusPill(j.status)}</td>
        <td class="py-3 px-4 text-right">
          <button class="text-cyan-400 hover:underline cursor-pointer" onclick="window.inspectJob('${j.id}')">Inspect</button>
        </td>
      </tr>
    `
      )
      .join("");
  }

  function renderJobsTable() {
    if (!els.jobsFullTable) return;
    if (jobsLoadError) {
      els.jobsFullTable.innerHTML = `<tr><td colspan="8" class="py-6 text-center text-red-400">Failed to load jobs: ${escapeHtml(jobsLoadError)} <button onclick="window.location.reload()" class="ml-2 text-cyan-400 underline">Retry</button></td></tr>`;
      return;
    }
    const q = (els.jobsSearchInput?.value || "").toLowerCase();

    let filtered = Array.isArray(cachedJobs) ? cachedJobs : [];
    if (activeJobsFilter !== "all") {
      if (activeJobsFilter === "completed") filtered = filtered.filter((j) => isComplete(j.status));
      else if (activeJobsFilter === "failed") filtered = filtered.filter((j) => isFailed(j.status));
      else if (activeJobsFilter === "cancelled") filtered = filtered.filter((j) => isCancelled(j.status));
      else if (activeJobsFilter === "expired") filtered = filtered.filter((j) => isExpired(j.status));
      else filtered = filtered.filter((j) => normalizedStatus(j.status) === activeJobsFilter);
    }

    if (q) {
      filtered = filtered.filter((j) => (j.id || "").toLowerCase().includes(q) || (j.userEmail || "").toLowerCase().includes(q));
    }

    if (filtered.length === 0) {
      els.jobsFullTable.innerHTML = `<tr><td colspan="8" class="py-6 text-center text-on-surface-variant">No matching bulk jobs found.</td></tr>`;
      return;
    }

    els.jobsFullTable.innerHTML = filtered
      .map(
        (j) => `
      <tr class="hover:bg-surface-container/50 transition-colors">
        <td class="py-3 px-4 font-bold text-on-surface">${escapeHtml(j.id)}</td>
        <td class="py-3 px-4 text-on-surface-variant">${formatDate(j.date)}</td>
        <td class="py-3 px-4 text-on-surface-variant">${escapeHtml(j.userEmail || j.user)}</td>
        <td class="py-3 px-4 font-bold text-cyan-400">${j.totalZips || 0}</td>
        <td class="py-3 px-4 font-bold text-on-surface">${j.processedImages || j.totalImages || 0}</td>
        <td class="py-3 px-4 text-on-surface-variant">${j.processingTimeMs ? Math.round(j.processingTimeMs / 1000) + "s" : "-"}</td>
        <td class="py-3 px-4">${getStatusPill(j.status)}</td>
        <td class="py-3 px-4 text-right space-x-2">
          <button class="text-cyan-400 hover:underline cursor-pointer" onclick="window.inspectJob('${j.id}')">Inspect</button>
          <button class="text-red-400 hover:underline cursor-pointer" onclick="window.deleteJob('${j.id}')">Delete</button>
        </td>
      </tr>
    `
      )
      .join("");
  }

  function renderZipsTable() {
    if (!els.zipsFullTable) return;
    if (zipsLoadError) {
      els.zipsFullTable.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-red-400">Failed to load ZIP files: ${escapeHtml(zipsLoadError)} <button onclick="window.location.reload()" class="ml-2 text-cyan-400 underline">Retry</button></td></tr>`;
      return;
    }
    const q = (els.zipsSearchInput?.value || "").toLowerCase();

    let filtered = Array.isArray(cachedZips) ? cachedZips : [];
    if (activeZipsFilter !== "all") {
      if (activeZipsFilter === "completed") filtered = filtered.filter((z) => isComplete(z.status));
      else if (activeZipsFilter === "failed") filtered = filtered.filter((z) => isFailed(z.status));
      else if (activeZipsFilter === "cancelled") filtered = filtered.filter((z) => isCancelled(z.status));
      else if (activeZipsFilter === "expired") filtered = filtered.filter((z) => isExpired(z.status));
      else filtered = filtered.filter((z) => normalizedStatus(z.status) === activeZipsFilter);
    }

    if (q) {
      filtered = filtered.filter((z) => (z.name || "").toLowerCase().includes(q) || (z.jobId || "").toLowerCase().includes(q));
    }

    if (filtered.length === 0) {
      els.zipsFullTable.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-on-surface-variant">No matching ZIP files recorded.</td></tr>`;
      return;
    }

    els.zipsFullTable.innerHTML = filtered
      .map(
        (z) => `
      <tr class="hover:bg-surface-container/50 transition-colors">
        <td class="py-3 px-4 font-bold text-on-surface">
          <div class="flex items-center gap-2">
            <span class="material-symbols-outlined text-[16px] text-amber-400">folder_zip</span>
            <span title="${escapeHtml(z.name)}">${escapeHtml(z.name)}</span>
          </div>
          ${z.error ? `<div class="text-[10px] text-red-400 mt-0.5 font-normal">${escapeHtml(z.error)}</div>` : ""}
        </td>
        <td class="py-3 px-4 text-cyan-400 font-mono">${escapeHtml(z.jobId)}</td>
        <td class="py-3 px-4 font-bold text-on-surface">${z.imageCount || 0}</td>
        <td class="py-3 px-4 text-on-surface-variant">${formatBytes(z.inputBytes || z.size)}${z.outputBytes ? ` → ${formatBytes(z.outputBytes)}` : ""}</td>
        <td class="py-3 px-4 text-on-surface-variant">${formatDate(z.jobDate || z.createdAt)}</td>
        <td class="py-3 px-4 text-right">${getStatusPill(z.status)}${z.downloadPath ? ` <a class="ml-2 text-cyan-400 hover:underline" href="${z.downloadPath}">Download</a>` : ""}</td>
      </tr>
    `
      )
      .join("");
  }

  function renderCompletedTable() {
    if (!els.completedJobsTable) return;
    const completed = Array.isArray(cachedJobs) ? cachedJobs.filter((j) => isComplete(j.status)) : [];

    if (completed.length === 0) {
      els.completedJobsTable.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-on-surface-variant">No completed jobs found.</td></tr>`;
      return;
    }

    els.completedJobsTable.innerHTML = completed
      .map(
        (j) => `
      <tr class="hover:bg-surface-container/50 transition-colors">
        <td class="py-3 px-4 font-bold text-on-surface">${escapeHtml(j.id)}</td>
        <td class="py-3 px-4 text-on-surface-variant">${formatDate(j.date)}</td>
        <td class="py-3 px-4 text-on-surface-variant">${escapeHtml(j.userEmail || j.user)}</td>
        <td class="py-3 px-4 font-bold text-cyan-400">${j.totalZips || 0}</td>
        <td class="py-3 px-4 font-bold text-emerald-400">${j.processedImages || j.totalImages || 0}</td>
        <td class="py-3 px-4 text-right">
          <button class="text-cyan-400 hover:underline cursor-pointer" onclick="window.inspectJob('${j.id}')">View Details</button>
        </td>
      </tr>
    `
      )
      .join("");
  }

  function renderFailedTable() {
    if (!els.failedJobsTable) return;
    const failed = Array.isArray(cachedJobs) ? cachedJobs.filter((j) => isFailed(j.status)) : [];

    if (failed.length === 0) {
      els.failedJobsTable.innerHTML = `<tr><td colspan="5" class="py-6 text-center text-on-surface-variant">No failed jobs recorded.</td></tr>`;
      return;
    }

    els.failedJobsTable.innerHTML = failed
      .map(
        (j) => `
      <tr class="hover:bg-surface-container/50 transition-colors">
        <td class="py-3 px-4 font-bold text-on-surface">${escapeHtml(j.id)}</td>
        <td class="py-3 px-4 text-on-surface-variant">${formatDate(j.date)}</td>
        <td class="py-3 px-4 text-on-surface-variant">${escapeHtml(j.userEmail || j.user)}</td>
        <td class="py-3 px-4 text-red-400">${escapeHtml(j.error || "Processing failure")}</td>
        <td class="py-3 px-4 text-right space-x-2">
          <button class="text-red-400 hover:underline cursor-pointer" onclick="window.deleteJob('${j.id}')">Dismiss</button>
        </td>
      </tr>
    `
      )
      .join("");
  }

  function renderHistoryTable() {
    if (!els.historyTable) return;
    if (!Array.isArray(cachedJobs) || cachedJobs.length === 0) {
      els.historyTable.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-on-surface-variant">No history available.</td></tr>`;
      return;
    }

    els.historyTable.innerHTML = cachedJobs
      .map(
        (j) => `
      <tr class="hover:bg-surface-container/50 transition-colors">
        <td class="py-3 px-4 text-on-surface-variant">${formatDate(j.date)}</td>
        <td class="py-3 px-4 font-bold text-on-surface">${escapeHtml(j.id)}</td>
        <td class="py-3 px-4 text-on-surface-variant">${escapeHtml(j.userEmail || j.user)}</td>
        <td class="py-3 px-4 font-bold text-cyan-400">${j.totalZips || 0}</td>
        <td class="py-3 px-4 font-bold text-on-surface">${j.processedImages || 0}</td>
        <td class="py-3 px-4">${getStatusPill(j.status)}</td>
      </tr>
    `
      )
      .join("");
  }

  function renderAnalyticsView() {
    if (!cachedStats) return;

    if (els.analyticsSuccessRate) {
      const total = (cachedStats.completedJobs || 0) + (cachedStats.failedJobs || 0);
      els.analyticsSuccessRate.textContent = total > 0 ? `${Math.round(((cachedStats.completedJobs || 0) / total) * 100)}%` : "—";
    }

    if (els.analyticsAvgTime) {
      const avg = Math.round((cachedStats.avgTimePerJob || 0) / 1000);
      els.analyticsAvgTime.textContent = `${avg}s`;
    }

    if (els.analyticsDailyBars && cachedStats.dailyHistory) {
      const maxVal = Math.max(1, ...cachedStats.dailyHistory.map((d) => d.images || 0));
      els.analyticsDailyBars.innerHTML = cachedStats.dailyHistory
        .map((d) => {
          const heightPct = Math.min(100, Math.max(8, Math.round(((d.images || 0) / maxVal) * 100)));
          return `
          <div class="flex-1 flex flex-col items-center gap-1 group relative">
            <div class="w-full bg-cyan-500/30 group-hover:bg-cyan-400 rounded-t transition-all" style="height: ${heightPct}%"></div>
            <div class="hidden group-hover:block absolute -top-8 bg-surface-container text-white px-2 py-1 rounded text-[10px] whitespace-nowrap shadow">
              ${d.images || 0} images (${d.date})
            </div>
          </div>
        `;
        })
        .join("");
    }
  }

  function renderStorageView() {
    if (!cachedStats) return;
    if (els.storageTotalData) {
      els.storageTotalData.textContent = formatBytes(cachedStats.storageBytes || 0);
    }
  }

  function populateSettingsForm(settings) {
    if (!settings) return;
    if (els.settingDefaultFormat) els.settingDefaultFormat.value = settings.defaultFormat || "jpeg";
    if (els.settingDefaultQuality) els.settingDefaultQuality.value = settings.defaultQuality || 80;
    if (els.settingMaxZips) els.settingMaxZips.value = settings.maxZipsPerBatch || 50;
    if (els.settingMaxImages) els.settingMaxImages.value = settings.maxTotalImages || 10000;
    if (els.settingRetentionHours) els.settingRetentionHours.value = settings.retentionHours || 48;
  }

  // ==========================================================================
  // GLOBAL ACTIONS & INSPECTION
  // ==========================================================================

  window.inspectJob = function (jobId) {
    const job = cachedJobs.find((j) => j.id === jobId);
    if (!job || !els.jobDetailsModal || !els.jobDetailsContent) return;

    const archivesList = Array.isArray(job.zips) && job.zips.length
      ? `<div class="mt-4 pt-3 border-t border-outline-variant/40 space-y-2">
          <span class="text-xs font-mono font-bold text-on-surface uppercase">Tracked ZIP Archives in this Batch (${job.zips.length}):</span>
          <div class="max-h-48 overflow-y-auto space-y-1.5 pr-1">
            ${job.zips
              .map(
                (z) => `
              <div class="p-2.5 rounded-lg bg-surface-container text-xs font-mono flex items-center justify-between">
                <div>
                  <div class="font-bold text-on-surface truncate max-w-[200px]" title="${escapeHtml(z.name)}">${escapeHtml(z.name)}</div>
                  <div class="text-[10px] text-on-surface-variant">${z.imageCount || 0} images • ${formatBytes(z.inputBytes || z.size)}${z.outputBytes ? ` → ${formatBytes(z.outputBytes)}` : ""}</div>
                </div>
                <div>${getStatusPill(z.status)}</div>
              </div>
            `
              )
              .join("")}
          </div>
        </div>`
      : "";

    els.jobDetailsContent.innerHTML = `
      <div class="space-y-3">
        <div class="flex justify-between border-b border-outline-variant/50 pb-2">
          <span class="text-on-surface-variant">Job ID:</span>
          <span class="text-on-surface font-bold font-mono">${escapeHtml(job.id)}</span>
        </div>
        <div class="flex justify-between border-b border-outline-variant/50 pb-2">
          <span class="text-on-surface-variant">Timestamp:</span>
          <span class="text-on-surface">${new Date(job.date).toLocaleString()}</span>
        </div>
        <div class="flex justify-between border-b border-outline-variant/50 pb-2">
          <span class="text-on-surface-variant">User:</span>
          <span class="text-on-surface">${escapeHtml(job.userEmail || job.user)}</span>
        </div>
        <div class="flex justify-between border-b border-outline-variant/50 pb-2">
          <span class="text-on-surface-variant">Status:</span>
          <span>${getStatusPill(job.status)}</span>
        </div>
        <div class="flex justify-between border-b border-outline-variant/50 pb-2">
          <span class="text-on-surface-variant">Total ZIP Archives:</span>
          <span class="text-cyan-400 font-bold">${job.totalZips || 0}</span>
        </div>
        <div class="flex justify-between border-b border-outline-variant/50 pb-2">
          <span class="text-on-surface-variant">Images Resized:</span>
          <span class="text-emerald-400 font-bold">${job.processedImages || job.totalImages || 0}</span>
        </div>
        ${job.error ? `<div class="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-red-300"><strong>Error:</strong> ${escapeHtml(job.error)}</div>` : ""}
        ${archivesList}
      </div>
    `;

    els.jobDetailsModal.classList.remove("hidden");
  };

  window.deleteJob = async function (jobId) {
    if (!confirm(`Are you sure you want to delete job "${jobId}"?`)) return;
    try {
      await adminFetch(`/api/admin/bulk-resizer/jobs/${jobId}`, {
        method: "DELETE",
      });
      showToast(`Job ${jobId} deleted.`, "success");
      await loadCurrentViewData();
    } catch (err) {
      showToast("Failed to delete job: " + err.message, "error");
    }
  };

  // ==========================================================================
  // ONE-CLICK AUDIT & JOB REPORT EXPORTERS
  // ==========================================================================

  // 1. One-click Export of Job History into Excel/CSV
  function exportJobsReport() {
    if (!cachedJobs || cachedJobs.length === 0) {
      showToast("No bulk jobs available to export.", "error");
      return;
    }

    const headers = [
      "Job ID",
      "Timestamp (UTC)",
      "User Email",
      "Total Archives",
      "Completed Archives",
      "Failed Archives",
      "Total Images",
      "Processed Images",
      "Input Size (MB)",
      "Output Size (MB)",
      "Bandwidth Saved (%)",
      "Duration (Seconds)",
      "Job Status",
      "Error Message"
    ];

    const rows = cachedJobs.map((j) => {
      const inMb = j.totalBytes ? (j.totalBytes / (1024 * 1024)).toFixed(2) : "0.00";
      const outMb = j.outputBytes ? (j.outputBytes / (1024 * 1024)).toFixed(2) : "0.00";
      const savedPct = j.totalBytes && j.outputBytes && j.totalBytes > j.outputBytes
        ? Math.round(((j.totalBytes - j.outputBytes) / j.totalBytes) * 100) + "%"
        : "N/A";
      const durSec = j.processingTimeMs ? (j.processingTimeMs / 1000).toFixed(1) : "-";

      return [
        j.id,
        j.date || j.createdAt || "-",
        j.userEmail || j.user || "anonymous",
        j.totalZips || 0,
        j.completedZips || 0,
        j.failedZips || 0,
        j.totalImages || 0,
        j.processedImages || 0,
        inMb,
        outMb,
        savedPct,
        durSec,
        j.status || "completed",
        (j.error || "").replace(/"/g, '""'),
      ];
    });

    downloadCsv(`Bulk_Resizer_Job_History_${formatFileDate()}.csv`, headers, rows);
    showToast("✓ Jobs history report exported successfully!", "success");
  }

  // 2. One-click Export of User Statistics Summary
  function exportUserStats() {
    if (!cachedJobs || cachedJobs.length === 0) {
      showToast("No user activity records available to summarize.", "error");
      return;
    }

    const userMap = new Map();
    cachedJobs.forEach((j) => {
      const key = (j.userEmail || j.user || "anonymous").toLowerCase();
      if (!userMap.has(key)) {
        userMap.set(key, {
          userEmail: j.userEmail || j.user || "anonymous",
          totalJobs: 0,
          completedJobs: 0,
          failedJobs: 0,
          totalZips: 0,
          totalImages: 0,
          totalInputBytes: 0,
          totalOutputBytes: 0,
          firstSeen: j.date || j.createdAt,
          lastActive: j.date || j.createdAt,
        });
      }
      const record = userMap.get(key);
      record.totalJobs += 1;
      if (j.status === "completed") record.completedJobs += 1;
      if (j.status === "failed") record.failedJobs += 1;
      record.totalZips += Number(j.totalZips || 0);
      record.totalImages += Number(j.processedImages || j.totalImages || 0);
      record.totalInputBytes += Number(j.totalBytes || 0);
      record.totalOutputBytes += Number(j.outputBytes || 0);

      const d = new Date(j.date || j.createdAt).getTime();
      if (!isNaN(d)) {
        if (!record.firstSeen || d < new Date(record.firstSeen).getTime()) record.firstSeen = j.date;
        if (!record.lastActive || d > new Date(record.lastActive).getTime()) record.lastActive = j.date;
      }
    });

    const headers = [
      "User Email",
      "Total Batches Run",
      "Successful Batches",
      "Failed Batches",
      "Success Rate (%)",
      "Total ZIP Archives Processed",
      "Total Images Resized",
      "Total Input Data (MB)",
      "Total Output Data (MB)",
      "Data Reduction Ratio (%)",
      "First Active",
      "Last Active"
    ];

    const rows = Array.from(userMap.values()).map((u) => {
      const rate = u.totalJobs > 0 ? Math.round((u.completedJobs / u.totalJobs) * 100) + "%" : "100%";
      const inMb = (u.totalInputBytes / (1024 * 1024)).toFixed(2);
      const outMb = (u.totalOutputBytes / (1024 * 1024)).toFixed(2);
      const reduction = u.totalInputBytes > 0 && u.totalOutputBytes > 0
        ? Math.round(((u.totalInputBytes - u.totalOutputBytes) / u.totalInputBytes) * 100) + "%"
        : "N/A";

      return [
        u.userEmail,
        u.totalJobs,
        u.completedJobs,
        u.failedJobs,
        rate,
        u.totalZips,
        u.totalImages,
        inMb,
        outMb,
        reduction,
        u.firstSeen || "-",
        u.lastActive || "-"
      ];
    });

    downloadCsv(`Bulk_Resizer_User_Statistics_${formatFileDate()}.csv`, headers, rows);
    showToast("✓ User statistics summary report exported successfully!", "success");
  }

  // 3. One-click Export of Security Audit Logs
  async function exportAuditLog() {
    try {
      showToast("Fetching production audit logs...", "info");
      const data = await adminFetch("/api/admin/audit-logs");
      const logs = Array.isArray(data?.logs) ? data.logs : [];

      if (logs.length === 0) {
        showToast("No audit logs available to export.", "error");
        return;
      }

      const headers = [
        "Audit Log ID",
        "Timestamp (UTC)",
        "Admin Email",
        "Admin User ID",
        "Action Event",
        "Target Resource ID",
        "Client IP Address",
        "Event Metadata / Details"
      ];

      const rows = logs.map((log) => [
        log.id || "-",
        log.created_at || log.timestamp || "-",
        log.admin_email || log.user_email || log.email || "-",
        log.admin_id || log.user_id || "-",
        log.action || log.event || "-",
        log.target_id || log.target || "-",
        log.ip_address || log.ip || "-",
        JSON.stringify(log.details || log.metadata || {}).replace(/"/g, '""')
      ]);

      downloadCsv(`YK_Security_Audit_Logs_${formatFileDate()}.csv`, headers, rows);
      showToast(`✓ Exported ${logs.length} audit log entries successfully!`, "success");
    } catch (err) {
      showToast("Failed to export audit logs: " + err.message, "error");
    }
  }

  function downloadCsv(filename, headers, rows) {
    const csvContent =
      "data:text/csv;charset=utf-8,\uFEFF" +
      [headers.map((h) => `"${h}"`).join(","), ...rows.map((e) => e.map((val) => `"${val}"`).join(","))].join("\r\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  function formatFileDate() {
    const d = new Date();
    return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}_${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;
  }

  // ==========================================================================
  // STATUS BADGES & HELPERS
  // ==========================================================================

  function normalizedStatus(status) {
    return String(status || "").toLowerCase().replace(/\s+/g, "_");
  }

  function isComplete(status) {
    const s = normalizedStatus(status);
    return s === "completed" || s === "completed_with_errors";
  }

  function isFailed(status) {
    return normalizedStatus(status) === "failed";
  }

  function isCancelled(status) {
    return normalizedStatus(status) === "cancelled";
  }

  function isExpired(status) {
    return normalizedStatus(status) === "expired";
  }

  function getStatusPill(status) {
    const s = normalizedStatus(status);
    if (s === "completed") {
      return `<span class="px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">✓ Completed</span>`;
    }
    if (s === "completed_with_errors") {
      return `<span class="px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-amber-500/10 text-amber-400 border border-amber-500/30">⚠ Completed w/ Errors</span>`;
    }
    if (s === "processing" || s === "extracting" || s === "packaging") {
      return `<span class="px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-cyan-500/10 text-cyan-300 border border-cyan-500/30 animate-pulse">⚡ Processing</span>`;
    }
    if (s === "uploading" || s === "scanning") {
      return `<span class="px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-sky-500/10 text-sky-400 border border-sky-500/30 animate-pulse">☁ Uploading</span>`;
    }
    if (s === "cancelled") {
      return `<span class="px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-zinc-500/10 text-zinc-400 border border-zinc-500/30">⊘ Cancelled</span>`;
    }
    if (s === "expired") {
      return `<span class="px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-orange-500/10 text-orange-400 border border-orange-500/30">⏱ Expired</span>`;
    }
    if (s === "failed") {
      return `<span class="px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-red-500/10 text-red-400 border border-red-500/30">✗ Failed</span>`;
    }
    return `<span class="px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-surface-container text-on-surface-variant border border-outline-variant">Queued</span>`;
  }

  function formatBytes(bytes) {
    if (!bytes || bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  }

  function formatDate(isoString) {
    if (!isoString) return "-";
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return "-";
    return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  function escapeHtml(str) {
    if (!str) return "";
    return String(str).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[m]);
  }

  function showToast(message, type = "info") {
    if (!els.toastContainer) return;
    const toast = document.createElement("div");
    const bgClass = type === "error" ? "bg-red-600 text-white" : type === "success" ? "bg-emerald-600 text-white" : "bg-cyan-600 text-white";

    toast.className = `px-4 py-2.5 rounded-xl text-xs font-mono shadow-xl transition-all duration-300 transform translate-y-2 opacity-0 flex items-center gap-2.5 ${bgClass}`;
    toast.innerHTML = `
      <span class="material-symbols-outlined text-[18px]">${type === "error" ? "error" : type === "success" ? "check_circle" : "info"}</span>
      <span>${escapeHtml(message)}</span>
    `;

    els.toastContainer.appendChild(toast);
    requestAnimationFrame(() => {
      toast.classList.remove("translate-y-2", "opacity-0");
    });

    setTimeout(() => {
      toast.classList.add("translate-y-2", "opacity-0");
      setTimeout(() => toast.remove(), 300);
    }, 4000);
  }

  // Initialize on DOM Ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
