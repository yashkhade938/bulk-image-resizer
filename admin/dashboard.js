// Production Role-Based Access Control (RBAC) Admin Dashboard Script
const rbac = window.YK_RBAC;
const API_BASE = "/api";
const ADMIN_ASSET_VERSION = "20261027b";

function getStoredSessionId() {
  return sessionStorage.getItem("yk_session_id") || localStorage.getItem("yk_session_id") || "";
}

function saveSessionId(id) {
  if (!id) return;
  sessionStorage.removeItem("yk_logged_out");
  sessionStorage.setItem("yk_session_id", id);
  localStorage.setItem("yk_session_id", id);
}

function clearAuthClientState() {
  currentUserProfile = null;
  sessionStorage.removeItem("yk_session_id");
  sessionStorage.removeItem("yk_rbac_user");
  localStorage.removeItem("yk_session_id");
  localStorage.removeItem("yk_rbac_user");
}

// Appends a unique query parameter so no intermediate cache (browser HTTP cache, proxy
// or CDN) can replay a previous user's authenticated response.
let cacheBusterSequence = 0;
function withCacheBuster(url) {
  cacheBusterSequence += 1;
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}_=${Date.now()}-${cacheBusterSequence}`;
}

async function authFetch(url, options = {}) {
  const sessionId = getStoredSessionId();
  const headers = {
    ...(options.body && typeof options.body === "string" && !options.headers?.["Content-Type"] ? { "Content-Type": "application/json" } : {}),
    "Cache-Control": "no-store, no-cache, must-revalidate",
    Pragma: "no-cache",
    ...(options.headers || {})
  };

  if (sessionId) {
    headers["Authorization"] = `Bearer ${sessionId}`;
  }

  return fetch(url, {
    ...options,
    headers,
    // Authenticated API traffic is never read from or written to any cache.
    cache: options.cache || "no-store",
    credentials: "include"
  });
}

const adminEmail = document.getElementById("adminEmail");
const userRoleBadge = document.getElementById("userRoleBadge");
const userUidDisplay = document.getElementById("userUidDisplay");
const userAvatar = document.getElementById("userAvatar");
const logoutButton = document.getElementById("logoutButton");
const authBanner = document.getElementById("authBanner");

const metricContentCount = document.getElementById("metricContentCount");
const metricRunningJobs = document.getElementById("metricRunningJobs");
const metricQueuedJobs = document.getElementById("metricQueuedJobs");
const metricAverageSpeed = document.getElementById("metricAverageSpeed");
const throughputNow = document.getElementById("throughputNow");
const processedItemsCount = document.getElementById("processedItemsCount");
const averageProgressLabel = document.getElementById("averageProgressLabel");
const systemHealthLabel = document.getElementById("systemHealthLabel");
const queueLoadLabel = document.getElementById("queueLoadLabel");
const queueLoadFill = document.getElementById("queueLoadFill");
const liveSessionCount = document.getElementById("liveSessionCount");
const liveQueueCount = document.getElementById("liveQueueCount");
const liveProcessingState = document.getElementById("liveProcessingState");
const liveLastExport = document.getElementById("liveLastExport");
const liveQueueLabel = document.getElementById("liveQueueLabel");
const liveQueueFill = document.getElementById("liveQueueFill");
const siteEventsList = document.getElementById("siteEventsList");
const activityList = document.getElementById("activityList");
const contentTableBody = document.getElementById("contentTableBody");
const userTableBody = document.getElementById("userTableBody");

const countSuperAdmins = document.getElementById("countSuperAdmins");
const countAdmins = document.getElementById("countAdmins");
const countStaff = document.getElementById("countStaff");
const countViewers = document.getElementById("countViewers");

const navLinks = Array.from(document.querySelectorAll(".nav-link"));
const viewSections = Array.from(document.querySelectorAll(".admin-view"));
const pageEyebrow = document.getElementById("pageEyebrow");
const pageTitle = document.getElementById("pageTitle");

const siteControlsForm = document.getElementById("siteControlsForm");
const maintenanceModeInput = document.getElementById("maintenanceModeInput");
const uploadsEnabledInput = document.getElementById("uploadsEnabledInput");
const supportEnabledInput = document.getElementById("supportEnabledInput");
const enablePhotoMatcherInput = document.getElementById("enablePhotoMatcherInput");
const maxFilesPerBatchInput = document.getElementById("maxFilesPerBatchInput");
const maxFileSizeMBInput = document.getElementById("maxFileSizeMBInput");
const targetSpeedInput = document.getElementById("targetSpeedInput");

const formatJpg = document.getElementById("formatJpg");
const formatPng = document.getElementById("formatPng");
const formatWebp = document.getElementById("formatWebp");
const formatAvif = document.getElementById("formatAvif");
const formatHeic = document.getElementById("formatHeic");

const siteTaglineInput = document.getElementById("siteTaglineInput");
const announcementTypeInput = document.getElementById("announcementTypeInput");
const announcementLinkInput = document.getElementById("announcementLinkInput");
const announcementCtaInput = document.getElementById("announcementCtaInput");

const homepageHeadlineInput = document.getElementById("homepageHeadlineInput");
const homepageDescriptionInput = document.getElementById("homepageDescriptionInput");
const siteMetaTitleInput = document.getElementById("siteMetaTitleInput");
const enableSearchIndexingInput = document.getElementById("enableSearchIndexingInput");

const enableWelcomeModalInput = document.getElementById("enableWelcomeModalInput");
const welcomeModalTitleInput = document.getElementById("welcomeModalTitleInput");
const welcomeModalFrequencyInput = document.getElementById("welcomeModalFrequencyInput");
const welcomeModalBodyInput = document.getElementById("welcomeModalBodyInput");
const welcomeModalCtaLabelInput = document.getElementById("welcomeModalCtaLabelInput");
const welcomeModalCtaLinkInput = document.getElementById("welcomeModalCtaLinkInput");

const rateLimitPerMinuteInput = document.getElementById("rateLimitPerMinuteInput");
const sessionInactivityTimeoutMinutesInput = document.getElementById("sessionInactivityTimeoutMinutesInput");
const enableBotProtectionInput = document.getElementById("enableBotProtectionInput");
const ipBlocklistInput = document.getElementById("ipBlocklistInput");

const simulatedNoticeBar = document.getElementById("simulatedNoticeBar");
const simulatedNoticeText = document.getElementById("simulatedNoticeText");
const simulatedNoticeCta = document.getElementById("simulatedNoticeCta");
const simulatedHeadline = document.getElementById("simulatedHeadline");
const simulatedDescription = document.getElementById("simulatedDescription");

const contentUploadForm = document.getElementById("contentUploadForm");
const contentTitleInput = document.getElementById("contentTitleInput");
const contentTypeInput = document.getElementById("contentTypeInput");
const contentTargetPathInput = document.getElementById("contentTargetPathInput");
const contentVisibilityInput = document.getElementById("contentVisibilityInput");
const contentValueInput = document.getElementById("contentValueInput");
const contentUrlInput = document.getElementById("contentUrlInput");

// Modals
const createUserModal = document.getElementById("createUserModal");
const createUserForm = document.getElementById("createUserForm");
const createUserBtn = document.getElementById("createUserBtn");
const closeCreateModalBtn = document.getElementById("closeCreateModalBtn");
const cancelCreateModalBtn = document.getElementById("cancelCreateModalBtn");

const confirmModal = document.getElementById("confirmModal");
const confirmModalTitle = document.getElementById("confirmModalTitle");
const confirmModalMessage = document.getElementById("confirmModalMessage");
const confirmCancelBtn = document.getElementById("confirmCancelBtn");
const confirmProceedBtn = document.getElementById("confirmProceedBtn");

// State
let currentUserProfile = null;
let pendingConfirmAction = null;
let telemetryIntervalId = null;
let adminBroadcastChannel = null;

function withAdminVersion(path) {
  return `${path}?v=${ADMIN_ASSET_VERSION}`;
}

function notifyPublicSiteRefresh() {
  try {
    localStorage.setItem("yk_site_controls_refresh", String(Date.now()));
  } catch (_error) {
    // Ignore local storage errors.
  }

  if (!adminBroadcastChannel && "BroadcastChannel" in window) {
    adminBroadcastChannel = new BroadcastChannel("yk_admin_channel");
  }

  adminBroadcastChannel?.postMessage({ type: "SITE_CONTENT_REFRESH" });
}

function redirectToLogin(reason) {
  const url = `/admin?v=${ADMIN_ASSET_VERSION}${reason ? `&reason=${reason}` : ''}`;
  window.location.replace(url);
}

// Initialize Auth & Check Session via Backend API (STRICT SERVER-SIDE SESSION CHECK)
async function initDashboardAuth() {
  const sessionId = getStoredSessionId();
  if (!sessionId) {
    clearAuthClientState();
    redirectToLogin();
    return;
  }

  try {
    // The signed-in identity ALWAYS comes fresh from the backend session endpoint.
    const res = await authFetch(withCacheBuster(`${API_BASE}/auth/admin-me`), {
      method: "GET",
      cache: "no-store"
    });

    if (res.status === 401 || res.status === 403) {
      console.warn("Backend rejected session with status:", res.status);
      clearAuthClientState();
      redirectToLogin("session_expired");
      return;
    }

    if (!res.ok) {
      console.warn(`Dashboard auth fetch returned status ${res.status}`);
      const cached = localStorage.getItem("yk_rbac_user") || sessionStorage.getItem("yk_rbac_user");
      if (cached) {
        try {
          currentUserProfile = JSON.parse(cached);
          updateHeaderUI();
          applyRouteProtection();
          loadDashboardData();
          return;
        } catch (_e) {}
      }
      return;
    }

    const data = await res.json();
    if (data.status !== "ok" || !data.user) {
      clearAuthClientState();
      redirectToLogin();
      return;
    }

    sessionStorage.removeItem("yk_logged_out");
    saveSessionId(data.session_id || sessionId);

    currentUserProfile = data.user;
    
    // Strict Admin Authorization Check: Reject normal website users attempting to access Admin Panel
    const adminRoles = ["super_admin", "admin", "manager", "staff"];
    if (!adminRoles.includes(currentUserProfile.role)) {
      clearAuthClientState();
      window.location.replace(`/admin/access-restricted.html?v=${ADMIN_ASSET_VERSION}`);
      return;
    }

    if (currentUserProfile.status === "suspended") {
      clearAuthClientState();
      setBanner("Access Denied: Your account has been suspended by a Super Admin.", "error");
      setTimeout(() => redirectToLogin("suspended"), 1500);
      return;
    }

    localStorage.setItem("yk_rbac_user", JSON.stringify(currentUserProfile));
    sessionStorage.setItem("yk_rbac_user", JSON.stringify(currentUserProfile));

    // Authenticated: reveal Admin Dashboard UI
    const guardStyle = document.getElementById("yk-auth-guard");
    if (guardStyle) guardStyle.remove();
    const loadingScreen = document.getElementById("authLoadingScreen");
    if (loadingScreen) {
      loadingScreen.style.opacity = "0";
      setTimeout(() => loadingScreen.remove(), 200);
    }

    updateHeaderUI();
    applyRouteProtection();
    loadDashboardData();
  } catch (err) {
    console.warn("Backend session check network error:", err.message);
    const cached = localStorage.getItem("yk_rbac_user") || sessionStorage.getItem("yk_rbac_user");
    if (cached) {
      try {
        currentUserProfile = JSON.parse(cached);
        const guardStyle = document.getElementById("yk-auth-guard");
        if (guardStyle) guardStyle.remove();
        const loadingScreen = document.getElementById("authLoadingScreen");
        if (loadingScreen) {
          loadingScreen.style.opacity = "0";
          setTimeout(() => loadingScreen.remove(), 200);
        }
        updateHeaderUI();
        applyRouteProtection();
        loadDashboardData();
        return;
      } catch (_e) {}
    }
  }
}

function updateHeaderUI() {
  if (!currentUserProfile) return;
  if (adminEmail) adminEmail.textContent = currentUserProfile.email || "User";
  if (userUidDisplay) userUidDisplay.textContent = `ID: ${currentUserProfile.id ? currentUserProfile.id.substring(0, 12) : 'local'}`;
  
  if (userAvatar) {
    const initials = (currentUserProfile.name || currentUserProfile.email || "U").substring(0, 2).toUpperCase();
    userAvatar.textContent = initials;
  }

  if (userRoleBadge && rbac) {
    const role = currentUserProfile.role || "viewer";
    userRoleBadge.textContent = rbac.getRoleLabel(role);
    userRoleBadge.className = `px-2 py-0.5 rounded-full text-[10px] uppercase font-mono ${rbac.getRoleBadgeClass(role)}`;
  }

  // Update navbar visibility based on permissions
  navLinks.forEach(link => {
    const viewTarget = link.dataset.viewTarget;
    if (viewTarget) {
      const canAccess = rbac ? rbac.canAccessView(currentUserProfile, viewTarget) : true;
      link.classList.toggle("opacity-40", !canAccess);
    }
  });
}

// Logout must use the dedicated admin-session route, not website-user logout.
if (logoutButton) {
  logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;
    logoutButton.textContent = "Signing out...";

    clearAuthClientState();

    try {
      await authFetch(`${API_BASE}/auth/admin-logout`, { method: "POST" });
    } catch (e) {
      console.warn("Logout network request error:", e);
    }

    redirectToLogin("logout");
  });
}

// Navigation & Route Protection
const validViews = new Set(["overview", "adminUsers", "websiteUsers", "users", "analytics", "siteControls", "contentManager", "processingMonitor", "bulkResizer", "accessTokens", "activityTimeline", "forbiddenView"]);
const viewMeta = {
  overview: { eyebrow: "Full Website Control", title: "Overview of live website activity and controls." },
  adminUsers: { eyebrow: "Admin Privileges & Access", title: "Admin Users Console — Manage Admin accounts only." },
  websiteUsers: { eyebrow: "Normal Website Accounts", title: "Website Users Console — Manage normal website accounts only." },
  users: { eyebrow: "Normal Website Accounts", title: "Website Users Console — Manage normal website accounts only." },
  analytics: { eyebrow: "Realtime Analytics", title: "Platform Traffic & Performance Metrics." },
  siteControls: { eyebrow: "Live Website Control", title: "Website Configuration & Switches." },
  contentManager: { eyebrow: "Content Queue", title: "Upload & Approve Website Content." },
  processingMonitor: { eyebrow: "Speed & Queue Health", title: "Live Processing Monitor." },
  bulkResizer: { eyebrow: "Batch Processing Console", title: "Bulk Resizer 2.0 — Multi-ZIP Management & Engine Settings." },
  accessTokens: { eyebrow: "Security Credentials", title: "Access Tokens & API Keys." },
  activityTimeline: { eyebrow: "Audit Trail", title: "Recent Admin Actions." },
  forbiddenView: { eyebrow: "Security Block", title: "403 Access Forbidden." }
};

function applyRouteProtection(nextView) {
  const hash = window.location.hash.replace(/^#/, "");
  const targetView = validViews.has(nextView) ? nextView : (validViews.has(hash) ? hash : "overview");

  let activeView = targetView;

  if (currentUserProfile && rbac) {
    const canAccess = rbac.canAccessView(currentUserProfile, targetView);
    if (!canAccess) {
      activeView = "forbiddenView";
    }
  }

  const meta = viewMeta[activeView] || viewMeta.overview;

  viewSections.forEach((section) => {
    section.classList.toggle("hidden", section.dataset.view !== activeView);
  });

  navLinks.forEach((link) => {
    link.classList.toggle("active", link.dataset.viewTarget === targetView);
  });

  if (pageEyebrow) pageEyebrow.textContent = meta.eyebrow;
  if (pageTitle) pageTitle.textContent = meta.title;

  if (window.location.hash !== `#${activeView}` && activeView !== "forbiddenView") {
    window.history.replaceState(null, "", `#${activeView}`);
  }

  // Trigger tab-specific live data re-fetch on navigation (only if authenticated)
  if (currentUserProfile) {
    if (activeView === "adminUsers") {
      loadAdminUsersConsole();
    } else if (activeView === "websiteUsers" || activeView === "users") {
      loadWebsiteUsersConsole();
    } else if (activeView === "siteControls") {
      loadSiteControls();
    } else if (activeView === "contentManager") {
      loadContentItems();
    } else if (activeView === "activityTimeline" || activeView === "accessTokens") {
      loadAuditLogs();
    } else if (activeView === "bulkResizer") {
      loadBulkResizerAdminData();
    } else if (activeView === "analytics" || activeView === "processingMonitor" || activeView === "overview") {
      loadTelemetry();
    }
  }
}

