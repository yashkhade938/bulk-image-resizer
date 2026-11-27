import { getSession, getUserById, getWebsiteSession, getWebsiteUserById } from "../services/db.js";

export const PERMISSIONS = {
  super_admin: ["*"], // Wildcard: Full unrestricted administrative control
  admin: [
    "dashboard.view",
    "users.view",
    "users.create",
    "users.edit",
    "site_controls.manage",
    "content.manage",
    "analytics.view",
    "processing.view",
    "audit.view"
  ],
  manager: [
    "dashboard.view",
    "users.view",
    "content.manage",
    "analytics.view",
    "processing.view"
  ],
  staff: [
    "dashboard.view",
    "content.manage",
    "processing.view"
  ],
  viewer: [
    "dashboard.view",
    "analytics.view"
  ]
};

// ============================================================
// ADMIN AUTH MIDDLEWARE — resolves from Dedicated API Key, or admin_sessions + admin_users
// ============================================================
export const SYSTEM_ADMIN_API_KEY = process.env.ADMIN_API_KEY || process.env.YK_ADMIN_API_KEY || "yk_admin_live_8f39c2d1e0a4b7c69584e2a1";

export async function requireAuth(req, res, next) {
  try {
    // 1. Dedicated Persistent Admin API Key (x-api-key header, Authorization: ApiKey <key>, or Authorization: Bearer <key>)
    const rawApiKey = req.headers["x-api-key"]
      || (req.headers.authorization?.startsWith("ApiKey ") ? req.headers.authorization.substring(7).trim() : null)
      || (req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.substring(7).trim() : null);

    if (rawApiKey && (rawApiKey === SYSTEM_ADMIN_API_KEY || (process.env.ADMIN_API_KEY && rawApiKey === process.env.ADMIN_API_KEY) || (process.env.YK_ADMIN_API_KEY && rawApiKey === process.env.YK_ADMIN_API_KEY))) {
      req.user = {
        id: "api_service_super_admin",
        name: "Dedicated Admin API Service",
        email: "api-admin@ykphotoresize.in",
        role: "super_admin",
        status: "active",
        permissions: ["*"],
      };
      req.sessionId = "api_key_auth";
      req.sessionType = "api_key";
      req.isApiKey = true;
      return next();
    }

    // 2. Admin Browser Session (Cookie-based or Bearer session token)
    let sessionId = req.cookies?.yk_admin_session || req.cookies?.session_id;

    if (!sessionId && req.headers.cookie) {
      const m1 = req.headers.cookie.match(/yk_admin_session=([^;]+)/);
      if (m1) sessionId = m1[1].trim();
      if (!sessionId) {
        const m2 = req.headers.cookie.match(/session_id=([^;]+)/);
        if (m2) sessionId = m2[1].trim();
      }
    }

    // 3. Fallback to Authorization header if session ID
    if (!sessionId && req.headers.authorization) {
      const authHeader = req.headers.authorization;
      sessionId = authHeader.startsWith("Bearer ") ? authHeader.substring(7).trim() : authHeader.trim();
    }

    if (!sessionId) {
      return res.status(401).json({ error: "Unauthorized: Missing session or API key authentication." });
    }

    // Resolve from admin_sessions table
    const session = await getSession(sessionId);
    if (!session) {
      return res.status(401).json({ error: "Unauthorized: Invalid or expired session." });
    }

    const user = await getUserById(session.user_id);
    if (!user) {
      return res.status(401).json({ error: "Unauthorized: Admin user record no longer exists." });
    }

    if (user.status === "suspended") {
      return res.status(403).json({ error: "Forbidden: Account suspended by a Super Admin." });
    }

    req.user = user;
    req.sessionId = sessionId;
    req.sessionType = "admin";
    next();
  } catch (error) {
    console.error("Admin Auth Middleware Error:", error);
    return res.status(500).json({ error: "Internal authentication error." });
  }
}

// ============================================================
// WEBSITE AUTH MIDDLEWARE — resolves from website_sessions + website_users
// ============================================================
export async function requireWebsiteAuth(req, res, next) {
  try {
    // Website session uses yk_website_session cookie
    let sessionId = req.cookies?.yk_website_session;

    if (!sessionId && req.headers.cookie) {
      const m = req.headers.cookie.match(/yk_website_session=([^;]+)/);
      if (m) sessionId = m[1].trim();
    }

    // Fallback to Authorization header
    if (!sessionId && req.headers.authorization) {
      const authHeader = req.headers.authorization;
      sessionId = authHeader.startsWith("Bearer ") ? authHeader.substring(7).trim() : authHeader.trim();
    }

    if (!sessionId) {
      return res.status(401).json({ error: "Unauthorized: Missing website session." });
    }

    // Resolve from website_sessions table only
    const session = await getWebsiteSession(sessionId);
    if (!session) {
      return res.status(401).json({ error: "Unauthorized: Invalid or expired website session." });
    }

    const user = await getWebsiteUserById(session.user_id);
    if (!user) {
      return res.status(401).json({ error: "Unauthorized: Website user record no longer exists." });
    }

    if (user.status === "suspended") {
      return res.status(403).json({ error: "Forbidden: Your account has been suspended." });
    }

    req.user = user;
    req.sessionId = sessionId;
    req.sessionType = "website";
    next();
  } catch (error) {
    console.error("Website Auth Middleware Error:", error);
    return res.status(500).json({ error: "Internal authentication error." });
  }
}

export function requireRole(allowedRoles = []) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized: Authentication required." });
    }

    const role = req.user.role || "viewer";

    // Super Admin has unrestricted access to all endpoints
    if (role === "super_admin") {
      return next();
    }

    if (Array.isArray(allowedRoles) && allowedRoles.includes(role)) {
      return next();
    }

    return res.status(403).json({
      error: `Forbidden: Required role missing. Current role: '${role}'. Allowed: [${allowedRoles.join(", ")}]`
    });
  };
}

export function requirePermission(permissionKey) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized: Authentication required." });
    }

    const role = req.user.role || "viewer";
    const userPermissions = PERMISSIONS[role] || [];

    if (userPermissions.includes("*") || userPermissions.includes(permissionKey)) {
      return next();
    }

    return res.status(403).json({
      error: `Forbidden: Missing required permission '${permissionKey}'.`
    });
  };
}
