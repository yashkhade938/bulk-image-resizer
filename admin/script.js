const form = document.getElementById("loginForm");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const emailError = document.getElementById("emailError");
const passwordError = document.getElementById("passwordError");
const statusMessage = document.getElementById("statusMessage");
const submitButton = document.getElementById("submitButton");
const togglePassword = document.getElementById("togglePassword");
const configHint = document.getElementById("configHint");
const googleLoginButton = document.getElementById("googleLoginButton");
const createAccountButton = document.getElementById("createAccountButton");
const createAccountLink = document.getElementById("createAccountLink");
const ADMIN_ASSET_VERSION = "20261027b";

const API_BASE = "/api";

function getStoredSessionId() {
  return sessionStorage.getItem("yk_session_id") || localStorage.getItem("yk_session_id") || "";
}

function saveSessionId(id) {
  if (!id) return;
  sessionStorage.removeItem("yk_logged_out");
  localStorage.removeItem("yk_logged_out");
  sessionStorage.setItem("yk_session_id", id);
  localStorage.setItem("yk_session_id", id);
}

function clearSessionId() {
  sessionStorage.removeItem("yk_session_id");
  sessionStorage.removeItem("yk_rbac_user");
  localStorage.removeItem("yk_session_id");
  localStorage.removeItem("yk_rbac_user");
}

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
    cache: options.cache || "no-store",
    credentials: "include"
  });
}

if (configHint) {
  configHint.classList.add("hidden");
}

function withAdminVersion(path) {
  return `${path}?v=${ADMIN_ASSET_VERSION}`;
}

function redirectToDashboard() {
  window.location.replace(withAdminVersion("/admin/dashboard"));
}

function setStatus(message, type) {
  if (!statusMessage) return;
  statusMessage.textContent = message;
  statusMessage.className = "text-xs text-center font-mono py-2";

  if (type === "error") {
    statusMessage.classList.add("text-red-400");
  } else {
    statusMessage.classList.add("text-emerald-400");
  }
}

function formatUserFriendlyError(errMessage, status) {
  const msg = (errMessage || "").toLowerCase();
  if (status === 403 || msg.includes("admin privileges") || msg.includes("access denied")) {
    return "Access denied. Admin privileges required.";
  }
  if (status === 401 || msg.includes("invalid") || msg.includes("credentials") || msg.includes("unauthorized") || msg.includes("401")) {
    return "Invalid email or password.";
  }
  if (msg.includes("fetch") || msg.includes("network") || msg.includes("failed to fetch") || msg.includes("offline")) {
    return "Unable to connect. Please check your internet connection and try again.";
  }
  if (status >= 500 || msg.includes("500") || msg.includes("server error") || msg.includes("internal")) {
    return "Something went wrong. Please try again.";
  }
  return "Invalid email or password.";
}

if (togglePassword && passwordInput) {
  togglePassword.addEventListener("click", () => {
    const isHidden = passwordInput.type === "password";
    passwordInput.type = isHidden ? "text" : "password";
    const icon = togglePassword.querySelector("#toggle-icon") || togglePassword.querySelector(".material-symbols-outlined");
    if (icon) {
      icon.textContent = isHidden ? "visibility" : "visibility_off";
    } else {
      togglePassword.textContent = isHidden ? "Hide" : "Show";
    }
  });
}

// Clean up any stray query parameters
if (window.location.search.includes("email=") || window.location.search.includes("password=")) {
  window.history.replaceState({}, document.title, window.location.pathname);
}

// Admin Login Handler: requires manual credentials entry
if (form) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (emailError) emailError.textContent = "";
    if (passwordError) passwordError.textContent = "";

    const email = emailInput ? emailInput.value.trim().toLowerCase() : "";
    const password = passwordInput ? passwordInput.value : "";

    if (!email || !password) {
      setStatus("Please enter both email and password.", "error");
      return;
    }

    try {
      setStatus("Verifying admin credentials...", "success");
      submitButton.disabled = true;

      const res = await authFetch(`${API_BASE}/auth/admin-login`, {
        method: "POST",
        body: JSON.stringify({ email, password })
      });

      const data = await res.json();

      if (!res.ok) {
        throw { message: data.error, status: res.status };
      }

      saveSessionId(data.session_id);
      sessionStorage.setItem("yk_rbac_user", JSON.stringify(data.user));
      localStorage.setItem("yk_rbac_user", JSON.stringify(data.user));
      setStatus("Admin sign in successful. Opening dashboard...", "success");
      setTimeout(redirectToDashboard, 300);
    } catch (err) {
      clearSessionId();
      const friendlyMsg = formatUserFriendlyError(err.message || err, err.status);
      setStatus(friendlyMsg, "error");
    } finally {
      submitButton.disabled = false;
    }
  });
}