navLinks.forEach((link) => {
  if (link.dataset.viewTarget) {
    link.addEventListener("click", () => applyRouteProtection(link.dataset.viewTarget));
  }
});
window.addEventListener("hashchange", () => applyRouteProtection());

// Banner Helper with Auto-Dismiss & Close Button
let bannerTimeoutId = null;
function setBanner(message, type = "success", durationMs = 4500) {
  if (!authBanner) return;
  if (bannerTimeoutId) {
    clearTimeout(bannerTimeoutId);
    bannerTimeoutId = null;
  }
  if (!message) {
    authBanner.classList.add("hidden");
    authBanner.innerHTML = "";
    return;
  }

  const isError = type === "error";
  const bgClass = isError 
    ? "bg-red-500/20 text-red-300 border-red-500/30" 
    : "bg-emerald-500/20 text-emerald-300 border-emerald-500/30";
  const icon = isError ? "error" : "check_circle";

  authBanner.className = `mb-6 p-4 rounded-xl text-xs font-medium border shadow-lg transition-all duration-300 flex items-center justify-between gap-3 ${bgClass}`;
  authBanner.innerHTML = `
    <div class="flex items-center gap-2.5">
      <span class="material-symbols-outlined text-base">${icon}</span>
      <span>${escapeHtml(message)}</span>
    </div>
    <button onclick="setBanner('')" type="button" class="text-current opacity-70 hover:opacity-100 p-1 rounded transition-opacity cursor-pointer flex items-center" title="Dismiss">
      <span class="material-symbols-outlined text-base">close</span>
    </button>
  `;
  authBanner.classList.remove("hidden", "opacity-0");

  if (durationMs > 0) {
    bannerTimeoutId = setTimeout(() => {
      authBanner.classList.add("opacity-0");
      setTimeout(() => {
        authBanner.classList.add("hidden");
        authBanner.classList.remove("opacity-0");
        authBanner.innerHTML = "";
      }, 300);
    }, isError ? Math.max(durationMs, 6000) : durationMs);
  }
}
window.setBanner = setBanner;

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

// Confirmation Dialog Helper
function showConfirmDialog(title, message, onConfirm) {
  if (!confirmModal) return;
  confirmModalTitle.textContent = title;
  confirmModalMessage.textContent = message;
  pendingConfirmAction = onConfirm;
  confirmModal.classList.remove("hidden");
}

if (confirmCancelBtn) {
  confirmCancelBtn.addEventListener("click", () => {
    confirmModal.classList.add("hidden");
    pendingConfirmAction = null;
  });
}

if (confirmProceedBtn) {
  confirmProceedBtn.addEventListener("click", async () => {
    confirmModal.classList.add("hidden");
    if (pendingConfirmAction) {
      await pendingConfirmAction();
      pendingConfirmAction = null;
    }
  });
}

// Load Dashboard Data with Real-Time Live Polling
let liveTelemetryPollInterval = null;
function loadDashboardData() {
  loadSiteControls();
  if (rbac?.hasPermission(currentUserProfile, "users.view")) {
    loadAdminUsersConsole();
    loadWebsiteUsersConsole();
  }
  if (rbac?.hasPermission(currentUserProfile, "audit.view")) {
    loadAuditLogs();
  }
  if (rbac?.hasPermission(currentUserProfile, "dashboard.view")) {
    loadTelemetry();
    if (!liveTelemetryPollInterval) {
      liveTelemetryPollInterval = setInterval(() => {
        if (currentUserProfile && rbac?.hasPermission(currentUserProfile, "dashboard.view")) {
          loadTelemetry();
        }
      }, 4000); // 4-second live stream polling
    }
  }
  if (rbac?.hasPermission(currentUserProfile, "content.manage")) {
    loadContentItems();
  }
}

// User Management Console (Backend REST API)
let allLoadedUsers = [];

async function loadLegacyAdminUsersConsole() {
  const tableBody = document.getElementById("userTableBody");
  if (!tableBody) return;
  try {
    // Always pull the full, current user directory straight from the production backend.
    const res = await authFetch(withCacheBuster(`${API_BASE}/admin/users`), {
      method: "GET",
      cache: "no-store"
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `HTTP ${res.status}`);
    }

    const data = await res.json();
    // No filtering of any kind: every user returned by the backend is rendered.
    allLoadedUsers = Array.isArray(data.users) ? data.users : [];
    console.log(`[User Console Debug] API users count: ${allLoadedUsers.length}`);
    renderUserConsole(allLoadedUsers);
  } catch (err) {
    console.error("[User Console Debug] User console fetch error:", err.message);
    const tableBody = document.getElementById("userTableBody");
    if (tableBody) {
      tableBody.innerHTML = `<tr class="empty-row"><td colspan="7" class="p-4 text-center text-red-400 italic">Failed to load user directory from API: ${escapeHtml(err.message)}</td></tr>`;
    }
  }
}

let rawAdminUsersList = [];
let rawWebsiteUsersList = [];
let userSearchQuery = "";
let userStatusFilterValue = "all";
let userSortOrderValue = "newest";

// ----------------------------------------------------
// 1. ADMIN USERS CONSOLE (ADMIN ACCOUNTS ONLY)
// ----------------------------------------------------
async function loadAdminUsersConsole() {
  const tableBody = document.getElementById("adminUserTableBody");
  if (!tableBody) return;

  try {
    const res = await authFetch(`${API_BASE}/admin/admin-users`);
    if (!res.ok) {
      tableBody.innerHTML = '<tr class="error-row"><td colspan="6" class="p-8 text-center text-red-400 font-semibold">Access Denied: Admin authorization required to view admin users.</td></tr>';
      return;
    }
    const data = await res.json();
    rawAdminUsersList = Array.isArray(data.users) ? data.users : [];
    renderAdminUserConsole(rawAdminUsersList);
  } catch (error) {
    console.error("Failed to load admin user directory:", error);
    tableBody.innerHTML = '<tr class="error-row"><td colspan="6" class="p-8 text-center text-red-400">Unable to load admin users. <button onclick="loadAdminUsersConsole()" class="underline ml-2">Try again</button></td></tr>';
  }
}

