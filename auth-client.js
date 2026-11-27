/**
 * YK Photo Resize - Central Client Authentication Manager & Route Guard
 */
(function () {
  if (window.YK_AUTH_INITIALIZED && window.YK_AUTH) {
    return;
  }
  window.YK_AUTH_INITIALIZED = true;

  const YK_AUTH = {
    user: null,
    isAuthenticated: false,
    loaded: false,
    listeners: [],
    authPromise: null,

    getToken() {
      try {
        return localStorage.getItem("yk_website_session") || sessionStorage.getItem("yk_website_session") || "";
      } catch (_e) {
        return "";
      }
    },

    setToken(token) {
      try {
        if (token) {
          localStorage.setItem("yk_website_session", token);
          sessionStorage.setItem("yk_website_session", token);
        } else {
          localStorage.removeItem("yk_website_session");
          sessionStorage.removeItem("yk_website_session");
        }
      } catch (_e) {}
    },

    getAuthHeaders(customHeaders = {}) {
      const headers = { ...customHeaders };
      const token = this.getToken();
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }
      return headers;
    },

    async safeParse(res) {
      try {
        const text = await res.text();
        if (!text) return {};
        return JSON.parse(text);
      } catch (_err) {
        return { error: res.status >= 500 ? "A temporary server error occurred. Please try again in a moment." : "An unexpected response was received." };
      }
    },

    async checkAuth() {
      if (this.authPromise) {
        return this.authPromise;
      }

      this.authPromise = (async () => {
        const token = this.getToken();
        const adminCached = localStorage.getItem("yk_rbac_user");

        if (!token && !adminCached) {
          this.user = null;
          this.isAuthenticated = false;
          this.loaded = true;
          this.notify();
          return null;
        }

        try {
          const headers = this.getAuthHeaders({ "Cache-Control": "no-cache, no-store" });
          let res = await fetch("/api/auth/me", {
            headers,
            credentials: "include"
          });
          if (!res.ok) {
            res = await fetch("/api/auth/admin-me", {
              headers,
              credentials: "include"
            });
          }
          if (res.ok) {
            const data = await this.safeParse(res);
            if (data.status === "ok" && data.user && data.user.status !== "suspended") {
              this.user = data.user;
              this.isAuthenticated = true;
              if (data.session_id) this.setToken(data.session_id);
            } else {
              this.user = null;
              this.isAuthenticated = false;
              this.setToken("");
            }
          } else if (adminCached) {
            this.user = JSON.parse(adminCached);
            this.isAuthenticated = true;
          } else {
            this.user = null;
            this.isAuthenticated = false;
            this.setToken("");
          }
        } catch (err) {
          if (adminCached) {
            try { this.user = JSON.parse(adminCached); this.isAuthenticated = true; } catch (_e) {}
          } else {
            this.user = null;
            this.isAuthenticated = false;
          }
        } finally {
          this.loaded = true;
          this.notify();
        }
        return this.user;
      })();

      return this.authPromise;
    },

    async login(email, password) {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
        credentials: "include"
      });
      const data = await this.safeParse(res);
      if (!res.ok) {
        throw new Error(data.error || "Failed to sign in. Please check your credentials.");
      }
      this.user = data.user;
      this.isAuthenticated = true;
      if (data.session_id) this.setToken(data.session_id);
      this.loaded = true;
      this.notify();
      return data;
    },

    async signup(payload) {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        credentials: "include"
      });
      const data = await this.safeParse(res);
      if (!res.ok) {
        throw new Error(data.error || "Failed to create account. Please try again.");
      }
      this.user = data.user;
      this.isAuthenticated = true;
      if (data.session_id) this.setToken(data.session_id);
      this.loaded = true;
      this.notify();
      return data;
    },

    async getProfile() {
      if (this.user) return this.user;
      return await this.checkAuth();
    },

    async updateProfile(updates) {
      const headers = this.getAuthHeaders({ "Content-Type": "application/json" });
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers,
        body: JSON.stringify(updates),
        credentials: "include"
      });
      const data = await this.safeParse(res);
      if (!res.ok) {
        throw new Error(data.error || "Failed to update profile.");
      }
      this.user = data.user;
      this.notify();
      return data.user;
    },

    async changePassword(current_password, new_password) {
      const headers = this.getAuthHeaders({ "Content-Type": "application/json" });
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers,
        body: JSON.stringify({ current_password, new_password }),
        credentials: "include"
      });
      const data = await this.safeParse(res);
      if (!res.ok) {
        throw new Error(data.error || "Failed to change password.");
      }
      return data;
    },

    async logout(e) {
      if (e && e.preventDefault) e.preventDefault();
      try {
        const headers = this.getAuthHeaders();
        await fetch("/api/auth/logout", { method: "POST", headers, credentials: "include" });
      } catch (err) {
        console.error("Logout error:", err);
      } finally {
        this.user = null;
        this.isAuthenticated = false;
        this.setToken("");
        window.location.href = "/login";
      }
    },

    protectRoute(options = {}) {
      const { requireAuth = false, redirectIfAuth = false } = options;

      const evaluate = () => {
        if (requireAuth) {
          if (!this.isAuthenticated || !this.user) {
            const target = encodeURIComponent(window.location.pathname + window.location.search);
            window.location.replace(`/login?redirect=${target}`);
            return;
          }
          // Authenticated: reveal protected UI smoothly
          const guardStyle = document.getElementById("yk-auth-guard");
          if (guardStyle) guardStyle.remove();
          const loadingScreen = document.getElementById("authLoadingScreen");
          if (loadingScreen) {
            loadingScreen.style.opacity = "0";
            setTimeout(() => loadingScreen.remove(), 200);
          }
        } else if (redirectIfAuth) {
          if (this.isAuthenticated && this.user) {
            const params = new URLSearchParams(window.location.search);
            const redirectTarget = params.get("redirect") || "/workspace";
            window.location.replace(redirectTarget);
            return;
          }
          // Unauthenticated: reveal login/signup UI
          const guardStyle = document.getElementById("yk-auth-guard");
          if (guardStyle) guardStyle.remove();
          const loadingScreen = document.getElementById("authLoadingScreen");
          if (loadingScreen) {
            loadingScreen.style.opacity = "0";
            setTimeout(() => loadingScreen.remove(), 200);
          }
        }
      };

      if (!this.loaded) {
        this.onLoad(evaluate);
      } else {
        evaluate();
      }
    },

    onLoad(fn) {
      if (this.loaded) {
        fn(this.user);
      } else {
        this.listeners.push(fn);
      }
    },

    notify() {
      this.listeners.forEach((fn) => {
        try {
          fn(this.user);
        } catch (e) {
          console.error("Auth listener error:", e);
        }
      });
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", () => this.updateUI(), { once: true });
      } else {
        this.updateUI();
      }
    },

    updateUI() {
      const navAuthShell = document.getElementById("navAuthShell");
      if (navAuthShell) {
        if (this.isAuthenticated && this.user) {
          const initials = (this.user.name || this.user.email || "U").substring(0, 2).toUpperCase();
          const displayName = this.user.name || this.user.email.split("@")[0];
          navAuthShell.innerHTML = `
            <a href="/profile" class="flex items-center gap-2 text-xs font-medium text-on-surface hover:text-primary transition-colors no-underline group" title="User Profile">
              <div class="w-8 h-8 rounded-full bg-primary text-on-primary font-bold flex items-center justify-center text-xs shadow-xs group-hover:scale-105 transition-transform">
                ${initials}
              </div>
              <span class="hidden sm:inline font-semibold text-xs tracking-tight">${displayName}</span>
            </a>
            <a href="/workspace" class="h-8 px-4 rounded-full bg-primary text-on-primary font-label text-xs font-semibold hover:bg-primary-container transition-all no-underline inline-flex items-center justify-center shadow-xs">Workspace</a>
            <button onclick="window.authClient.logout(event)" class="h-8 px-3 rounded-full text-xs font-label text-on-surface-variant hover:text-red-600 hover:bg-red-500/10 font-semibold transition-colors cursor-pointer bg-transparent border-none inline-flex items-center justify-center">Sign Out</button>
          `;
        } else {
          navAuthShell.innerHTML = `
            <a href="/login" class="h-8 px-3 text-xs font-label uppercase tracking-wider text-on-surface-variant hover:text-primary transition-colors no-underline inline-flex items-center justify-center font-semibold">Login</a>
            <a href="/signup" class="h-8 px-4 rounded-full bg-primary text-on-primary font-label text-xs font-semibold no-underline hover:bg-primary-container transition-all inline-flex items-center justify-center shadow-xs">Sign Up</a>
          `;
        }
      }
    }
  };

  function isProtectedPath(pathOrUrl) {
    if (!pathOrUrl) return false;
    try {
      const url = new URL(pathOrUrl, window.location.origin);
      if (url.origin !== window.location.origin) return false;
      const pathname = url.pathname.replace(/\/$/, '') || '/';
      const protectedRoutes = [
        '/workspace',
        '/workspace.html',
        '/photo-matcher',
        '/photo-matcher.html',
        '/profile',
        '/profile.html'
      ];
      return protectedRoutes.includes(pathname);
    } catch (_e) {
      return false;
    }
  }

  // Global Capture-Phase Link Interceptor for Protected Tools
  document.addEventListener("click", (e) => {
    const target = e.target.closest && e.target.closest('a, button, .js-start-resizing');
    if (!target) return;

    const href = target.getAttribute("href") || target.dataset.href;
    const isHashDropzone = href === "#dropZone" || href === "#uploadPanel" || href?.includes("#dropZone") || target.classList.contains("js-start-resizing");

    if (isProtectedPath(href) || isHashDropzone) {
      const token = YK_AUTH.getToken();
      if (!YK_AUTH.isAuthenticated || !token) {
        e.preventDefault();
        e.stopPropagation();
        let returnPath = "/workspace";
        if (href && !href.startsWith("#")) {
          try {
            const u = new URL(href, window.location.origin);
            returnPath = u.pathname + u.search;
          } catch (_err) {
            returnPath = href;
          }
        }
        window.location.href = "/login?redirect=" + encodeURIComponent(returnPath);
      }
    }
  }, true);

  window.YK_AUTH = YK_AUTH;
  window.authClient = YK_AUTH;

  // Trigger check immediately without waiting for DOMContentLoaded
  YK_AUTH.checkAuth();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => YK_AUTH.updateUI());
  } else {
    YK_AUTH.updateUI();
  }
})();