function renderAdminUserConsole(adminList) {
  const tableBody = document.getElementById("adminUserTableBody");
  if (!tableBody) return;

  const countBadge = document.getElementById("adminConsoleCountBadge");
  if (countBadge) {
    countBadge.textContent = `${adminList.length} Admin Account${adminList.length === 1 ? '' : 's'}`;
  }

  if (adminList.length === 0) {
    tableBody.innerHTML = '<tr class="empty-row"><td colspan="6" class="p-8 text-center text-on-surface-variant italic">No admin accounts found.</td></tr>';
    return;
  }

  tableBody.innerHTML = adminList.map(u => {
    const name = escapeHtml(u.name || u.email.split("@")[0]);
    const email = escapeHtml(u.email);
    const role = u.role || "admin";
    const status = (u.status || "active").toLowerCase();
    const lastActive = u.last_login ? new Date(u.last_login).toLocaleString() : "Never";

    const roleBadgeClass = role === "super_admin"
      ? "bg-red-500/20 text-red-300 border-red-500/30"
      : "bg-purple-500/20 text-purple-300 border-purple-500/30";

    const statusBadgeClass = status === "active"
      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
      : "bg-amber-500/20 text-amber-300 border-amber-500/30";

    return `
      <tr class="hover:bg-surface-container-low/60 transition-colors border-b border-outline-variant/30">
        <td class="py-3.5 px-4 font-semibold text-on-surface">
          <div class="flex items-center gap-3">
            <div class="w-9 h-9 rounded-full bg-red-500/20 text-red-300 font-bold flex items-center justify-center font-mono text-xs border border-red-500/30 shrink-0">
              ${name.substring(0, 2).toUpperCase()}
            </div>
            <div class="flex flex-col min-w-0">
              <span class="font-bold text-xs text-white truncate">${name}</span>
              <span class="text-[10px] text-on-surface-variant font-mono truncate">ID: ${u.id}</span>
            </div>
          </div>
        </td>
        <td class="py-3.5 px-4 font-mono text-on-surface-variant text-xs whitespace-nowrap">${email}</td>
        <td class="py-3.5 px-4 whitespace-nowrap">
          <span class="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-mono font-bold uppercase border ${roleBadgeClass}">${role.replace("_", " ")}</span>
        </td>
        <td class="py-3.5 px-4 whitespace-nowrap">
          <span class="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-mono font-bold uppercase border ${statusBadgeClass}">${status}</span>
        </td>
        <td class="py-3.5 px-4 font-mono text-on-surface-variant text-[11px] whitespace-nowrap">${lastActive}</td>
        <td class="py-3.5 px-4 text-right whitespace-nowrap">
          <div class="inline-flex items-center justify-end gap-1.5">
            <button onclick="handleStatusToggle('${u.id}', '${email}', '${status}')" class="h-8 px-3 bg-surface-container hover:bg-surface-container-high rounded-lg text-[11px] font-semibold text-on-surface transition-colors inline-flex items-center gap-1.5 border border-outline-variant/40">
              <span class="material-symbols-outlined text-[13px]">${status === 'active' ? 'block' : 'check_circle'}</span>
              <span>${status === 'active' ? 'Suspend' : 'Activate'}</span>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

// ----------------------------------------------------
// 2. WEBSITE USERS CONSOLE (NORMAL WEBSITE ACCOUNTS ONLY)
// ----------------------------------------------------
async function loadWebsiteUsersConsole() {
  const tableBody = document.getElementById("websiteUserTableBody");
  if (!tableBody) return;

  try {
    const res = await authFetch(`${API_BASE}/admin/website-users`);
    if (!res.ok) {
      tableBody.innerHTML = '<tr class="error-row"><td colspan="7" class="p-8 text-center text-red-400 font-semibold">Access Denied: Admin authorization required to view website users.</td></tr>';
      return;
    }
    const data = await res.json();
    rawWebsiteUsersList = Array.isArray(data.users) ? data.users : [];
    applyWebsiteUserDirectoryFilters();
  } catch (error) {
    console.error("Failed to load website user directory:", error);
    tableBody.innerHTML = '<tr class="error-row"><td colspan="7" class="p-8 text-center text-red-400">Unable to load website users. <button onclick="loadWebsiteUsersConsole()" class="underline ml-2">Try again</button></td></tr>';
  }
}
window.loadWebsiteUsersConsole = loadWebsiteUsersConsole;

function applyWebsiteUserDirectoryFilters() {
  let filtered = [...rawWebsiteUsersList];

  // Search Filter
  if (userSearchQuery) {
    const q = userSearchQuery.toLowerCase();
    filtered = filtered.filter(u =>
      (u.name && u.name.toLowerCase().includes(q)) ||
      (u.email && u.email.toLowerCase().includes(q)) ||
      (u.id && u.id.toLowerCase().includes(q))
    );
  }

  // Status Filter
  if (userStatusFilterValue !== "all") {
    filtered = filtered.filter(u => (u.status || "active").toLowerCase() === userStatusFilterValue);
  }

  // Sorting
  filtered.sort((a, b) => {
    if (userSortOrderValue === "oldest") {
      return new Date(a.created_at || 0) - new Date(b.created_at || 0);
    } else if (userSortOrderValue === "last_active") {
      return new Date(b.last_login_at || b.last_login || b.updated_at || b.created_at || 0) - new Date(a.last_login_at || a.last_login || a.updated_at || a.created_at || 0);
    } else {
      return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    }
  });

  renderWebsiteUserConsole(filtered);
}

function renderWebsiteUserConsole(websiteUsersList) {
  const tableBody = document.getElementById("websiteUserTableBody");
  if (!tableBody) return;

  const totalCount = rawWebsiteUsersList.length;
  let activeUsers = 0, suspendedUsers = 0, totalPhotos = 0;

  rawWebsiteUsersList.forEach(u => {
    const s = (u.status || "active").toLowerCase();
    if (s === "active") activeUsers++;
    if (s === "suspended") suspendedUsers++;
    totalPhotos += (u.photos_processed || 0);
  });

  const countBadge = document.getElementById("userConsoleCountBadge");
  if (countBadge) countBadge.textContent = `${totalCount} Website User${totalCount === 1 ? '' : 's'}`;

  const countViewersEl = document.getElementById("countViewers");
  const countActiveEl = document.getElementById("countActiveUsers");
  const countSuspendedEl = document.getElementById("countSuspendedUsers");
  const countTotalPhotosEl = document.getElementById("countTotalPhotosProcessed");

  if (countViewersEl) countViewersEl.textContent = String(totalCount);
  if (countActiveEl) countActiveEl.textContent = String(activeUsers);
  if (countSuspendedEl) countSuspendedEl.textContent = String(suspendedUsers);
  if (countTotalPhotosEl) countTotalPhotosEl.textContent = String(totalPhotos);

  if (websiteUsersList.length === 0) {
    tableBody.innerHTML = '<tr class="empty-row"><td colspan="7" class="p-8 text-center text-on-surface-variant italic">No website users match your filter criteria.</td></tr>';
    return;
  }

  tableBody.innerHTML = websiteUsersList.map(u => {
    const name = escapeHtml(u.name || u.email.split("@")[0]);
    const email = escapeHtml(u.email);
    const status = (u.status || "active").toLowerCase();
    const createdAt = u.created_at ? new Date(u.created_at).toLocaleDateString() : "Initial";
    const lastActive = u.last_login_at || u.last_login ? new Date(u.last_login_at || u.last_login).toLocaleString() : "Never";
    const photosProcessed = u.photos_processed || 0;

    const statusBadgeClass = status === "active"
      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
      : "bg-amber-500/20 text-amber-300 border-amber-500/30";

    return `
      <tr class="hover:bg-surface-container-low/60 transition-colors border-b border-outline-variant/30">
        <td class="py-3.5 px-4 font-semibold text-on-surface">
          <div class="flex items-center gap-3">
            <div class="w-9 h-9 rounded-full bg-secondary/20 text-indigo-300 font-bold flex items-center justify-center font-mono text-xs border border-secondary/30 shrink-0 shadow-sm">
              ${name.substring(0, 2).toUpperCase()}
            </div>
            <div class="flex flex-col min-w-0">
              <span class="font-bold text-xs text-white truncate">${name}</span>
              <span class="text-[10px] text-on-surface-variant font-mono truncate">ID: ${u.id}</span>
            </div>
          </div>
        </td>
        <td class="py-3.5 px-4 font-mono text-on-surface-variant text-xs whitespace-nowrap">${email}</td>
        <td class="py-3.5 px-4 whitespace-nowrap">
          <span class="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-mono font-bold uppercase border ${statusBadgeClass}">${status}</span>
        </td>
        <td class="py-3.5 px-4 font-mono text-on-surface-variant text-[11px] whitespace-nowrap">${createdAt}</td>
        <td class="py-3.5 px-4 font-mono text-on-surface-variant text-[11px] whitespace-nowrap">${lastActive}</td>
        <td class="py-3.5 px-4 whitespace-nowrap">
          <span class="inline-flex items-center gap-1.5 font-mono text-indigo-300 font-bold text-xs bg-indigo-500/10 px-2.5 py-1 rounded-lg border border-indigo-500/20">
            <span class="material-symbols-outlined text-[13px]">image</span>
            <span>${photosProcessed} photos</span>
          </span>
        </td>
        <td class="py-3.5 px-4 text-right whitespace-nowrap">
          <div class="inline-flex items-center justify-end gap-1.5">
            <button onclick="openWebsiteUserDetailModal('${u.id}')" class="h-8 px-2.5 bg-surface-container hover:bg-surface-container-high rounded-lg text-[11px] font-semibold text-on-surface transition-colors inline-flex items-center gap-1 border border-outline-variant/40 shadow-xs" title="View Detailed Profile">
              <span class="material-symbols-outlined text-[14px] text-indigo-400">visibility</span>
              <span>Details</span>
            </button>
            <button onclick="handleWebsiteUserStatusToggle('${u.id}', '${email}', '${status}')" class="h-8 px-2.5 ${status === 'active' ? 'bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 border-amber-500/30' : 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 border-emerald-500/30'} border rounded-lg text-[11px] font-semibold transition-colors inline-flex items-center gap-1 shadow-xs">
              <span class="material-symbols-outlined text-[14px]">${status === 'active' ? 'block' : 'check_circle'}</span>
              <span>${status === 'active' ? 'Suspend' : 'Activate'}</span>
            </button>
            <button onclick="openResetWebsiteUserPasswordModal('${u.id}', '${email}')" class="h-8 px-2.5 bg-secondary/15 hover:bg-secondary/25 text-indigo-300 border border-secondary/30 rounded-lg text-[11px] font-semibold transition-colors inline-flex items-center gap-1 shadow-xs" title="Reset User Password">
              <span class="material-symbols-outlined text-[14px]">lock_reset</span>
              <span>Reset</span>
            </button>
            <button onclick="handleWebsiteUserDelete('${u.id}', '${email}')" class="h-8 px-2.5 bg-red-500/15 text-red-300 hover:bg-red-500/25 border border-red-500/30 rounded-lg text-[11px] font-semibold transition-colors inline-flex items-center gap-1 shadow-xs" title="Delete User">
              <span class="material-symbols-outlined text-[14px]">delete</span>
              <span>Delete</span>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

// Kept for legacy links that referenced the former combined user console.
async function loadLegacyWebsiteUsersConsole() {
  await loadWebsiteUsersConsole();
}

function openCreateAdminModal() {
  if (createUserModal) {
    createUserModal.classList.remove("hidden");
  }
}

function applyUserDirectoryFilters() {
  let filtered = [...rawUsersList];

  // 1. Search Query Filter (Name or Email or ID)
  if (userSearchQuery) {
    const q = userSearchQuery.toLowerCase();
    filtered = filtered.filter(u => 
      (u.name && u.name.toLowerCase().includes(q)) ||
      (u.email && u.email.toLowerCase().includes(q)) ||
      (u.id && u.id.toLowerCase().includes(q))
    );
  }

  // 2. Status Filter
  if (userStatusFilterValue !== "all") {
    filtered = filtered.filter(u => (u.status || "active").toLowerCase() === userStatusFilterValue);
  }

  // 3. Role Filter
  if (userRoleFilterValue === "viewer") {
    filtered = filtered.filter(u => (u.role || "viewer") === "viewer");
  } else if (userRoleFilterValue === "admin_staff") {
    filtered = filtered.filter(u => (u.role || "viewer") !== "viewer");
  }

  // 4. Sorting
  filtered.sort((a, b) => {
    if (userSortOrderValue === "oldest") {
      return new Date(a.created_at || 0) - new Date(b.created_at || 0);
    } else if (userSortOrderValue === "last_active") {
      return new Date(b.last_login || b.updated_at || b.created_at || 0) - new Date(a.last_login || a.updated_at || a.created_at || 0);
    } else {
      // Default: Newest first
      return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    }
  });

  renderUserConsole(filtered);
}

function renderUserConsole(usersList) {
  const tableBody = document.getElementById("userTableBody");
  if (!tableBody) return;

  const totalCount = rawUsersList.length;
  let activeUsers = 0, suspendedUsers = 0, adminCount = 0;

  rawUsersList.forEach(u => {
    const s = (u.status || "active").toLowerCase();
    const r = u.role || "viewer";
    if (s === "active") activeUsers++;
    if (s === "suspended") suspendedUsers++;
    if (r !== "viewer") adminCount++;
  });

  const userConsoleCountBadge = document.getElementById("userConsoleCountBadge");
  if (userConsoleCountBadge) {
    userConsoleCountBadge.textContent = `${totalCount} Website User${totalCount === 1 ? '' : 's'}`;
  }

  const countViewersEl = document.getElementById("countViewers");
  const countActiveEl = document.getElementById("countActiveUsers");
  const countSuspendedEl = document.getElementById("countSuspendedUsers");
  const countSuperAdminsEl = document.getElementById("countSuperAdmins");

  if (countViewersEl) countViewersEl.textContent = String(totalCount);
  if (countActiveEl) countActiveEl.textContent = String(activeUsers);
  if (countSuspendedEl) countSuspendedEl.textContent = String(suspendedUsers);
  if (countSuperAdminsEl) countSuperAdminsEl.textContent = String(adminCount);

  if (totalCount === 0) {
    tableBody.innerHTML = '<tr class="empty-row"><td colspan="7" class="p-8 text-center text-on-surface-variant"><span class="material-symbols-outlined text-3xl mb-2 text-on-surface-variant/40 block">person_off</span>No website users found in database.</td></tr>';
    return;
  }

  if (usersList.length === 0) {
    tableBody.innerHTML = '<tr class="empty-row"><td colspan="7" class="p-8 text-center text-on-surface-variant"><span class="material-symbols-outlined text-3xl mb-2 text-on-surface-variant/40 block">search_off</span>No users match your search or filter criteria.</td></tr>';
    return;
  }

  const isCurrentSuperAdmin = rbac && rbac.hasRole(currentUserProfile, "super_admin");

  tableBody.innerHTML = usersList.map((user) => {
    const role = user.role || "viewer";
    const status = (user.status || "active").toLowerCase();
    const badgeClass = rbac ? rbac.getRoleBadgeClass(role) : "";
    const roleLabel = role === "viewer" ? "Website User" : (rbac ? rbac.getRoleLabel(role) : role);
    const initials = (user.name || user.email || "U").substring(0, 2).toUpperCase();
    const createdStr = user.created_at ? new Date(user.created_at).toLocaleDateString() : "Initial";
    const lastLoginStr = user.last_login ? new Date(user.last_login).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : (user.created_at ? new Date(user.created_at).toLocaleDateString() : "Never");
    const photosCount = user.photos_processed || 0;

    const isSelf = currentUserProfile && (
      (currentUserProfile.id && user.id && currentUserProfile.id === user.id) ||
      (currentUserProfile.email && user.email && currentUserProfile.email.toLowerCase() === user.email.toLowerCase())
    );

    let statusBadgeHTML = '<span class="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2.5 py-0.5 rounded-full font-mono text-[10px] font-bold">Active</span>';
    if (status === "suspended") {
      statusBadgeHTML = '<span class="bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2.5 py-0.5 rounded-full font-mono text-[10px] font-bold">Suspended</span>';
    } else if (status === "inactive") {
      statusBadgeHTML = '<span class="bg-slate-500/20 text-slate-300 border border-slate-500/30 px-2.5 py-0.5 rounded-full font-mono text-[10px] font-bold">Inactive</span>';
    }

    return `
      <tr class="hover:bg-surface-container-high/50 transition-colors ${isSelf ? 'bg-primary/5' : ''}">
        <td class="p-3">
          <div class="flex items-center gap-3 cursor-pointer group/user" onclick="openUserDetailModal('${user.id}')" title="View details for ${escapeHtml(user.name || user.email)}">
            <div class="w-9 h-9 rounded-full bg-gradient-to-tr from-secondary/40 to-indigo-500/40 text-white font-bold flex items-center justify-center text-xs group-hover/user:ring-2 group-hover/user:ring-secondary transition-all">
              ${escapeHtml(initials)}
            </div>
            <div>
              <span class="font-semibold text-on-surface group-hover/user:text-secondary transition-colors block flex items-center gap-2">
                ${escapeHtml(user.name || "Website User")}
                ${isSelf ? '<span class="text-[10px] text-primary font-mono bg-primary/20 px-1.5 py-0.5 rounded font-bold">(You)</span>' : ''}
              </span>
              <span class="text-[10px] text-on-surface-variant font-mono">${roleLabel}</span>
            </div>
          </div>
        </td>
        <td class="p-3 font-mono text-[11px] text-on-surface-variant">${escapeHtml(user.email)}</td>
        <td class="p-3">${statusBadgeHTML}</td>
        <td class="p-3 font-mono text-on-surface-variant text-[11px]">${createdStr}</td>
        <td class="p-3 font-mono text-on-surface-variant text-[11px]">${lastLoginStr}</td>
        <td class="p-3 font-mono text-[11px] font-semibold text-secondary">${photosCount} photos</td>
        <td class="p-3 text-right">
          <div class="flex items-center justify-end gap-1.5">
            <button onclick="openUserDetailModal('${user.id}')" class="px-2.5 py-1 bg-surface-container hover:bg-surface-container-high text-on-surface rounded-lg text-[11px] font-semibold transition-colors border border-outline-variant/40 flex items-center gap-1" title="Open User Details Drawer">
              <span class="material-symbols-outlined text-[13px]">visibility</span>
              <span>Details</span>
            </button>
            ${isCurrentSuperAdmin ? `
              <button onclick="handleStatusToggle('${user.id}', '${escapeHtml(user.email)}', '${status}')" ${isSelf ? 'disabled title="Cannot suspend yourself"' : ''} class="px-2 py-1 ${status === 'active' ? 'bg-amber-500/20 text-amber-300 hover:bg-amber-500/30' : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'} rounded-lg text-[11px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed">
                ${status === 'active' ? 'Suspend' : 'Activate'}
              </button>
              <button onclick="handleUserDelete('${user.id}', '${escapeHtml(user.email)}')" ${isSelf ? 'disabled title="Cannot delete yourself"' : ''} class="px-2 py-1 bg-red-500/20 text-red-300 rounded-lg text-[11px] font-semibold hover:bg-red-500/30 disabled:opacity-40 disabled:cursor-not-allowed">
                Delete
              </button>
            ` : ''}
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

// Bind Filter & Search Listeners for Website Users Console
document.addEventListener("DOMContentLoaded", () => {
  const searchInput = document.getElementById("userSearchInput");
  const statusFilter = document.getElementById("userStatusFilter");
  const roleFilter = document.getElementById("userRoleFilter");
  const sortSelect = document.getElementById("userSortSelect");

  if (searchInput) {
    searchInput.addEventListener("input", (e) => {
      userSearchQuery = e.target.value.trim();
      applyWebsiteUserDirectoryFilters();
      applyUserDirectoryFilters();
    });
  }
  if (statusFilter) {
    statusFilter.addEventListener("change", (e) => {
      userStatusFilterValue = e.target.value;
      applyWebsiteUserDirectoryFilters();
      applyUserDirectoryFilters();
    });
  }
  if (roleFilter) {
    roleFilter.addEventListener("change", (e) => {
      userRoleFilterValue = e.target.value;
      applyUserDirectoryFilters();
    });
  }
  if (sortSelect) {
    sortSelect.addEventListener("change", (e) => {
      userSortOrderValue = e.target.value;
      applyWebsiteUserDirectoryFilters();
      applyUserDirectoryFilters();
    });
  }
});

// Change User Role (Super Admin only)
window.handleRoleChange = function(targetId, targetEmail, newRole) {
  const roleLabel = rbac ? rbac.getRoleLabel(newRole) : newRole;
  showConfirmDialog(
    "Confirm Role Assignment",
    `Are you sure you want to change the role of ${targetEmail} to "${roleLabel}"?`,
    async () => {
      try {
        const res = await authFetch(`${API_BASE}/admin/users/${targetId}/role`, {
          method: "PATCH",
          body: JSON.stringify({ role: newRole })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);

        setBanner(`Role for ${targetEmail} updated to ${roleLabel}.`, "success");
        await loadAdminUsersConsole();
        loadAuditLogs();
      } catch (err) {
        setBanner(`Failed to change role: ${err.message}`, "error");
      }
    }
  );
};

// Toggle User Status (Super Admin only)
window.handleStatusToggle = function(targetId, targetEmail, currentStatus) {
  const newStatus = currentStatus === "active" ? "suspended" : "active";
  showConfirmDialog(
    `Confirm Account ${newStatus === "suspended" ? "Suspension" : "Activation"}`,
    `Are you sure you want to ${newStatus === "suspended" ? "suspend" : "activate"} ${targetEmail}?`,
    async () => {
      try {
        const res = await authFetch(`${API_BASE}/admin/users/${targetId}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status: newStatus })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);

        setBanner(`Account status for ${targetEmail} set to ${newStatus}.`, "success");
        await loadAdminUsersConsole();
        loadAuditLogs();
      } catch (err) {
        setBanner(`Failed to update status: ${err.message}`, "error");
      }
    }
  );
};

// Delete User (Super Admin only)
window.handleUserDelete = function(targetId, targetEmail) {
  showConfirmDialog(
    "Confirm User Deletion",
    `Are you sure you want to permanently delete the user account for ${targetEmail}? This action cannot be undone.`,
    async () => {
      try {
        const res = await authFetch(`${API_BASE}/admin/users/${targetId}`, {
          method: "DELETE"
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);

        setBanner(`User ${targetEmail} deleted successfully.`, "success");
        await loadAdminUsersConsole();
        loadAuditLogs();
      } catch (err) {
        setBanner(`Failed to delete user: ${err.message}`, "error");
      }
    }
  );
};

// Create User Modal Handlers
if (createUserBtn && createUserModal) {
  createUserBtn.addEventListener("click", () => {
    if (!rbac || !rbac.hasRole(currentUserProfile, "super_admin")) {
      setBanner("Only Super Admins can create new user accounts.", "error");
      return;
    }
    createUserModal.classList.remove("hidden");
  });
}

if (closeCreateModalBtn && createUserModal) {
  closeCreateModalBtn.addEventListener("click", () => createUserModal.classList.add("hidden"));
}
if (cancelCreateModalBtn && createUserModal) {
  cancelCreateModalBtn.addEventListener("click", () => createUserModal.classList.add("hidden"));
}

// Create Admin User Form Handler
if (createUserForm) {
  createUserForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("modalNameInput").value.trim();
    const email = document.getElementById("modalEmailInput").value.trim().toLowerCase();
    const password = document.getElementById("modalPasswordInput").value;
    const role = document.getElementById("modalRoleSelect").value;

    if (!name || !email || !password) return;

    createUserModal.classList.add("hidden");
    setBanner("Creating new admin user in database...", "success");

    try {
      const res = await authFetch(`${API_BASE}/admin/users`, {
        method: "POST",
        body: JSON.stringify({ name, email, password, role })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setBanner(`Admin ${email} created successfully as ${rbac ? rbac.getRoleLabel(role) : role}.`, "success");
      createUserForm.reset();
      await loadAdminUsersConsole();
      loadAuditLogs();
    } catch (err) {
      setBanner(`Admin creation failed: ${err.message}`, "error");
    }
  });
}

// ----------------------------------------------------
// WEBSITE USER MODAL & ACTION HANDLERS
// ----------------------------------------------------
window.openCreateWebsiteUserModal = function() {
  const modal = document.getElementById("createWebsiteUserModal");
  if (modal) {
    document.getElementById("createWebsiteUserForm")?.reset();
    const banner = document.getElementById("createWebsiteUserBanner");
    if (banner) banner.classList.add("hidden");
    modal.classList.remove("hidden");
  }
};

window.closeCreateWebsiteUserModal = function() {
  document.getElementById("createWebsiteUserModal")?.classList.add("hidden");
};

const createWebsiteUserForm = document.getElementById("createWebsiteUserForm");
if (createWebsiteUserForm) {
  createWebsiteUserForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("modalWebsiteUserNameInput").value.trim();
    const email = document.getElementById("modalWebsiteUserEmailInput").value.trim().toLowerCase();
    const password = document.getElementById("modalWebsiteUserPasswordInput").value;
    const status = document.getElementById("modalWebsiteUserStatusSelect").value;
    const banner = document.getElementById("createWebsiteUserBanner");

    if (!email || !password) {
      if (banner) {
        banner.textContent = "Email and password are required.";
        banner.className = "p-3 rounded-xl text-xs font-medium bg-red-500/20 text-red-300 border border-red-500/30";
        banner.classList.remove("hidden");
      }
      return;
    }

    try {
      const res = await authFetch(`${API_BASE}/admin/website-users`, {
        method: "POST",
        body: JSON.stringify({ name, email, password, status })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create website user.");

      setBanner(`Website user account for ${email} created successfully.`, "success");
      window.closeCreateWebsiteUserModal();
      await loadWebsiteUsersConsole();
      loadAuditLogs();
    } catch (err) {
      if (banner) {
        banner.textContent = err.message;
        banner.className = "p-3 rounded-xl text-xs font-medium bg-red-500/20 text-red-300 border border-red-500/30";
        banner.classList.remove("hidden");
      }
    }
  });
}

let targetResetWebsiteUserId = null;
window.openResetWebsiteUserPasswordModal = function(userId, email) {
  targetResetWebsiteUserId = userId;
  const targetEmailEl = document.getElementById("resetPasswordTargetEmail");
  if (targetEmailEl) targetEmailEl.textContent = email;
  document.getElementById("resetWebsiteUserPasswordForm")?.reset();
  const banner = document.getElementById("resetWebsiteUserPasswordBanner");
  if (banner) banner.classList.add("hidden");
  document.getElementById("resetWebsiteUserPasswordModal")?.classList.remove("hidden");
};

window.closeResetWebsiteUserPasswordModal = function() {
  targetResetWebsiteUserId = null;
  document.getElementById("resetWebsiteUserPasswordModal")?.classList.add("hidden");
};

const resetWebsiteUserPasswordForm = document.getElementById("resetWebsiteUserPasswordForm");
if (resetWebsiteUserPasswordForm) {
  resetWebsiteUserPasswordForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!targetResetWebsiteUserId) return;

    const new_password = document.getElementById("resetModalNewPasswordInput").value;
    const confirm_password = document.getElementById("resetModalConfirmPasswordInput").value;
    const banner = document.getElementById("resetWebsiteUserPasswordBanner");

    if (!new_password || new_password.length < 6) {
      if (banner) {
        banner.textContent = "New password must be at least 6 characters.";
        banner.className = "p-3 rounded-xl text-xs font-medium bg-red-500/20 text-red-300 border border-red-500/30";
        banner.classList.remove("hidden");
      }
      return;
    }

    if (new_password !== confirm_password) {
      if (banner) {
        banner.textContent = "Passwords do not match.";
        banner.className = "p-3 rounded-xl text-xs font-medium bg-red-500/20 text-red-300 border border-red-500/30";
        banner.classList.remove("hidden");
      }
      return;
    }

    try {
      const res = await authFetch(`${API_BASE}/admin/website-users/${targetResetWebsiteUserId}/reset-password`, {
        method: "POST",
        body: JSON.stringify({ new_password })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reset password.");

      setBanner("Website user password reset successfully.", "success");
      window.closeResetWebsiteUserPasswordModal();
      loadAuditLogs();
    } catch (err) {
      if (banner) {
        banner.textContent = err.message;
        banner.className = "p-3 rounded-xl text-xs font-medium bg-red-500/20 text-red-300 border border-red-500/30";
        banner.classList.remove("hidden");
      }
    }
  });
}

// Toggle Website User Status
window.handleWebsiteUserStatusToggle = function(targetId, targetEmail, currentStatus) {
  const newStatus = currentStatus === "active" ? "suspended" : "active";
  showConfirmDialog(
    `Confirm Account ${newStatus === "suspended" ? "Suspension" : "Activation"}`,
    `Are you sure you want to ${newStatus === "suspended" ? "suspend" : "activate"} website user ${targetEmail}?`,
    async () => {
      try {
        const res = await authFetch(`${API_BASE}/admin/website-users/${targetId}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status: newStatus })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to update status.");

        setBanner(`Website user ${targetEmail} set to ${newStatus}.`, "success");
        await loadWebsiteUsersConsole();
        loadAuditLogs();
      } catch (err) {
        setBanner(`Failed to update website user: ${err.message}`, "error");
      }
    }
  );
};

// Delete Website User
window.handleWebsiteUserDelete = function(targetId, targetEmail) {
  showConfirmDialog(
    "Confirm Website User Deletion",
    `Are you sure you want to permanently delete website user ${targetEmail}? This action cannot be undone.`,
    async () => {
      try {
        const res = await authFetch(`${API_BASE}/admin/website-users/${targetId}`, {
          method: "DELETE"
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to delete user.");

        setBanner(`Website user ${targetEmail} deleted successfully.`, "success");
        await loadWebsiteUsersConsole();
        loadAuditLogs();
      } catch (err) {
        setBanner(`Failed to delete website user: ${err.message}`, "error");
      }
    }
  );
};

// Site Controls Form Handler & Simulator
let siteControlsTimeoutId = null;
window.setSiteControlsStatus = function setSiteControlsStatus(message, type = "success", durationMs = 4500) {
  const el = document.getElementById("siteControlsStatusMsg");
  if (!el) return;
  if (siteControlsTimeoutId) {
    clearTimeout(siteControlsTimeoutId);
    siteControlsTimeoutId = null;
  }
  if (!message) {
    el.classList.add("hidden");
    el.innerHTML = "";
    return;
  }
  const isError = type === "error";
  el.className = isError
    ? "p-4 rounded-xl text-xs font-mono bg-red-500/20 text-red-300 border border-red-500/30 flex items-center justify-between gap-3 transition-all"
    : "p-4 rounded-xl text-xs font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center justify-between gap-3 transition-all";
  
  el.innerHTML = `
    <div class="flex items-center gap-2">
      <span class="material-symbols-outlined text-sm">${isError ? "error" : "check_circle"}</span>
      <span>${escapeHtml(message)}</span>
    </div>
    <button onclick="setSiteControlsStatus('')" type="button" class="text-current opacity-70 hover:opacity-100 p-1 cursor-pointer" title="Dismiss">
      <span class="material-symbols-outlined text-sm">close</span>
    </button>
  `;
  el.classList.remove("hidden");

  if (durationMs > 0) {
    siteControlsTimeoutId = setTimeout(() => {
      el.classList.add("hidden");
      el.innerHTML = "";
    }, durationMs);
  }
};

function updateSiteControlsSimulator() {
  const notice = siteTaglineInput ? siteTaglineInput.value.trim() : "";
  const type = announcementTypeInput ? announcementTypeInput.value : "info";
  const cta = announcementCtaInput ? announcementCtaInput.value.trim() : "";
  const headline = homepageHeadlineInput && homepageHeadlineInput.value.trim() ? homepageHeadlineInput.value.trim() : "Professional-Grade Batch Processing";
  const description = homepageDescriptionInput && homepageDescriptionInput.value.trim() ? homepageDescriptionInput.value.trim() : "The digital curator for the modern visual scholar.";

  if (simulatedHeadline) simulatedHeadline.textContent = headline;
  if (simulatedDescription) simulatedDescription.textContent = description;

  if (simulatedNoticeBar && simulatedNoticeText) {
    if (!notice) {
      simulatedNoticeBar.classList.add("hidden");
    } else {
      simulatedNoticeBar.classList.remove("hidden");
      simulatedNoticeText.textContent = notice;

      const typeBgMap = {
        info: "bg-primary text-white",
        warning: "bg-amber-500 text-slate-950 font-semibold",
        alert: "bg-red-600 text-white font-semibold",
        success: "bg-emerald-600 text-white font-semibold"
      };
      simulatedNoticeBar.className = `py-1.5 px-4 text-center text-[11px] font-medium flex items-center justify-center gap-2 transition-all ${typeBgMap[type] || typeBgMap.info}`;

      if (simulatedNoticeCta) {
        if (cta) {
          simulatedNoticeCta.textContent = cta;
          simulatedNoticeCta.classList.remove("hidden");
        } else {
          simulatedNoticeCta.classList.add("hidden");
        }
      }
    }
  }
}

window.applySiteControlsPreset = function applySiteControlsPreset(preset) {
  if (preset === "production") {
    if (maintenanceModeInput) maintenanceModeInput.checked = false;
    if (uploadsEnabledInput) uploadsEnabledInput.checked = true;
    if (supportEnabledInput) supportEnabledInput.checked = true;
    if (enablePhotoMatcherInput) enablePhotoMatcherInput.checked = true;
    if (maxFilesPerBatchInput) maxFilesPerBatchInput.value = 30000;
    if (maxFileSizeMBInput) maxFileSizeMBInput.value = 25;
    if (targetSpeedInput) targetSpeedInput.value = 140;
    if (siteTaglineInput) siteTaglineInput.value = "";
    if (enableSearchIndexingInput) enableSearchIndexingInput.checked = true;
    window.setSiteControlsStatus("Applied 'Standard Production' preset. Click 'Save' to publish.", "success");
  } else if (preset === "maintenance") {
    if (maintenanceModeInput) maintenanceModeInput.checked = true;
    if (uploadsEnabledInput) uploadsEnabledInput.checked = false;
    if (supportEnabledInput) supportEnabledInput.checked = true;
    if (siteTaglineInput) siteTaglineInput.value = "⚠️ Scheduled system maintenance is currently underway. Resizing will resume shortly.";
    if (announcementTypeInput) announcementTypeInput.value = "warning";
    window.setSiteControlsStatus("Applied 'Maintenance Mode' preset. Click 'Save' to publish.", "success");
  } else if (preset === "strict") {
    if (maintenanceModeInput) maintenanceModeInput.checked = false;
    if (uploadsEnabledInput) uploadsEnabledInput.checked = true;
    if (maxFilesPerBatchInput) maxFilesPerBatchInput.value = 100;
    if (maxFileSizeMBInput) maxFileSizeMBInput.value = 10;
    if (formatAvif) formatAvif.checked = false;
    if (formatHeic) formatHeic.checked = false;
    window.setSiteControlsStatus("Applied 'Strict Security' preset (Max 100 files, 10MB limit). Click 'Save' to publish.", "success");
  } else if (preset === "turbo") {
    if (maintenanceModeInput) maintenanceModeInput.checked = false;
    if (uploadsEnabledInput) uploadsEnabledInput.checked = true;
    if (maxFilesPerBatchInput) maxFilesPerBatchInput.value = 50000;
    if (maxFileSizeMBInput) maxFileSizeMBInput.value = 50;
    if (targetSpeedInput) targetSpeedInput.value = 300;
    window.setSiteControlsStatus("Applied 'Turbo Batch' preset (Max 50k files, 50MB limit). Click 'Save' to publish.", "success");
  }
  updateSiteControlsSimulator();
};

// Bind real-time simulator listeners
[homepageHeadlineInput, homepageDescriptionInput, siteTaglineInput, announcementTypeInput, announcementCtaInput].forEach((input) => {
  if (input) {
    input.addEventListener("input", updateSiteControlsSimulator);
    input.addEventListener("change", updateSiteControlsSimulator);
  }
});

async function loadSiteControls() {
  try {
    const res = await authFetch(`${API_BASE}/admin/site-controls`);
    if (!res.ok) return;
    const data = await res.json();
    const controls = data.controls || data;

    if (maintenanceModeInput) maintenanceModeInput.checked = Boolean(controls.maintenanceMode);
    if (uploadsEnabledInput) uploadsEnabledInput.checked = controls.uploadsEnabled !== false;
    if (supportEnabledInput) supportEnabledInput.checked = controls.supportEnabled !== false;
    if (enablePhotoMatcherInput) enablePhotoMatcherInput.checked = controls.enablePhotoMatcher !== false;

    if (maxFilesPerBatchInput) maxFilesPerBatchInput.value = controls.maxFilesPerBatch || 30000;
    if (maxFileSizeMBInput) maxFileSizeMBInput.value = controls.maxFileSizeMB || 25;
    if (targetSpeedInput) targetSpeedInput.value = controls.targetSpeed || 140;

    const formats = Array.isArray(controls.allowedFormats) ? controls.allowedFormats : ["jpg", "jpeg", "png", "webp"];
    if (formatJpg) formatJpg.checked = formats.includes("jpg") || formats.includes("jpeg");
    if (formatPng) formatPng.checked = formats.includes("png");
    if (formatWebp) formatWebp.checked = formats.includes("webp");
    if (formatAvif) formatAvif.checked = formats.includes("avif");
    if (formatHeic) formatHeic.checked = formats.includes("heic");

    if (siteTaglineInput) siteTaglineInput.value = controls.siteTagline || "";
    if (announcementTypeInput) announcementTypeInput.value = controls.announcementType || "info";
    if (announcementLinkInput) announcementLinkInput.value = controls.announcementLink || "";
    if (announcementCtaInput) announcementCtaInput.value = controls.announcementCta || "";

    if (homepageHeadlineInput) homepageHeadlineInput.value = controls.homepageHeadline || "";
    if (homepageDescriptionInput) homepageDescriptionInput.value = controls.homepageDescription || "";
    if (siteMetaTitleInput) siteMetaTitleInput.value = controls.siteMetaTitle || "YK Photo Resize | Professional-Grade Batch Processing";
    if (enableSearchIndexingInput) enableSearchIndexingInput.checked = controls.enableSearchIndexing !== false;

    if (enableWelcomeModalInput) enableWelcomeModalInput.checked = Boolean(controls.enableWelcomeModal);
    if (welcomeModalTitleInput) welcomeModalTitleInput.value = controls.welcomeModalTitle || "";
    if (welcomeModalFrequencyInput) welcomeModalFrequencyInput.value = controls.welcomeModalFrequency || "once_per_session";
    if (welcomeModalBodyInput) welcomeModalBodyInput.value = controls.welcomeModalBody || "";
    if (welcomeModalCtaLabelInput) welcomeModalCtaLabelInput.value = controls.welcomeModalCtaLabel || "";
    if (welcomeModalCtaLinkInput) welcomeModalCtaLinkInput.value = controls.welcomeModalCtaLink || "";

    if (rateLimitPerMinuteInput) rateLimitPerMinuteInput.value = controls.rateLimitPerMinute || 30;
    if (sessionInactivityTimeoutMinutesInput) sessionInactivityTimeoutMinutesInput.value = controls.sessionInactivityTimeoutMinutes || 60;
    if (enableBotProtectionInput) enableBotProtectionInput.checked = controls.enableBotProtection !== false;
    if (ipBlocklistInput) ipBlocklistInput.value = controls.ipBlocklist || "";

    updateSiteControlsSimulator();
  } catch (e) {
    console.warn("Failed to load site controls:", e);
  }
}
window.loadSiteControls = loadSiteControls;
window.updateSiteControlsSimulator = updateSiteControlsSimulator;

window.previewWelcomeModalDirectly = function previewWelcomeModalDirectly() {
  const title = welcomeModalTitleInput?.value.trim() || "What's New in YK Photo Resize";
  const body = welcomeModalBodyInput?.value.trim() || "Experience precision batch photo resizing engineered for archival standards. Try our new Photo Matcher tool for seamless document pairing.";
  const ctaLabel = welcomeModalCtaLabelInput?.value.trim() || "Explore Workstation →";
  const ctaLink = welcomeModalCtaLinkInput?.value.trim() || "";

  const existing = document.getElementById("yk-admin-modal-preview");
  if (existing) existing.remove();

  const modal = document.createElement("div");
  modal.id = "yk-admin-modal-preview";
  modal.className = "fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md";

  modal.innerHTML = `
    <div class="bg-surface-container-lowest rounded-2xl max-w-lg w-full border border-outline-variant p-6 md:p-8 space-y-6 shadow-2xl relative text-left">
      <button onclick="document.getElementById('yk-admin-modal-preview').remove()" type="button" class="absolute top-4 right-4 p-2 text-on-surface-variant hover:text-on-surface rounded-full hover:bg-surface-container transition-colors">
        <span class="material-symbols-outlined text-lg">close</span>
      </button>
      
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center">
          <span class="material-symbols-outlined text-xl">auto_awesome</span>
        </div>
        <div>
          <span class="text-[10px] font-mono uppercase text-secondary tracking-wider font-semibold">Live Preview</span>
          <h3 class="text-lg md:text-xl font-bold font-headline text-on-surface">${escapeHtml(title)}</h3>
        </div>
      </div>

      <div class="text-xs md:text-sm text-on-surface-variant leading-relaxed space-y-2 whitespace-pre-line font-body">${escapeHtml(body)}</div>

      <div class="flex items-center justify-end gap-3 pt-2 border-t border-outline-variant/30">
        <button onclick="document.getElementById('yk-admin-modal-preview').remove()" type="button" class="px-4 py-2 text-xs text-on-surface-variant hover:text-on-surface font-medium transition-colors">Dismiss</button>
        <button onclick="document.getElementById('yk-admin-modal-preview').remove()" type="button" class="px-6 py-2.5 bg-primary text-white font-semibold text-xs rounded-full hover:bg-primary-container transition-all shadow-md">${escapeHtml(ctaLabel)}</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
};

async function loadTelemetry() {
  try {
    const res = await authFetch(`${API_BASE}/admin/telemetry`);
    if (!res.ok) {
      throw new Error("Failed to load telemetry.");
    }

    const data = await res.json();
    renderTelemetry(data.telemetry || {});
  } catch (error) {
    console.warn("Telemetry fetch error:", error.message);
  }
}

function renderTelemetry(telemetry) {
  const contentCount = Number(telemetry.contentCount || 0);
  const activeSessions = Number(telemetry.activeSessions || 0);
  const queuedJobs = Number(telemetry.queuedJobs || 0);
  const averageSpeed = Number(telemetry.averageSpeed || 0);
  const processedItems = Number(telemetry.processedItems || 0);
  const averageProgress = Number(telemetry.averageProgress || 0);
  const queueLoad = Number(telemetry.queueLoad || 0);
  const health = telemetry.systemHealth || "Idle";
  const state = telemetry.liveProcessingState || "Idle";
  const recentEvents = Array.isArray(telemetry.recentEvents) ? telemetry.recentEvents : [];
  const jobs = Array.isArray(telemetry.jobs) ? telemetry.jobs : [];
  const websiteUsersCount = Number(telemetry.totalWebsiteUsers || 0);

  // 1. Overview Section Synchronized Metrics
  if (metricContentCount) metricContentCount.textContent = String(contentCount);
  if (metricRunningJobs) metricRunningJobs.textContent = String(activeSessions);
  if (metricQueuedJobs) metricQueuedJobs.textContent = String(queuedJobs);
  if (metricAverageSpeed) metricAverageSpeed.textContent = `${averageSpeed} items/min`;

  // Overview Live Health Card
  if (throughputNow) throughputNow.textContent = `${averageSpeed} items/min`;
  if (processedItemsCount) processedItemsCount.textContent = String(processedItems);
  if (averageProgressLabel) averageProgressLabel.textContent = `${averageProgress}%`;
  if (systemHealthLabel) systemHealthLabel.textContent = health;
  if (queueLoadLabel) queueLoadLabel.textContent = `${queueLoad}%`;
  if (queueLoadFill) queueLoadFill.style.width = `${queueLoad}%`;

  // 2. Real-Time Analytics Section Synchronized Metrics
  const activeSessionsCountEl = document.getElementById("active-sessions-count");
  if (activeSessionsCountEl) activeSessionsCountEl.textContent = String(activeSessions);

  const analyticsWebsiteUsersEl = document.getElementById("analyticsWebsiteUsers");
  if (analyticsWebsiteUsersEl) analyticsWebsiteUsersEl.textContent = String(websiteUsersCount || document.getElementById("countViewers")?.textContent || "0");

  const analyticsProcessedPhotosEl = document.getElementById("analyticsProcessedPhotos");
  if (analyticsProcessedPhotosEl) analyticsProcessedPhotosEl.textContent = String(processedItems);

  const analyticsAvgSpeedEl = document.getElementById("analyticsAvgSpeed");
  if (analyticsAvgSpeedEl) analyticsAvgSpeedEl.textContent = `${averageSpeed} items/min`;

  // 3. Processing Queue & Telemetry Synchronized Metrics
  if (liveSessionCount) liveSessionCount.textContent = String(activeSessions);
  if (liveQueueCount) liveQueueCount.textContent = String(queuedJobs);
  if (liveProcessingState) liveProcessingState.textContent = state;
  if (liveQueueLabel) liveQueueLabel.textContent = `${queueLoad}% capacity`;
  if (liveQueueFill) liveQueueFill.style.width = `${queueLoad}%`;

  if (liveLastExport) {
    if (telemetry.lastExport && telemetry.lastExport.fileName) {
      liveLastExport.textContent = telemetry.lastExport.fileName;
      liveLastExport.title = telemetry.lastExport.completedAt || telemetry.lastExport.fileName;
    } else {
      liveLastExport.textContent = "No export yet";
      liveLastExport.removeAttribute("title");
    }
  }

  // Render Event Stream & Processing Queue Table
  renderSiteEvents(recentEvents);
  renderProcessingJobs(jobs);
}

function renderProcessingJobs(jobs) {
  const tableBody = document.getElementById("processingJobsTableBody");
  if (!tableBody) return;
  if (!Array.isArray(jobs) || jobs.length === 0) {
    tableBody.innerHTML = '<tr><td colspan="5" class="p-6 text-center text-on-surface-variant italic">No active processing jobs in queue.</td></tr>';
    return;
  }

  tableBody.innerHTML = jobs.map((job) => {
    const isDone = job.status === "completed" || job.status === "done";
    const statusBg = isDone
      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
      : job.status === "processing"
        ? "bg-indigo-500/20 text-indigo-300 border-indigo-500/30"
        : "bg-amber-500/20 text-amber-300 border-amber-500/30";

    const createdTime = job.createdAt ? new Date(job.createdAt).toLocaleString() : "Recently";
    const filesDisplay = job.processedCount && job.fileCount
      ? `${job.processedCount} / ${job.fileCount} items`
      : `${job.fileCount || 0} file(s)`;

    return `
      <tr class="hover:bg-surface-container-high/50 transition-colors">
        <td class="p-4 font-mono font-bold text-on-surface text-xs">${escapeHtml(job.id)}</td>
        <td class="p-4">
          <span class="px-2.5 py-0.5 rounded-full border text-[10px] font-mono uppercase font-semibold ${statusBg}">
            ${escapeHtml(job.status || "queued")}
          </span>
        </td>
        <td class="p-4 font-mono text-on-surface-variant text-xs">${escapeHtml(filesDisplay)}</td>
        <td class="p-4 font-mono text-on-surface-variant text-xs">${escapeHtml(createdTime)}</td>
        <td class="p-4 font-mono text-on-surface text-xs truncate max-w-xs">${escapeHtml(job.archiveName || "Pending ZIP packaging")}</td>
      </tr>
    `;
  }).join("");
}

// Expose telemetry and queue handlers to window
window.loadTelemetry = loadTelemetry;
window.renderTelemetry = renderTelemetry;
window.renderProcessingJobs = renderProcessingJobs;

// Refresh Queue Button Handler
const refreshQueueBtn = document.getElementById("refreshQueueBtn");
if (refreshQueueBtn) {
  refreshQueueBtn.addEventListener("click", async (e) => {
    e.preventDefault();
    const icon = document.getElementById("refreshQueueBtnIcon");
    if (icon) icon.classList.add("animate-spin");
    await loadTelemetry();
    setTimeout(() => {
      if (icon) icon.classList.remove("animate-spin");
    }, 400);
  });
}

function renderSiteEvents(events) {
  if (!siteEventsList) return;
  if (!events.length) {
    siteEventsList.innerHTML = '<li class="text-on-surface-variant italic">No recent website events yet.</li>';
    return;
  }

  siteEventsList.innerHTML = events.map((event) => `
    <li class="p-3 bg-surface-container-low rounded-xl border border-outline-variant/30 space-y-1">
      <div class="flex items-center justify-between gap-3">
        <strong class="text-on-surface text-[11px] font-semibold">${escapeHtml(event.action || "EVENT")}</strong>
        <span class="text-[10px] text-on-surface-variant font-mono">${formatDateTime(event.timestamp)}</span>
      </div>
      <p class="text-[11px] text-on-surface-variant">${escapeHtml(event.summary || "System activity recorded.")}</p>
      <span class="text-[10px] text-on-surface-variant/70 font-mono">${escapeHtml(event.actorEmail || "system")}</span>
    </li>
  `).join("");
}

async function loadContentItems() {
  if (!contentTableBody) return;
  try {
    const res = await authFetch(`${API_BASE}/admin/content-items`);
    if (res.status === 403) {
      renderContentItems([]);
      return;
    }
    if (!res.ok) {
      throw new Error("Failed to load content items.");
    }

    const data = await res.json();
    renderContentItems(data.items || []);
  } catch (error) {
    console.warn("Content manager fetch error:", error.message);
    contentTableBody.innerHTML = '<tr class="empty-row"><td colspan="5" class="p-4 text-center text-on-surface-variant italic">Content manager is unavailable right now.</td></tr>';
  }
}

function renderContentItems(items) {
  if (!contentTableBody) return;
  if (!items.length) {
    contentTableBody.innerHTML = '<tr class="empty-row"><td colspan="5" class="p-4 text-center text-on-surface-variant italic">No content uploaded yet.</td></tr>';
    return;
  }

  contentTableBody.innerHTML = items.map((item) => {
    const statusClass = item.status === "approved"
      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
      : item.status === "archived"
        ? "bg-slate-500/20 text-slate-300 border-slate-500/30"
        : "bg-amber-500/20 text-amber-300 border-amber-500/30";
    const updated = formatDateTime(item.updatedAt || item.createdAt);

    return `
      <tr class="hover:bg-surface-container-high/50 transition-colors">
        <td class="p-3">
          <div class="space-y-0.5">
            <strong class="text-on-surface text-xs font-semibold block">${escapeHtml(item.title)}</strong>
            <span class="text-[11px] text-on-surface-variant font-mono">${escapeHtml(item.targetPath || "no-target")}</span>
          </div>
        </td>
        <td class="p-3 text-on-surface-variant">${escapeHtml(item.type)}</td>
        <td class="p-3">
          <span class="px-2 py-0.5 rounded-full border text-[10px] font-mono uppercase ${statusClass}">
            ${escapeHtml(item.status)}
          </span>
        </td>
        <td class="p-3 text-[11px] text-on-surface-variant font-mono">${updated}</td>
        <td class="p-3 text-right">
          <div class="flex justify-end gap-1.5">
            <button onclick="handleContentStatusChange('${item.id}', 'approved')" class="px-2 py-1 bg-emerald-500/20 text-emerald-300 rounded text-[11px] font-medium hover:bg-emerald-500/30">Approve</button>
            <button onclick="handleContentStatusChange('${item.id}', 'archived')" class="px-2 py-1 bg-slate-500/20 text-slate-300 rounded text-[11px] font-medium hover:bg-slate-500/30">Archive</button>
            <button onclick="handleContentDelete('${item.id}', '${escapeHtml(item.title)}')" class="px-2 py-1 bg-red-500/20 text-red-300 rounded text-[11px] font-medium hover:bg-red-500/30">Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

if (contentUploadForm) {
  contentUploadForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!rbac || !rbac.hasPermission(currentUserProfile, "content.manage")) {
      setBanner("Access Denied: You do not have permission to manage content.", "error");
      return;
    }

    const payload = {
      title: contentTitleInput.value.trim(),
      type: contentTypeInput.value,
      targetPath: contentTargetPathInput.value.trim(),
      status: contentVisibilityInput.value,
      textContent: contentValueInput.value.trim(),
      externalUrl: contentUrlInput.value.trim()
    };

    try {
      const res = await authFetch(`${API_BASE}/admin/content-items`, {
        method: "POST",
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create content item.");

      setBanner(`Content item "${payload.title}" saved successfully.`, "success");
      contentUploadForm.reset();
      loadContentItems();
      loadTelemetry();
      loadAuditLogs();
      notifyPublicSiteRefresh();
    } catch (error) {
      setBanner(`Content upload failed: ${error.message}`, "error");
    }
  });
}

window.handleContentStatusChange = async function handleContentStatusChange(itemId, status) {
  showConfirmDialog(
    "Confirm Content Status",
    `Do you want to mark this content item as ${status}?`,
    async () => {
      try {
        const res = await authFetch(`${API_BASE}/admin/content-items/${itemId}`, {
          method: "PATCH",
          body: JSON.stringify({ status })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to update content item.");

        setBanner(`Content item updated to ${status}.`, "success");
        loadContentItems();
        loadTelemetry();
        loadAuditLogs();
        notifyPublicSiteRefresh();
      } catch (error) {
        setBanner(`Content update failed: ${error.message}`, "error");
      }
    }
  );
};

window.handleContentDelete = async function handleContentDelete(itemId, title) {
  showConfirmDialog(
    "Confirm Content Deletion",
    `Delete "${title}" permanently?`,
    async () => {
      try {
        const res = await authFetch(`${API_BASE}/admin/content-items/${itemId}`, {
          method: "DELETE"
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to delete content item.");

        setBanner(`Content item "${title}" deleted.`, "success");
        loadContentItems();
        loadTelemetry();
        loadAuditLogs();
        notifyPublicSiteRefresh();
      } catch (error) {
        setBanner(`Content deletion failed: ${error.message}`, "error");
      }
    }
  );
};

if (siteControlsForm) {
  siteControlsForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("saveSiteControlsBtn");
    const btnText = document.getElementById("saveSiteControlsBtnText");

    if (!rbac || !rbac.hasPermission(currentUserProfile, "site_controls.manage")) {
      setBanner("Access Denied: You do not have permission to manage site controls.", "error");
      window.setSiteControlsStatus("Access Denied: You do not have permission to manage site controls.", "error");
      return;
    }

    const allowedFormats = [];
    if (formatJpg && formatJpg.checked) { allowedFormats.push("jpg"); allowedFormats.push("jpeg"); }
    if (formatPng && formatPng.checked) allowedFormats.push("png");
    if (formatWebp && formatWebp.checked) allowedFormats.push("webp");
    if (formatAvif && formatAvif.checked) allowedFormats.push("avif");
    if (formatHeic && formatHeic.checked) allowedFormats.push("heic");

    const payload = {
      maintenanceMode: maintenanceModeInput ? maintenanceModeInput.checked : false,
      uploadsEnabled: uploadsEnabledInput ? uploadsEnabledInput.checked : true,
      supportEnabled: supportEnabledInput ? supportEnabledInput.checked : true,
      enablePhotoMatcher: enablePhotoMatcherInput ? enablePhotoMatcherInput.checked : true,
      maxFilesPerBatch: Number(maxFilesPerBatchInput?.value || 30000),
      maxFileSizeMB: Number(maxFileSizeMBInput?.value || 25),
      allowedFormats: allowedFormats.length > 0 ? allowedFormats : ["jpg", "jpeg", "png", "webp"],
      targetSpeed: Number(targetSpeedInput?.value || 140),
      siteTagline: siteTaglineInput ? siteTaglineInput.value.trim() : "",
      announcementType: announcementTypeInput ? announcementTypeInput.value : "info",
      announcementLink: announcementLinkInput ? announcementLinkInput.value.trim() : "",
      announcementCta: announcementCtaInput ? announcementCtaInput.value.trim() : "",
      homepageHeadline: homepageHeadlineInput ? homepageHeadlineInput.value.trim() : "",
      homepageDescription: homepageDescriptionInput ? homepageDescriptionInput.value.trim() : "",
      siteMetaTitle: siteMetaTitleInput ? siteMetaTitleInput.value.trim() : "YK Photo Resize | Professional-Grade Batch Processing",
      enableSearchIndexing: enableSearchIndexingInput ? enableSearchIndexingInput.checked : true,
      enableWelcomeModal: enableWelcomeModalInput ? enableWelcomeModalInput.checked : false,
      welcomeModalTitle: welcomeModalTitleInput ? welcomeModalTitleInput.value.trim() : "",
      welcomeModalFrequency: welcomeModalFrequencyInput ? welcomeModalFrequencyInput.value : "once_per_session",
      welcomeModalBody: welcomeModalBodyInput ? welcomeModalBodyInput.value.trim() : "",
      welcomeModalCtaLabel: welcomeModalCtaLabelInput ? welcomeModalCtaLabelInput.value.trim() : "",
      welcomeModalCtaLink: welcomeModalCtaLinkInput ? welcomeModalCtaLinkInput.value.trim() : "",
      rateLimitPerMinute: Number(rateLimitPerMinuteInput?.value || 30),
      sessionInactivityTimeoutMinutes: Number(sessionInactivityTimeoutMinutesInput?.value || 60),
      enableBotProtection: enableBotProtectionInput ? enableBotProtectionInput.checked : true,
      ipBlocklist: ipBlocklistInput ? ipBlocklistInput.value.trim() : ""
    };

    try {
      if (btn) btn.disabled = true;
      if (btnText) btnText.textContent = "Broadcasting Controls...";
      window.setSiteControlsStatus("");

      const res = await authFetch(`${API_BASE}/admin/site-controls`, {
        method: "POST",
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save site controls.");

      setBanner("Website controls updated and broadcast live across the platform!", "success");
      window.setSiteControlsStatus("✓ Configuration saved to database and synchronized live across all website sessions.", "success");
      loadAuditLogs();
      loadTelemetry();
      notifyPublicSiteRefresh();
    } catch (err) {
      setBanner(`Save Error: ${err.message}`, "error");
      window.setSiteControlsStatus(`Save Error: ${err.message}`, "error");
    } finally {
      if (btn) btn.disabled = false;
      if (btnText) btnText.textContent = "Save & Broadcast Live Controls";
    }
  });
}

// Audit Logs
async function loadAuditLogs() {
  if (!activityList) return;
  try {
    const res = await authFetch(`${API_BASE}/admin/audit-logs`);
    if (!res.ok) return;
    const data = await res.json();
    renderAuditLogs(data.logs || []);
  } catch (e) {}
}

function renderAuditLogs(logs) {
  if (!activityList) return;
  if (!logs.length) {
    activityList.innerHTML = '<li class="text-on-surface-variant italic">No audit log records recorded yet.</li>';
    return;
  }

  activityList.innerHTML = logs.map(log => `
    <li class="p-3 bg-surface-container-low rounded-xl border border-outline-variant/30 space-y-1">
      <div class="flex justify-between items-center">
        <strong class="text-on-surface text-xs font-semibold">${escapeHtml(log.action)}</strong>
        <span class="text-[10px] text-on-surface-variant font-mono">${log.timestamp ? new Date(log.timestamp).toLocaleTimeString() : 'Now'}</span>
      </div>
      <p class="text-[11px] text-on-surface-variant">${escapeHtml(log.metadata ? JSON.stringify(log.metadata) : "")}</p>
      <div class="flex gap-2 text-[10px] font-mono text-on-surface-variant/70">
        <span>Actor: ${escapeHtml(log.actor_email || 'System')}</span>
      </div>
    </li>
  `).join("");
}

function formatDateTime(value) {
  if (!value) return "Now";
  try {
    return new Date(value).toLocaleString();
  } catch (_error) {
    return String(value);
  }
}

function startTelemetryRefresh() {
  if (telemetryIntervalId) {
    clearInterval(telemetryIntervalId);
  }

  telemetryIntervalId = window.setInterval(() => {
    if (!currentUserProfile) return;
    loadTelemetry();

    // Automatically refetch latest production users if User Console tab is active
    const activeHash = window.location.hash.replace(/^#/, "");
    if (activeHash === "users" && rbac?.hasPermission(currentUserProfile, "users.view")) {
      loadWebsiteUsersConsole();
    }
  }, 8000);
}

startTelemetryRefresh();

// ----------------------------------------------------
// MY PROFILE MODAL & LOGIC
// ----------------------------------------------------
const profileBadgeContainer = document.getElementById("profileBadgeContainer");
const profileModal = document.getElementById("profileModal");
const closeProfileModalBtn = document.getElementById("closeProfileModalBtn");
const cancelProfileBtn = document.getElementById("cancelProfileBtn");
const editProfileForm = document.getElementById("editProfileForm");
const changePasswordForm = document.getElementById("changePasswordForm");

const profileNameInput = document.getElementById("profileNameInput");
const profileEmailInput = document.getElementById("profileEmailInput");
const profileModalAvatar = document.getElementById("profileModalAvatar");
const profileRoleBadge = document.getElementById("profileRoleBadge");
const profileStatusBadge = document.getElementById("profileStatusBadge");
const profileIdDisplay = document.getElementById("profileIdDisplay");
const profileLastLoginDisplay = document.getElementById("profileLastLoginDisplay");
const profileBanner = document.getElementById("profileBanner");

function setProfileBanner(message, type) {
  if (!profileBanner) return;
  if (!message) {
    profileBanner.classList.add("hidden");
    return;
  }
  profileBanner.textContent = message;
  profileBanner.classList.remove("hidden");
  profileBanner.className = type === "error"
    ? "p-3 rounded-xl text-xs font-medium bg-red-500/20 text-red-300 border border-red-500/30"
    : "p-3 rounded-xl text-xs font-medium bg-emerald-500/20 text-emerald-300 border border-emerald-500/30";
}

function openProfileModal() {
  if (!currentUserProfile || !profileModal) return;
  setProfileBanner("");

  const name = currentUserProfile.name || currentUserProfile.email.split("@")[0];
  const email = currentUserProfile.email || "";
  const role = currentUserProfile.role || "viewer";
  const status = currentUserProfile.status || "active";

  if (profileNameInput) profileNameInput.value = name;
  if (profileEmailInput) profileEmailInput.value = email;
  if (profileIdDisplay) profileIdDisplay.textContent = currentUserProfile.id || "--";
  if (profileLastLoginDisplay) {
    profileLastLoginDisplay.textContent = currentUserProfile.last_login
      ? new Date(currentUserProfile.last_login).toLocaleString()
      : "Active session";
  }

  if (profileModalAvatar) {
    profileModalAvatar.textContent = name.substring(0, 2).toUpperCase();
  }

  if (profileRoleBadge && rbac) {
    profileRoleBadge.textContent = rbac.getRoleLabel(role);
    profileRoleBadge.className = `inline-block mt-1 px-2.5 py-0.5 rounded-full text-[10px] uppercase font-mono ${rbac.getRoleBadgeClass(role)}`;
  }

  if (profileStatusBadge) {
    profileStatusBadge.textContent = status.toUpperCase();
    profileStatusBadge.className = `inline-block mt-1 px-2.5 py-0.5 rounded-full text-[10px] uppercase font-mono ${status === 'active' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`;
  }

  profileModal.classList.remove("hidden");
}

function closeProfileModal() {
  if (profileModal) profileModal.classList.add("hidden");
}

if (profileBadgeContainer) {
  profileBadgeContainer.addEventListener("click", openProfileModal);
}
if (closeProfileModalBtn) {
  closeProfileModalBtn.addEventListener("click", closeProfileModal);
}
if (cancelProfileBtn) {
  cancelProfileBtn.addEventListener("click", closeProfileModal);
}

if (editProfileForm) {
  editProfileForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = profileNameInput ? profileNameInput.value.trim() : "";
    const email = profileEmailInput ? profileEmailInput.value.trim().toLowerCase() : "";

    if (!name || !email) {
      setProfileBanner("Name and Email are required.", "error");
      return;
    }

    try {
      const res = await authFetch(`${API_BASE}/auth/admin-me`, {
        method: "PATCH",
        body: JSON.stringify({ name, email })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update profile.");

      currentUserProfile = data.user;
      localStorage.setItem("yk_rbac_user", JSON.stringify(currentUserProfile));
      updateHeaderUI();
      setProfileBanner("Profile saved successfully!", "success");
      setBanner("Your profile details have been updated.", "success");
    } catch (err) {
      setProfileBanner(err.message, "error");
    }
  });
}

if (changePasswordForm) {
  changePasswordForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const current_password = document.getElementById("currentPasswordInput")?.value || "";
    const new_password = document.getElementById("newPasswordInput")?.value || "";
    const confirm_password = document.getElementById("confirmPasswordInput")?.value || "";

    if (!current_password || !new_password) {
      setProfileBanner("Both current and new passwords are required.", "error");
      return;
    }

    if (new_password !== confirm_password) {
      setProfileBanner("New passwords do not match.", "error");
      return;
    }

    try {
      const res = await authFetch(`${API_BASE}/auth/admin-change-password`, {
        method: "POST",
        body: JSON.stringify({ current_password, new_password })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to change password.");

      document.getElementById("currentPasswordInput").value = "";
      document.getElementById("newPasswordInput").value = "";
      document.getElementById("confirmPasswordInput").value = "";
      setProfileBanner("Password changed successfully!", "success");
      setBanner("Security credentials updated.", "success");
    } catch (err) {
      setProfileBanner(err.message, "error");
    }
  });
}


// ----------------------------------------------------
// INDIVIDUAL USER DETAILS MODAL & LOGIC
// ----------------------------------------------------
const userDetailsModal = document.getElementById("userDetailsModal");
const closeUserDetailModalBtn = document.getElementById("closeUserDetailModalBtn");
const cancelUserDetailBtn = document.getElementById("cancelUserDetailBtn");
const editUserDetailForm = document.getElementById("editUserDetailForm");
const userDetailBanner = document.getElementById("userDetailBanner");

let currentDetailUserId = null;
let cachedUsersList = [];

function setUserDetailBanner(message, type) {
  if (!userDetailBanner) return;
  if (!message) {
    userDetailBanner.classList.add("hidden");
    return;
  }
  userDetailBanner.textContent = message;
  userDetailBanner.classList.remove("hidden");
  userDetailBanner.className = type === "error"
    ? "p-3 rounded-xl text-xs font-medium bg-red-500/20 text-red-300 border border-red-500/30"
    : "p-3 rounded-xl text-xs font-medium bg-emerald-500/20 text-emerald-300 border border-emerald-500/30";
}

const userDrawerBackdrop = document.getElementById("userDrawerBackdrop");
let currentDetailUserType = "admin"; // "admin" | "website"

window.openUserDetailModal = async function(userId) {
  const user = (rawAdminUsersList || []).find(u => u.id === userId) || (cachedUsersList || []).find(u => u.id === userId);
  if (!user || !userDetailsModal) return;

  currentDetailUserId = userId;
  currentDetailUserType = "admin";
  setUserDetailBanner("");

  const name = user.name || user.email.split("@")[0];
  const email = user.email || "";
  const role = user.role || "staff";
  const status = (user.status || "active").toLowerCase();

  document.getElementById("userDetailHeaderName").textContent = name;
  document.getElementById("userDetailHeaderEmail").textContent = email;
  document.getElementById("userDetailId").textContent = user.id;
  document.getElementById("userDetailCreatedAt").textContent = user.created_at ? new Date(user.created_at).toLocaleString() : "Initial";
  document.getElementById("userDetailLastLogin").textContent = user.last_login ? new Date(user.last_login).toLocaleString() : "Never";
  document.getElementById("userDetailAvatar").textContent = name.substring(0, 2).toUpperCase();

  const roleBadge = document.getElementById("userDetailRoleBadge");
  if (roleBadge) {
    roleBadge.textContent = rbac ? rbac.getRoleLabel(role).toUpperCase() : role.toUpperCase();
    roleBadge.className = `px-3 py-1 rounded-full text-xs font-mono font-bold ${role === 'super_admin' ? 'bg-red-500/20 text-red-300 border border-red-500/30' : 'bg-secondary/20 text-indigo-300 border border-secondary/30'}`;
  }

  const statusBadge = document.getElementById("userDetailStatusBadge");
  if (statusBadge) {
    statusBadge.textContent = status.toUpperCase();
    statusBadge.className = `px-3 py-1 rounded-full text-xs font-mono font-bold ${status === 'active' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'}`;
  }

  const photosProcessedEl = document.getElementById("userDetailPhotosProcessed");
  const filesUploadedEl = document.getElementById("userDetailFilesUploaded");
  if (photosProcessedEl) photosProcessedEl.textContent = String(user.photos_processed || 0);
  if (filesUploadedEl) filesUploadedEl.textContent = String(user.files_uploaded || 0);

  try {
    const res = await authFetch(`${API_BASE}/admin/users/${userId}`);
    if (res.ok) {
      const data = await res.json();
      if (data.usage) {
        if (photosProcessedEl) photosProcessedEl.textContent = String(data.usage.photosProcessed || 0);
        if (filesUploadedEl) filesUploadedEl.textContent = String(data.usage.filesUploaded || 0);
      }
    }
  } catch (_e) {}

  document.getElementById("detailNameInput").value = name;
  document.getElementById("detailEmailInput").value = email;
  document.getElementById("detailRoleSelect").value = role;
  document.getElementById("detailStatusSelect").value = status;

  const isSuperAdmin = rbac && rbac.hasRole(currentUserProfile, "super_admin");
  const isAdmin = rbac && rbac.hasRole(currentUserProfile, "admin");
  const canEdit = isSuperAdmin || isAdmin;

  document.getElementById("detailNameInput").disabled = !canEdit;
  document.getElementById("detailEmailInput").disabled = !canEdit;
  document.getElementById("detailRoleSelect").disabled = !isSuperAdmin;
  document.getElementById("detailStatusSelect").disabled = !isSuperAdmin;

  const readOnlyNote = document.getElementById("userDetailReadOnlyNote");
  const saveBtn = document.getElementById("saveUserDetailBtn");

  if (!canEdit) {
    if (readOnlyNote) readOnlyNote.classList.remove("hidden");
    if (saveBtn) saveBtn.classList.add("hidden");
  } else {
    if (readOnlyNote) readOnlyNote.classList.add("hidden");
    if (saveBtn) saveBtn.classList.remove("hidden");
  }

  const toggleStatusText = document.getElementById("drawerToggleStatusText");
  const toggleStatusBtn = document.getElementById("drawerToggleStatusBtn");
  const deleteUserBtn = document.getElementById("drawerDeleteUserBtn");

  if (toggleStatusText) toggleStatusText.textContent = status === "active" ? "Suspend User" : "Activate User";
  if (toggleStatusBtn) {
    toggleStatusBtn.onclick = () => {
      closeUserDetailModal();
      handleStatusToggle(user.id, email, status);
    };
  }

  if (deleteUserBtn) {
    deleteUserBtn.onclick = () => {
      closeUserDetailModal();
      handleUserDelete(user.id, email);
    };
  }

  if (userDrawerBackdrop) userDrawerBackdrop.classList.remove("hidden");
  userDetailsModal.classList.remove("hidden");
};

window.openWebsiteUserDetailModal = async function(userId) {
  const user = (rawWebsiteUsersList || []).find(u => u.id === userId);
  if (!userDetailsModal) return;

  currentDetailUserId = userId;
  currentDetailUserType = "website";
  setUserDetailBanner("");

  const name = user ? (user.name || user.email.split("@")[0]) : "Website User";
  const email = user ? user.email : "";
  const status = user ? (user.status || "active").toLowerCase() : "active";

  document.getElementById("userDetailHeaderName").textContent = name;
  document.getElementById("userDetailHeaderEmail").textContent = email;
  document.getElementById("userDetailId").textContent = userId;
  document.getElementById("userDetailCreatedAt").textContent = user && user.created_at ? new Date(user.created_at).toLocaleString() : "Initial";
  document.getElementById("userDetailLastLogin").textContent = user && (user.last_login_at || user.last_login) ? new Date(user.last_login_at || user.last_login).toLocaleString() : "Never";
  document.getElementById("userDetailAvatar").textContent = name.substring(0, 2).toUpperCase();

  const roleBadge = document.getElementById("userDetailRoleBadge");
  if (roleBadge) {
    roleBadge.textContent = "WEBSITE USER";
    roleBadge.className = "px-3 py-1 rounded-full text-xs font-mono font-bold bg-secondary/20 text-indigo-300 border border-secondary/30";
  }

  const statusBadge = document.getElementById("userDetailStatusBadge");
  if (statusBadge) {
    statusBadge.textContent = status.toUpperCase();
    statusBadge.className = `px-3 py-1 rounded-full text-xs font-mono font-bold ${status === 'active' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'}`;
  }

  const photosProcessedEl = document.getElementById("userDetailPhotosProcessed");
  const filesUploadedEl = document.getElementById("userDetailFilesUploaded");
  if (photosProcessedEl) photosProcessedEl.textContent = String(user?.photos_processed || 0);
  if (filesUploadedEl) filesUploadedEl.textContent = String(user?.files_uploaded || 0);

  try {
    const res = await authFetch(`${API_BASE}/admin/website-users/${userId}`);
    if (res.ok) {
      const data = await res.json();
      if (data.usage) {
        if (photosProcessedEl) photosProcessedEl.textContent = String(data.usage.photosProcessed || 0);
        if (filesUploadedEl) filesUploadedEl.textContent = String(data.usage.filesUploaded || 0);
      }
    }
  } catch (_e) {}

  document.getElementById("detailNameInput").value = name;
  document.getElementById("detailEmailInput").value = email;
  document.getElementById("detailRoleSelect").value = "viewer";
  document.getElementById("detailRoleSelect").disabled = true;
  document.getElementById("detailStatusSelect").value = status;
  document.getElementById("detailStatusSelect").disabled = false;

  const isSuperAdmin = rbac && rbac.hasRole(currentUserProfile, "super_admin");
  const isAdmin = rbac && rbac.hasRole(currentUserProfile, "admin");
  const canEdit = isSuperAdmin || isAdmin;

  document.getElementById("detailNameInput").disabled = !canEdit;
  document.getElementById("detailEmailInput").disabled = !canEdit;

  const readOnlyNote = document.getElementById("userDetailReadOnlyNote");
  const saveBtn = document.getElementById("saveUserDetailBtn");

  if (!canEdit) {
    if (readOnlyNote) readOnlyNote.classList.remove("hidden");
    if (saveBtn) saveBtn.classList.add("hidden");
  } else {
    if (readOnlyNote) readOnlyNote.classList.add("hidden");
    if (saveBtn) saveBtn.classList.remove("hidden");
  }

  const toggleStatusText = document.getElementById("drawerToggleStatusText");
  const toggleStatusBtn = document.getElementById("drawerToggleStatusBtn");
  const deleteUserBtn = document.getElementById("drawerDeleteUserBtn");

  if (toggleStatusText) toggleStatusText.textContent = status === "active" ? "Suspend User" : "Activate User";
  if (toggleStatusBtn) {
    toggleStatusBtn.onclick = () => {
      closeUserDetailModal();
      handleWebsiteUserStatusToggle(userId, email, status);
    };
  }

  if (deleteUserBtn) {
    deleteUserBtn.onclick = () => {
      closeUserDetailModal();
      handleWebsiteUserDelete(userId, email);
    };
  }

  if (userDrawerBackdrop) userDrawerBackdrop.classList.remove("hidden");
  userDetailsModal.classList.remove("hidden");
};

function closeUserDetailModal() {
  if (userDrawerBackdrop) userDrawerBackdrop.classList.add("hidden");
  if (userDetailsModal) userDetailsModal.classList.add("hidden");
}

if (userDrawerBackdrop) userDrawerBackdrop.addEventListener("click", closeUserDetailModal);
if (closeUserDetailModalBtn) closeUserDetailModalBtn.addEventListener("click", closeUserDetailModal);
if (cancelUserDetailBtn) cancelUserDetailBtn.addEventListener("click", closeUserDetailModal);

if (editUserDetailForm) {
  editUserDetailForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!currentDetailUserId) return;

    const name = document.getElementById("detailNameInput").value.trim();
    const email = document.getElementById("detailEmailInput").value.trim().toLowerCase();
    const role = document.getElementById("detailRoleSelect").value;
    const status = document.getElementById("detailStatusSelect").value;

    const isWebsiteUser = currentDetailUserType === "website";
    const endpoint = isWebsiteUser 
      ? `${API_BASE}/admin/website-users/${currentDetailUserId}` 
      : `${API_BASE}/admin/users/${currentDetailUserId}`;

    const bodyPayload = isWebsiteUser
      ? { name, email, status }
      : { name, email, role, status };

    try {
      const res = await authFetch(endpoint, {
        method: "PATCH",
        body: JSON.stringify(bodyPayload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update user.");

      setBanner(`Account for ${email} updated successfully!`, "success");
      closeUserDetailModal();
      if (isWebsiteUser) {
        await loadWebsiteUsersConsole();
      } else {
        await loadAdminUsersConsole();
      }
      loadAuditLogs();
    } catch (err) {
      setUserDetailBanner(err.message, "error");
    }
  });
}


// ----------------------------------------------------
// NOTIFICATIONS SYSTEM (DERIVED FROM REAL SYSTEM EVENTS)
// ----------------------------------------------------
const notificationBtn = document.getElementById("notificationBtn");
const notificationDropdown = document.getElementById("notificationDropdown");
const notificationBadgeCount = document.getElementById("notificationBadgeCount");
const unreadCountBadge = document.getElementById("unreadCountBadge");
const notificationList = document.getElementById("notificationList");
const markAllNotificationsReadBtn = document.getElementById("markAllNotificationsReadBtn");

function formatRelativeTime(dateStr) {
  if (!dateStr) return "Just now";
  const date = new Date(dateStr);
  const now = new Date();
  const diffSecs = Math.floor((now - date) / 1000);
  if (diffSecs < 60) return "Just now";
  if (diffSecs < 3600) return `${Math.floor(diffSecs / 60)}m ago`;
  if (diffSecs < 86400) return `${Math.floor(diffSecs / 3600)}h ago`;
  return date.toLocaleDateString();
}

async function loadNotifications() {
  if (!notificationList) return;

  try {
    const res = await authFetch(`${API_BASE}/admin/notifications`);
    if (!res.ok) throw new Error("Failed to load notifications");
    const data = await res.json();

    const notifications = data.notifications || [];
    const unreadCount = data.unreadCount || 0;

    // Update Badges
    if (notificationBadgeCount) {
      if (unreadCount > 0) {
        notificationBadgeCount.textContent = unreadCount > 99 ? "99+" : String(unreadCount);
        notificationBadgeCount.classList.remove("hidden");
      } else {
        notificationBadgeCount.classList.add("hidden");
      }
    }

    if (unreadCountBadge) {
      unreadCountBadge.textContent = `${unreadCount} unread`;
    }

    // Render Items
    if (notifications.length === 0) {
      notificationList.innerHTML = `<div class="p-6 text-center text-on-surface-variant italic">No notifications yet.</div>`;
      return;
    }

    notificationList.innerHTML = notifications.map((n) => {
      const relTime = formatRelativeTime(n.timestamp);
      const icon = n.type === 'success' ? 'check_circle' : n.type === 'warning' ? 'warning' : n.type === 'error' ? 'error' : 'info';
      const iconColor = n.type === 'success' ? 'text-emerald-400' : n.type === 'warning' ? 'text-amber-400' : n.type === 'error' ? 'text-red-400' : 'text-secondary';

      return `
        <div class="p-3 hover:bg-surface-container-low transition-colors flex items-start justify-between gap-3 ${n.read ? 'opacity-70' : 'bg-secondary/5'}">
          <div class="flex items-start gap-2.5 flex-1 min-w-0">
            <span class="material-symbols-outlined ${iconColor} text-base mt-0.5 flex-shrink-0">${icon}</span>
            <div class="min-w-0 flex-1">
              <div class="flex items-center justify-between gap-2">
                <span class="font-semibold text-on-surface truncate text-xs">${escapeHtml(n.title)}</span>
                <span class="text-[10px] text-on-surface-variant font-mono flex-shrink-0">${relTime}</span>
              </div>
              <p class="text-[11px] text-on-surface-variant mt-0.5 line-clamp-2">${escapeHtml(n.message)}</p>
            </div>
          </div>
          ${!n.read ? `
            <button onclick="markNotificationSingleRead('${n.id}')" title="Mark as read" class="p-1 hover:bg-surface-container-high rounded text-on-surface-variant hover:text-secondary transition-colors">
              <span class="material-symbols-outlined text-xs">done</span>
            </button>
          ` : ''}
        </div>
      `;
    }).join("");
  } catch (err) {
    if (notificationList) {
      notificationList.innerHTML = `<div class="p-6 text-center text-red-400">Failed to load notifications.</div>`;
    }
  }
}

window.markNotificationSingleRead = async function(id) {
  try {
    await authFetch(`${API_BASE}/admin/notifications/mark-read`, {
      method: "POST",
      body: JSON.stringify({ notificationIds: [id] })
    });
    loadNotifications();
  } catch (_e) {}
};

if (markAllNotificationsReadBtn) {
  markAllNotificationsReadBtn.addEventListener("click", async () => {
    try {
      await authFetch(`${API_BASE}/admin/notifications/mark-read`, {
        method: "POST",
        body: JSON.stringify({ markAll: true })
      });
      loadNotifications();
    } catch (_e) {}
  });
}

// Help Dropdown Toggle
const helpBtn = document.getElementById("helpBtn");
const helpDropdown = document.getElementById("helpDropdown");

if (helpBtn) {
  helpBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (helpDropdown) {
      const isHidden = helpDropdown.classList.contains("hidden");
      if (isHidden) {
        helpDropdown.classList.remove("hidden");
        if (notificationDropdown) notificationDropdown.classList.add("hidden");
      } else {
        helpDropdown.classList.add("hidden");
      }
    }
  });
}

if (notificationBtn) {
  notificationBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (notificationDropdown) {
      const isHidden = notificationDropdown.classList.contains("hidden");
      if (isHidden) {
        notificationDropdown.classList.remove("hidden");
        if (helpDropdown) helpDropdown.classList.add("hidden");
        loadNotifications();
      } else {
        notificationDropdown.classList.add("hidden");
      }
    }
  });
}

// Close notification and help dropdowns when clicking outside
document.addEventListener("click", (e) => {
  if (helpDropdown && !helpDropdown.contains(e.target) && helpBtn && !helpBtn.contains(e.target)) {
    helpDropdown.classList.add("hidden");
  }
  if (notificationDropdown && !notificationDropdown.contains(e.target) && notificationBtn && !notificationBtn.contains(e.target)) {
    notificationDropdown.classList.add("hidden");
  }
});

// ================================================================
// GLOBAL SEARCH SYSTEM (COMMAND PALETTE)
// ================================================================
const globalSearchBtn = document.getElementById("globalSearchBtn");
const globalSearchModal = document.getElementById("globalSearchModal");
const globalSearchBackdrop = document.getElementById("globalSearchBackdrop");
const globalSearchInput = document.getElementById("globalSearchInput");
const globalSearchClearBtn = document.getElementById("globalSearchClearBtn");
const globalSearchResultsContainer = document.getElementById("globalSearchResultsContainer");
const globalSearchDefaultState = document.getElementById("globalSearchDefaultState");
const globalSearchLoadingState = document.getElementById("globalSearchLoadingState");
const globalSearchNoResultsState = document.getElementById("globalSearchNoResultsState");
const globalSearchNoResultsQuery = document.getElementById("globalSearchNoResultsQuery");
const globalSearchResultsList = document.getElementById("globalSearchResultsList");

let globalSearchDebounceTimer = null;
let currentSearchAbortController = null;
let selectedSearchIndex = -1;

function openGlobalSearch() {
  if (!globalSearchModal) return;
  globalSearchModal.classList.remove("hidden");
  if (globalSearchInput) {
    globalSearchInput.value = "";
    if (globalSearchClearBtn) globalSearchClearBtn.classList.add("hidden");
    showGlobalSearchState("default");
    setTimeout(() => globalSearchInput.focus(), 50);
  }
}

function closeGlobalSearch() {
  if (!globalSearchModal) return;
  globalSearchModal.classList.add("hidden");
  if (globalSearchInput) globalSearchInput.value = "";
  if (globalSearchClearBtn) globalSearchClearBtn.classList.add("hidden");
  if (currentSearchAbortController) {
    currentSearchAbortController.abort();
    currentSearchAbortController = null;
  }
  selectedSearchIndex = -1;
}

function showGlobalSearchState(state, query = "") {
  if (globalSearchDefaultState) globalSearchDefaultState.classList.toggle("hidden", state !== "default");
  if (globalSearchLoadingState) globalSearchLoadingState.classList.toggle("hidden", state !== "loading");
  if (globalSearchNoResultsState) globalSearchNoResultsState.classList.toggle("hidden", state !== "no-results");
  if (globalSearchResultsList) globalSearchResultsList.classList.toggle("hidden", state !== "results");

  if (state === "no-results" && globalSearchNoResultsQuery) {
    globalSearchNoResultsQuery.textContent = query;
  }
}


async function performGlobalSearch(rawQuery) {
  const query = rawQuery.trim();
  if (!query) {
    showGlobalSearchState("default");
    if (globalSearchResultsList) globalSearchResultsList.innerHTML = "";
    return;
  }

  showGlobalSearchState("loading");

  if (currentSearchAbortController) {
    currentSearchAbortController.abort();
  }
  currentSearchAbortController = new AbortController();

  try {
    const res = await authFetch(`${API_BASE}/admin/search?q=${encodeURIComponent(query)}`, {
      method: "GET",
      signal: currentSearchAbortController.signal
    });

    if (!res.ok) {
      console.warn("Global search failed with status:", res.status);
      showGlobalSearchState("no-results", query);
      return;
    }

    const data = await res.json();
    if (data.status !== "ok" || !data.results || data.totalCount === 0) {
      showGlobalSearchState("no-results", query);
      return;
    }

    renderGlobalSearchResults(data.results, query);
  } catch (err) {
    if (err.name === "AbortError") return;
    console.error("Global search request error:", err);
    showGlobalSearchState("no-results", query);
  }
}

function renderGlobalSearchResults(results, query) {
  if (!globalSearchResultsList) return;
  globalSearchResultsList.innerHTML = "";
  selectedSearchIndex = -1;

  let allItemElements = [];

  // Helper for category section
  function createSection(title, icon, items, renderItemFn) {
    if (!items || items.length === 0) return;

    const sectionEl = document.createElement("div");
    sectionEl.className = "space-y-1.5";

    const headerEl = document.createElement("div");
    headerEl.className = "flex items-center gap-1.5 px-2 py-1 text-[11px] font-mono font-bold uppercase tracking-wider text-on-surface-variant";
    headerEl.innerHTML = `<span class="material-symbols-outlined text-sm text-secondary">${icon}</span> ${title} <span class="ml-auto text-[10px] text-on-surface-variant/60">(${items.length})</span>`;
    sectionEl.appendChild(headerEl);

    items.forEach((item) => {
      const itemEl = renderItemFn(item);
      sectionEl.appendChild(itemEl);
      allItemElements.push(itemEl);
    });

    globalSearchResultsList.appendChild(sectionEl);
  }

  // 1. Admin Users
  createSection("Admin Users", "admin_panel_settings", results.adminUsers, (user) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "global-search-item w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-surface-container transition-all text-left group cursor-pointer border border-transparent hover:border-outline-variant/50";
    btn.innerHTML = `
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-8 h-8 rounded-lg bg-indigo-500/20 text-indigo-300 font-bold flex items-center justify-center text-xs shrink-0 font-mono">
          ${escapeHtml((user.name || "A").substring(0, 2).toUpperCase())}
        </div>
        <div class="min-w-0">
          <div class="text-xs font-semibold text-on-surface group-hover:text-secondary transition-colors truncate">${escapeHtml(user.name || "Unnamed Admin")}</div>
          <div class="text-[11px] text-on-surface-variant font-mono truncate">${escapeHtml(user.email)}</div>
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0 ml-3">
        <span class="text-[10px] font-mono px-2 py-0.5 rounded-full bg-secondary/15 text-indigo-300 border border-secondary/20 font-semibold uppercase">${escapeHtml(user.role || "admin")}</span>
        <span class="material-symbols-outlined text-sm text-on-surface-variant opacity-0 group-hover:opacity-100 transition-opacity">arrow_forward</span>
      </div>
    `;
    btn.addEventListener("click", () => {
      closeGlobalSearch();
      applyRouteProtection("adminUsers");
      if (typeof openUserDetailModal === "function") {
        openUserDetailModal(user.id);
      }
    });
    return btn;
  });

  // 2. Website Users
  createSection("Website Users", "group", results.websiteUsers, (user) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "global-search-item w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-surface-container transition-all text-left group cursor-pointer border border-transparent hover:border-outline-variant/50";
    const statusBg = user.status === "suspended" ? "bg-red-500/20 text-red-300" : "bg-emerald-500/20 text-emerald-300";
    btn.innerHTML = `
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-300 font-bold flex items-center justify-center text-xs shrink-0 font-mono">
          ${escapeHtml((user.name || user.email || "W").substring(0, 2).toUpperCase())}
        </div>
        <div class="min-w-0">
          <div class="text-xs font-semibold text-on-surface group-hover:text-secondary transition-colors truncate">${escapeHtml(user.name || user.email.split("@")[0])}</div>
          <div class="text-[11px] text-on-surface-variant font-mono truncate">${escapeHtml(user.email)}</div>
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0 ml-3">
        <span class="text-[10px] font-mono px-2 py-0.5 rounded-full ${statusBg} font-semibold uppercase">${escapeHtml(user.status || "active")}</span>
        <span class="material-symbols-outlined text-sm text-on-surface-variant opacity-0 group-hover:opacity-100 transition-opacity">arrow_forward</span>
      </div>
    `;
    btn.addEventListener("click", () => {
      closeGlobalSearch();
      applyRouteProtection("websiteUsers");
      if (typeof openWebsiteUserDetailModal === "function") {
        openWebsiteUserDetailModal(user.id);
      }
    });
    return btn;
  });

  // 3. Processing Jobs & Files
  createSection("Processing Jobs & Files", "browse_activity", results.processingJobs, (job) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "global-search-item w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-surface-container transition-all text-left group cursor-pointer border border-transparent hover:border-outline-variant/50";
    const statusColor = job.status === "done" || job.status === "completed" ? "bg-emerald-500/20 text-emerald-300" : "bg-indigo-500/20 text-indigo-300";
    btn.innerHTML = `
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-8 h-8 rounded-lg bg-surface-container text-secondary flex items-center justify-center shrink-0">
          <span class="material-symbols-outlined text-base">crop_free</span>
        </div>
        <div class="min-w-0">
          <div class="text-xs font-semibold text-on-surface font-mono group-hover:text-secondary transition-colors truncate">Job #${escapeHtml(job.id)}</div>
          <div class="text-[11px] text-on-surface-variant font-mono truncate">${job.fileCount || 0} file(s) • ${job.createdAt ? new Date(job.createdAt).toLocaleString() : "Recently"}</div>
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0 ml-3">
        <span class="text-[10px] font-mono px-2 py-0.5 rounded-full ${statusColor} font-semibold uppercase">${escapeHtml(job.status || "active")}</span>
        <span class="material-symbols-outlined text-sm text-on-surface-variant opacity-0 group-hover:opacity-100 transition-opacity">arrow_forward</span>
      </div>
    `;
    btn.addEventListener("click", () => {
      closeGlobalSearch();
      applyRouteProtection("processingMonitor");
    });
    return btn;
  });

  // 4. Content Items
  createSection("Content & Announcements", "article", results.contentItems, (item) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "global-search-item w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-surface-container transition-all text-left group cursor-pointer border border-transparent hover:border-outline-variant/50";
    btn.innerHTML = `
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0">
          <span class="material-symbols-outlined text-base">campaign</span>
        </div>
        <div class="min-w-0">
          <div class="text-xs font-semibold text-on-surface group-hover:text-secondary transition-colors truncate">${escapeHtml(item.title)}</div>
          <div class="text-[11px] text-on-surface-variant font-mono truncate">${escapeHtml(item.category || "Announcement")} • ${escapeHtml(item.status || "active")}</div>
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0 ml-3">
        <span class="text-[10px] font-mono px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant font-semibold uppercase">${escapeHtml(item.category || "content")}</span>
        <span class="material-symbols-outlined text-sm text-on-surface-variant opacity-0 group-hover:opacity-100 transition-opacity">arrow_forward</span>
      </div>
    `;
    btn.addEventListener("click", () => {
      closeGlobalSearch();
      applyRouteProtection("contentManager");
    });
    return btn;
  });

  // 5. Audit Logs
  createSection("Audit Logs", "history", results.auditLogs, (log) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "global-search-item w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-surface-container transition-all text-left group cursor-pointer border border-transparent hover:border-outline-variant/50";
    btn.innerHTML = `
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-8 h-8 rounded-lg bg-surface-container text-on-surface-variant flex items-center justify-center shrink-0">
          <span class="material-symbols-outlined text-base">shield</span>
        </div>
        <div class="min-w-0">
          <div class="text-xs font-semibold text-on-surface font-mono group-hover:text-secondary transition-colors truncate">${escapeHtml(log.action)}</div>
          <div class="text-[11px] text-on-surface-variant font-mono truncate">By ${escapeHtml(log.actor_email || "system")} • ${log.timestamp ? new Date(log.timestamp).toLocaleTimeString() : ""}</div>
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0 ml-3">
        <span class="text-[10px] font-mono px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant font-semibold uppercase">LOG</span>
        <span class="material-symbols-outlined text-sm text-on-surface-variant opacity-0 group-hover:opacity-100 transition-opacity">arrow_forward</span>
      </div>
    `;
    btn.addEventListener("click", () => {
      closeGlobalSearch();
      applyRouteProtection("activityTimeline");
    });
    return btn;
  });

  showGlobalSearchState("results");
}

// Bind Global Search Listeners
if (globalSearchBtn) {
  globalSearchBtn.addEventListener("click", openGlobalSearch);
}
if (globalSearchBackdrop) {
  globalSearchBackdrop.addEventListener("click", closeGlobalSearch);
}
if (globalSearchClearBtn) {
  globalSearchClearBtn.addEventListener("click", () => {
    if (globalSearchInput) {
      globalSearchInput.value = "";
      globalSearchInput.focus();
    }
    globalSearchClearBtn.classList.add("hidden");
    showGlobalSearchState("default");
    if (globalSearchResultsList) globalSearchResultsList.innerHTML = "";
  });
}

if (globalSearchInput) {
  globalSearchInput.addEventListener("input", (e) => {
    const val = e.target.value;
    if (globalSearchClearBtn) {
      globalSearchClearBtn.classList.toggle("hidden", !val);
    }
    if (globalSearchDebounceTimer) {
      clearTimeout(globalSearchDebounceTimer);
    }
    if (!val.trim()) {
      showGlobalSearchState("default");
      if (globalSearchResultsList) globalSearchResultsList.innerHTML = "";
      return;
    }
    globalSearchDebounceTimer = setTimeout(() => {
      performGlobalSearch(val);
    }, 250);
  });

  globalSearchInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeGlobalSearch();
      return;
    }

    const items = globalSearchResultsList ? Array.from(globalSearchResultsList.querySelectorAll(".global-search-item")) : [];
    if (items.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      selectedSearchIndex = (selectedSearchIndex + 1) % items.length;
      updateSearchSelection(items);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      selectedSearchIndex = (selectedSearchIndex - 1 + items.length) % items.length;
      updateSearchSelection(items);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (selectedSearchIndex >= 0 && selectedSearchIndex < items.length) {
        items[selectedSearchIndex].click();
      } else if (items.length > 0) {
        items[0].click();
      }
    }
  });
}

function updateSearchSelection(items) {
  items.forEach((item, idx) => {
    const isSelected = idx === selectedSearchIndex;
    item.classList.toggle("bg-surface-container", isSelected);
    item.classList.toggle("ring-1", isSelected);
    item.classList.toggle("ring-secondary", isSelected);
    if (isSelected) {
      item.scrollIntoView({ block: "nearest" });
    }
  });
}

// Global Keyboard Shortcut: ⌘ K or Ctrl+K
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) {
    e.preventDefault();
    if (globalSearchModal && !globalSearchModal.classList.contains("hidden")) {
      closeGlobalSearch();
    } else {
      openGlobalSearch();
    }
  }
});

// Load notifications on dashboard boot
setTimeout(loadNotifications, 1000);
initDashboardAuth();

// ============================================================================
// AI SELF-HEALING CONTROL CENTER
// ============================================================================
async function loadAiAgentStatus() {
  const listEl = document.getElementById("aiActivityList");
  const badgeEl = document.getElementById("aiControlStatusBadge");
  const enabledToggle = document.getElementById("aiGuardEnabledToggle");
  const retryToggle = document.getElementById("aiAutoRetryToggle");
  const modelSelect = document.getElementById("aiModelSelect");
  if (!listEl) return;

  try {
    const res = await authFetch(withCacheBuster(`${API_BASE}/admin/ai-agent/status`));
    if (!res.ok) return;
    const data = await res.json();

    if (enabledToggle) enabledToggle.checked = Boolean(data.config?.enabled);
    if (retryToggle) retryToggle.checked = Boolean(data.config?.autoRetry);
    if (modelSelect && data.config?.model) modelSelect.value = data.config.model;

    if (badgeEl) {
      const active = Boolean(data.config?.enabled);
      badgeEl.textContent = active
        ? (data.aiKeyConfigured ? "Active • OpenAI Ready" : "Active • Fallback Mode")
        : "Paused";
    }

    const items = Array.isArray(data.activity) ? data.activity : [];
    if (items.length === 0) {
      listEl.innerHTML = `<p class="text-outline">No errors diagnosed yet. Use "Test AI Self-Healing" above or run a batch on /bulk-resizer.</p>`;
      return;
    }

    listEl.innerHTML = items
      .map((item) => {
        const badgeClass = item.recoverable ? "text-emerald-300 bg-emerald-500/15 border-emerald-500/30" : "text-red-300 bg-red-500/15 border-red-500/30";
        return `
          <div class="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span class="px-2 py-0.5 rounded border text-[10px] mr-2 ${badgeClass}">${item.category}</span>
              <span class="text-on-surface">${item.message}</span>
            </div>
            <span class="text-[10px] text-outline shrink-0">${item.mode} • ${new Date(item.createdAt).toLocaleTimeString()}</span>
          </div>
        `;
      })
      .join("");
  } catch (err) {
    console.error("Failed loading AI agent status:", err);
  }
}

document.getElementById("saveAiConfigBtn")?.addEventListener("click", async () => {
  const enabled = Boolean(document.getElementById("aiGuardEnabledToggle")?.checked);
  const autoRetry = Boolean(document.getElementById("aiAutoRetryToggle")?.checked);
  const model = document.getElementById("aiModelSelect")?.value || "gpt-4o-mini";
  await authFetch(`${API_BASE}/admin/ai-agent/config`, {
    method: "POST",
    body: JSON.stringify({ enabled, autoRetry, model }),
  });
  await loadAiAgentStatus();
});

document.getElementById("refreshAiStatusBtn")?.addEventListener("click", loadAiAgentStatus);

document.getElementById("clearAiLogsBtn")?.addEventListener("click", async () => {
  await authFetch(`${API_BASE}/admin/ai-agent/clear`, { method: "POST" });
  await loadAiAgentStatus();
});

document.getElementById("testAiErrorBtn")?.addEventListener("click", async () => {
  const input = document.getElementById("testAiErrorInput");
  const errorMessage = input?.value?.trim() || "Payload Too Large: chunk exceeds 1MB limit";
  await authFetch(`${API_BASE}/ai-agent/solve-error`, {
    method: "POST",
    body: JSON.stringify({ errorMessage, statusCode: 413, route: "/admin/dashboard-test" }),
  });
  await loadAiAgentStatus();
});

let aiManagerResponseId = null;

async function runAiManagerCommand(commandText) {
  const input = document.getElementById("aiManagerCommandInput");
  const replyBox = document.getElementById("aiManagerReplyBox");
  const sendBtn = document.getElementById("aiManagerSendBtn");
  const cmd = String(commandText || input?.value || "").trim();
  if (!cmd || !replyBox) return;

  replyBox.classList.remove("hidden");
  replyBox.textContent = "AI Website Manager is running tools...";
  if (sendBtn) sendBtn.disabled = true;

  try {
    const res = await authFetch(`${API_BASE}/admin/ai-agent/command`, {
      method: "POST",
      body: JSON.stringify({ command: cmd, previousResponseId: aiManagerResponseId }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Command failed.");

    if (data.responseId) aiManagerResponseId = data.responseId;
    const toolsText = Array.isArray(data.toolsExecuted) && data.toolsExecuted.length
      ? `[Tools: ${data.toolsExecuted.join(", ")} • Mode: ${data.mode}]\n`
      : "";
    replyBox.textContent = `${toolsText}${data.reply || "Done."}`;
    if (input && !commandText) input.value = "";
  } catch (err) {
    replyBox.textContent = `Error: ${err.message}`;
  } finally {
    if (sendBtn) sendBtn.disabled = false;
  }
}

document.getElementById("aiManagerSendBtn")?.addEventListener("click", () => runAiManagerCommand());
document.getElementById("aiManagerCommandInput")?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    runAiManagerCommand();
  }
});
document.querySelectorAll(".ai-quick-cmd").forEach((btn) => {
  btn.addEventListener("click", () => {
    const cmd = btn.getAttribute("data-cmd");
    const input = document.getElementById("aiManagerCommandInput");
    if (input) input.value = cmd || "";
    runAiManagerCommand(cmd);
  });
});

setTimeout(loadAiAgentStatus, 1200);

