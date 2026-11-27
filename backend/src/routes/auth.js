import { Router } from "express";
import bcrypt from "bcryptjs";
import {
  getUsers, getUserById, getUserByEmail, createUser, updateUser, deleteUser,
  createSession, getSession, deleteSession, deleteUserSessions,
  getWebsiteUserByEmail, getWebsiteUserById, createWebsiteUser, updateWebsiteUser,
  createWebsiteSession, getWebsiteSession, deleteWebsiteSession, deleteWebsiteUserSessions,
  logAudit, createResetToken, getResetToken, inspectResetToken, markResetTokenUsed
} from "../services/db.js";
import { requireAuth, requireWebsiteAuth, PERMISSIONS } from "../middleware/auth.js";
import {
  sendPasswordResetEmail,
  sendWelcomeEmail,
  sendSecurityAlertEmail,
  sendContactConfirmationEmail,
  sendBatchExportSummaryEmail,
  isEmailConfigured,
  getMissingEmailConfigMessage
} from "../services/email.js";

const router = Router();

function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash, ...safeUser } = user;
  return safeUser;
}

function parseAdminSessionId(req) {
  if (req.cookies?.yk_admin_session) return req.cookies.yk_admin_session;
  if (req.cookies?.session_id) return req.cookies.session_id;
  if (req.headers.cookie) {
    const m1 = req.headers.cookie.match(/yk_admin_session=([^;]+)/);
    if (m1) return m1[1].trim();
    const m2 = req.headers.cookie.match(/session_id=([^;]+)/);
    if (m2) return m2[1].trim();
  }
  if (req.headers.authorization) return req.headers.authorization.replace("Bearer ", "").trim();
  return null;
}

function parseWebsiteSessionId(req) {
  if (req.cookies?.yk_website_session) return req.cookies.yk_website_session;
  if (req.headers.cookie) {
    const m = req.headers.cookie.match(/yk_website_session=([^;]+)/);
    if (m) return m[1].trim();
  }
  if (req.headers.authorization) return req.headers.authorization.replace("Bearer ", "").trim();
  return null;
}

function setAdminSessionCookie(req, res, sessionId) {
  const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";
  const maxAge = 7 * 24 * 60 * 60 * 1000;
  res.cookie("yk_admin_session", sessionId, { path: "/", httpOnly: true, secure: isHttps, sameSite: "lax", maxAge });
  res.cookie("session_id", sessionId, { path: "/", httpOnly: true, secure: isHttps, sameSite: "lax", maxAge });
}

function setWebsiteSessionCookie(req, res, sessionId) {
  const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";
  const maxAge = 7 * 24 * 60 * 60 * 1000;
  res.cookie("yk_website_session", sessionId, { path: "/", httpOnly: true, secure: isHttps, sameSite: "lax", maxAge });
}

function clearAdminSessionCookies(req, res) {
  const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";
  const clearOpts = [
    { path: "/", httpOnly: true, secure: isHttps, sameSite: isHttps ? "none" : "lax", expires: new Date(0), maxAge: 0 },
    { path: "/", httpOnly: true, secure: true, sameSite: "none", expires: new Date(0), maxAge: 0 },
    { path: "/", expires: new Date(0), maxAge: 0 }
  ];
  for (const name of ["yk_admin_session", "session_id", "admin_session"]) {
    for (const opts of clearOpts) { res.cookie(name, "", opts); res.clearCookie(name, opts); }
  }
}

function clearWebsiteSessionCookies(req, res) {
  const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";
  const clearOpts = [
    { path: "/", httpOnly: true, secure: isHttps, sameSite: isHttps ? "none" : "lax", expires: new Date(0), maxAge: 0 },
    { path: "/", expires: new Date(0), maxAge: 0 }
  ];
  for (const opts of clearOpts) { res.cookie("yk_website_session", "", opts); res.clearCookie("yk_website_session", opts); }
}

// ================================================================
// WEBSITE USER ENDPOINTS
// ================================================================

// POST /api/auth/login -- Website users ONLY (website_users table)
router.post("/auth/login", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    if (!email || !password) return res.status(400).json({ error: "Email and password are required." });
    const user = await getWebsiteUserByEmail(email);
    if (!user) return res.status(401).json({ error: "Invalid email or password." });
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) return res.status(401).json({ error: "Invalid email or password." });
    if (user.status === "suspended") return res.status(403).json({ error: "Your account has been suspended. Please contact support." });
    const session = await createWebsiteSession(user.id, req.ip);
    await updateWebsiteUser(user.id, { last_login_at: new Date().toISOString() });
    setWebsiteSessionCookie(req, res, session.session_id);
    await logAudit(user.id, user.email, "WEBSITE_LOGIN", null, { ip: req.ip });
    return res.json({ status: "ok", user: sanitizeUser(user), session_id: session.session_id });
  } catch (error) {
    console.error("Website Login Route Error:", error);
    return res.status(500).json({ error: "Failed to process login." });
  }
});

// POST /api/auth/logout -- Website user logout
router.post("/auth/logout", async (req, res) => {
  try {
    const sessionId = parseWebsiteSessionId(req);
    if (sessionId) {
      const session = await getWebsiteSession(sessionId);
      if (session && session.user_id) { await deleteWebsiteUserSessions(session.user_id); }
      else { await deleteWebsiteSession(sessionId); }
    }
    clearWebsiteSessionCookies(req, res);
    return res.json({ status: "ok", message: "Logged out successfully." });
  } catch (error) {
    clearWebsiteSessionCookies(req, res);
    return res.json({ status: "ok", message: "Logged out." });
  }
});

// GET /api/auth/me -- Website user profile
router.get("/auth/me", requireWebsiteAuth, async (req, res) => {
  return res.json({ status: "ok", user: sanitizeUser(req.user), session_id: req.sessionId });
});

// PATCH /api/auth/me -- Update website user profile
router.patch("/auth/me", requireWebsiteAuth, async (req, res) => {
  try {
    const updates = {};
    if (req.body.name !== undefined) {
      const name = String(req.body.name).trim();
      if (!name) return res.status(400).json({ error: "Name cannot be empty." });
      if (name.length > 120) return res.status(400).json({ error: "Name must be 120 characters or fewer." });
      updates.name = name;
    }
    if (req.body.email !== undefined) {
      const email = String(req.body.email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
      if (email !== String(req.user.email || "").toLowerCase()) {
        const existing = await getWebsiteUserByEmail(email);
        if (existing && existing.id !== req.user.id) return res.status(409).json({ error: "That email address is already used by another account." });
      }
      updates.email = email;
    }
    if (Object.keys(updates).length === 0) return res.status(400).json({ error: "No supported profile fields were provided." });
    const updated = await updateWebsiteUser(req.user.id, updates);
    if (!updated) return res.status(404).json({ error: "User record not found." });
    await logAudit(req.user.id, updated.email, "WEBSITE_PROFILE_UPDATED", req.user.id, { fields: Object.keys(updates) });
    return res.json({ status: "ok", user: sanitizeUser(updated) });
  } catch (error) {
    console.error("Update Website Profile Error:", error);
    return res.status(500).json({ error: "Failed to update your profile." });
  }
});

// POST /api/auth/change-password -- Website user change password
router.post("/auth/change-password", requireWebsiteAuth, async (req, res) => {
  try {
    const currentPassword = String(req.body.current_password || "");
    const newPassword = String(req.body.new_password || "");
    if (!currentPassword || !newPassword) return res.status(400).json({ error: "Current password and new password are both required." });
    if (newPassword.length < 8) return res.status(400).json({ error: "New password must be at least 8 characters." });
    const isMatch = await bcrypt.compare(currentPassword, req.user.password_hash);
    if (!isMatch) return res.status(401).json({ error: "Your current password is incorrect." });
    const isSame = await bcrypt.compare(newPassword, req.user.password_hash);
    if (isSame) return res.status(400).json({ error: "New password must be different from your current password." });
    const password_hash = await bcrypt.hash(newPassword, 10);
    await updateWebsiteUser(req.user.id, { password_hash });
    await logAudit(req.user.id, req.user.email, "WEBSITE_PASSWORD_CHANGED", req.user.id, {});

    // Asynchronously dispatch security alert notification
    try {
      const origin = req.get("origin") || "https://ykphotoresize.in";
      sendSecurityAlertEmail({ toEmail: req.user.email, name: req.user.name, action: "Password Changed", ip: req.ip, origin }).catch((err) => {
        console.warn("[Security Alert Notice]:", err.message);
      });
    } catch (_e) {}

    return res.json({ status: "ok", message: "Password updated successfully." });
  } catch (error) {
    console.error("Change Password Error:", error);
    return res.status(500).json({ error: "Failed to change your password." });
  }
});

// POST /api/auth/signup and /api/auth/register -- Website registration (website_users ONLY)
async function handleSignup(req, res) {
  try {
    const name = String(req.body.name || req.body.fullName || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const confirmPassword = req.body.confirmPassword || req.body.confirm_password;
    if (!email || !password) return res.status(400).json({ error: "Email and password are required." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Please enter a valid email address." });
    if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters long." });
    if (confirmPassword !== undefined && String(confirmPassword) !== password) return res.status(400).json({ error: "Passwords do not match." });
    const existingUser = await getWebsiteUserByEmail(email);
    if (existingUser) return res.status(409).json({ error: "An account with this email address already exists. Please log in." });
    const password_hash = await bcrypt.hash(password, 10);
    const displayName = name || email.split("@")[0];
    const newUser = await createWebsiteUser({ name: displayName, email, password_hash, status: "active" });
    const session = await createWebsiteSession(newUser.id, req.ip);
    await updateWebsiteUser(newUser.id, { last_login_at: new Date().toISOString() });
    setWebsiteSessionCookie(req, res, session.session_id);
    await logAudit(newUser.id, newUser.email, "WEBSITE_USER_REGISTERED", newUser.id, { ip: req.ip });

    // Asynchronously dispatch welcome onboarding email
    try {
      const origin = req.get("origin") || "https://ykphotoresize.in";
      sendWelcomeEmail({ toEmail: newUser.email, name: newUser.name, origin }).catch((err) => {
        console.warn("[Welcome Email Notice]:", err.message);
      });
    } catch (_e) {}

    return res.json({ status: "ok", user: sanitizeUser(newUser), session_id: session.session_id });
  } catch (error) {
    console.error("Signup Route Error:", error);
    return res.status(500).json({ error: "Failed to create account. Please try again." });
  }
}

router.post("/auth/signup", handleSignup);
router.post("/auth/register", handleSignup);

// ================================================================
// ADMIN USER ENDPOINTS
// ================================================================

const ADMIN_ROLES = ["super_admin", "admin", "manager", "staff"];

// POST /api/auth/admin-login -- Admin users ONLY (admin_users table)
router.post("/auth/admin-login", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    if (!email || !password) return res.status(400).json({ error: "Email and password are required." });
    const user = await getUserByEmail(email);
    if (!user) return res.status(401).json({ error: "Invalid email or password." });
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) return res.status(401).json({ error: "Invalid email or password." });
    if (user.status === "suspended") return res.status(403).json({ error: "Your account has been suspended by a Super Admin." });
    if (!ADMIN_ROLES.includes(user.role)) return res.status(403).json({ error: "Access denied. Admin privileges required." });
    const session = await createSession(user.id, req.ip);
    await updateUser(user.id, { last_login: new Date().toISOString() });
    setAdminSessionCookie(req, res, session.session_id);
    await logAudit(user.id, user.email, "ADMIN_LOGIN", null, { ip: req.ip });
    return res.json({ status: "ok", user: sanitizeUser(user), session_id: session.session_id, permissions: PERMISSIONS[user.role] || [] });
  } catch (error) {
    console.error("Admin Login Route Error:", error);
    return res.status(500).json({ error: "Failed to process admin login." });
  }
});

// Admin-only session and account endpoints. These deliberately use the
// admin_sessions/admin_users tables and must not be shared with website users.
router.get(["/auth/admin-me", "/admin/auth/me"], requireAuth, async (req, res) => {
  return res.json({
    status: "ok",
    user: sanitizeUser(req.user),
    session_id: req.sessionId,
    permissions: PERMISSIONS[req.user.role] || []
  });
});

router.patch("/auth/admin-me", requireAuth, async (req, res) => {
  try {
    const updates = {};

    if (req.body.name !== undefined) {
      const name = String(req.body.name).trim();
      if (!name) return res.status(400).json({ error: "Name cannot be empty." });
      if (name.length > 120) return res.status(400).json({ error: "Name must be 120 characters or fewer." });
      updates.name = name;
    }

    if (req.body.email !== undefined) {
      const email = String(req.body.email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
      if (email !== String(req.user.email || "").toLowerCase()) {
        const existing = await getUserByEmail(email);
        if (existing && existing.id !== req.user.id) {
          return res.status(409).json({ error: "That email address is already used by another admin." });
        }
      }
      updates.email = email;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: "No supported profile fields were provided." });
    }

    const updated = await updateUser(req.user.id, updates);
    await logAudit(req.user.id, updated.email, "ADMIN_PROFILE_UPDATED", req.user.id, { fields: Object.keys(updates) });
    return res.json({ status: "ok", user: sanitizeUser(updated) });
  } catch (error) {
    console.error("Admin Profile Update Error:", error);
    return res.status(500).json({ error: "Failed to update the admin profile." });
  }
});

router.post("/auth/admin-change-password", requireAuth, async (req, res) => {
  try {
    const currentPassword = String(req.body.current_password || "");
    const newPassword = String(req.body.new_password || "");
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: "Current and new passwords are required." });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: "New password must be at least 8 characters." });
    }
    if (!(await bcrypt.compare(currentPassword, req.user.password_hash))) {
      return res.status(401).json({ error: "Your current password is incorrect." });
    }
    if (await bcrypt.compare(newPassword, req.user.password_hash)) {
      return res.status(400).json({ error: "New password must be different from the current password." });
    }

    await updateUser(req.user.id, { password_hash: await bcrypt.hash(newPassword, 10) });
    await logAudit(req.user.id, req.user.email, "ADMIN_PASSWORD_CHANGED", req.user.id, {});
    return res.json({ status: "ok", message: "Admin password updated successfully." });
  } catch (error) {
    console.error("Admin Password Change Error:", error);
    return res.status(500).json({ error: "Failed to update the admin password." });
  }
});

// POST /api/auth/admin-logout
router.post("/auth/admin-logout", async (req, res) => {
  try {
    const sessionId = parseAdminSessionId(req);
    if (sessionId) {
      const session = await getSession(sessionId);
      if (session && session.user_id) { await deleteUserSessions(session.user_id); }
      else { await deleteSession(sessionId); }
    }
    clearAdminSessionCookies(req, res);
    return res.json({ status: "ok", message: "Admin logged out successfully." });
  } catch (error) {
    clearAdminSessionCookies(req, res);
    return res.json({ status: "ok", message: "Logged out." });
  }
});

router.post("/auth/bootstrap-super-admin", (_req, res) => {
  return res.status(403).json({ error: "Public setup is disabled." });
});

// ================================================================
// WEBSITE USER RECOVERY (website_users ONLY)
// ================================================================

async function handleWebsiteForgotPassword(req, res) {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    if (!email) return res.status(400).json({ error: "Email address is required." });
    
    // Website recovery ONLY queries website_users table
    const user = await getWebsiteUserByEmail(email);
    if (!user) return res.status(404).json({ error: "no_user" });
    if (user.status !== "active") return res.status(403).json({ error: "unavailable" });
    if (!isEmailConfigured()) return res.status(503).json({ error: "email_not_configured" });

    const { randomBytes } = await import("crypto");
    const tokenEntropy = randomBytes(32).toString("hex");
    const tokenHash = await bcrypt.hash(tokenEntropy, 10);
    const resetEntry = await createResetToken(user.id, tokenHash, "website");

    try {
      const origin = req.get("origin") || "https://ykphotoresize.in";
      await sendPasswordResetEmail({ toEmail: user.email, resetTokenId: resetEntry.id, origin, system: "website" });
      await logAudit(user.id, user.email, "WEBSITE_FORGOT_PASSWORD_EMAIL_SENT", null, { token_id: resetEntry.id });
    } catch (sendErr) {
      console.error("[Website Forgot Password] Email delivery failed:", sendErr.message);
      return res.status(502).json({ error: "delivery_failed" });
    }
    return res.json({ status: "ok" });
  } catch (error) {
    console.error("[Website Forgot Password Handler Error]:", error);
    return res.status(500).json({ error: "server_error" });
  }
}

router.post("/auth/website-forgot-password", handleWebsiteForgotPassword);
router.post("/auth/user-forgot-password", handleWebsiteForgotPassword);

router.post("/auth/website-reset-password", async (req, res) => {
  try {
    const { token_id, new_password } = req.body;
    if (!token_id || !new_password) return res.status(400).json({ error: "Reset token and new password are required." });
    if (String(new_password).length < 8) return res.status(400).json({ error: "New password must be at least 8 characters long." });

    const inspection = await inspectResetToken(token_id);
    if (inspection.system !== "website") {
      return res.status(404).json({ error: "Invalid reset link", status: "INVALID" });
    }
    if (!inspection.valid) {
      if (inspection.status === "EXPIRED") return res.status(410).json({ error: "This password reset link has expired.", status: "EXPIRED" });
      if (inspection.status === "USED") return res.status(410).json({ error: "This reset link has already been used.", status: "USED" });
      return res.status(404).json({ error: "Invalid reset link", status: "INVALID" });
    }

    const newHash = await bcrypt.hash(new_password, 10);
    await updateWebsiteUser(inspection.user_id, { password_hash: newHash });
    await markResetTokenUsed(token_id);
    const user = await getWebsiteUserById(inspection.user_id);
    if (user) await logAudit(user.id, user.email, "WEBSITE_PASSWORD_RESET_COMPLETED");
    return res.json({ status: "ok", message: "Password updated successfully. You may now log in." });
  } catch (error) {
    return res.status(500).json({ error: "Reset password failed." });
  }
});

// ================================================================
// ADMIN USER RECOVERY (admin_users ONLY)
// ================================================================

async function handleAdminForgotPassword(req, res) {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    if (!email) return res.status(400).json({ error: "Email address is required." });
    
    // Admin recovery ONLY queries admin_users table
    const user = await getUserByEmail(email);
    if (!user) return res.status(404).json({ error: "no_user" });
    if (user.status !== "active") return res.status(403).json({ error: "unavailable" });
    if (!isEmailConfigured()) return res.status(503).json({ error: "email_not_configured" });

    const { randomBytes } = await import("crypto");
    const tokenEntropy = randomBytes(32).toString("hex");
    const tokenHash = await bcrypt.hash(tokenEntropy, 10);
    const resetEntry = await createResetToken(user.id, tokenHash, "admin");

    try {
      const origin = req.get("origin") || "https://ykphotoresize.in";
      await sendPasswordResetEmail({ toEmail: user.email, resetTokenId: resetEntry.id, origin, system: "admin" });
      await logAudit(user.id, user.email, "ADMIN_FORGOT_PASSWORD_EMAIL_SENT", null, { token_id: resetEntry.id });
    } catch (sendErr) {
      console.error("[Admin Forgot Password] Email delivery failed:", sendErr.message);
      return res.status(502).json({ error: "delivery_failed" });
    }
    return res.json({ status: "ok" });
  } catch (error) {
    console.error("[Admin Forgot Password Handler Error]:", error);
    return res.status(500).json({ error: "server_error" });
  }
}

router.post("/auth/admin-forgot-password", handleAdminForgotPassword);
router.post("/auth/forgot-password", handleAdminForgotPassword); // Legacy admin endpoint

async function handleResetTokenStatus(req, res, expectedSystem = null) {
  try {
    const token = String(req.query.token || "").trim();
    if (!token) return res.status(404).json({ status: "INVALID", message: "Invalid reset link" });
    const inspection = await inspectResetToken(token);
    if (expectedSystem && inspection.system !== expectedSystem) {
      return res.status(404).json({ status: "INVALID", message: "Invalid reset link" });
    }
    if (inspection.status === "EXPIRED") return res.status(410).json({ status: "EXPIRED", message: "This password reset link has expired." });
    if (inspection.status === "USED") return res.status(410).json({ status: "USED", message: "This reset link has already been used." });
    if (inspection.status === "INVALID") return res.status(404).json({ status: "INVALID", message: "Invalid reset link" });
    return res.json({ status: "VALID", message: "Reset token is valid." });
  } catch (err) {
    return res.status(404).json({ status: "INVALID", message: "Invalid reset link" });
  }
}

router.get("/auth/website-reset-token-status", (req, res) => handleResetTokenStatus(req, res, "website"));
router.get("/auth/admin-reset-token-status", (req, res) => handleResetTokenStatus(req, res, "admin"));
router.get("/auth/reset-token-status", (req, res) => handleResetTokenStatus(req, res)); // Legacy endpoint

async function handleAdminResetPassword(req, res) {
  try {
    const { token_id, new_password } = req.body;
    if (!token_id || !new_password) return res.status(400).json({ error: "Reset token and new password are required." });
    if (String(new_password).length < 8) return res.status(400).json({ error: "New password must be at least 8 characters long." });

    const inspection = await inspectResetToken(token_id);
    if (inspection.system !== "admin") {
      return res.status(404).json({ error: "Invalid reset link", status: "INVALID" });
    }
    if (!inspection.valid) {
      if (inspection.status === "EXPIRED") return res.status(410).json({ error: "This password reset link has expired.", status: "EXPIRED" });
      if (inspection.status === "USED") return res.status(410).json({ error: "This reset link has already been used.", status: "USED" });
      return res.status(404).json({ error: "Invalid reset link", status: "INVALID" });
    }

    const newHash = await bcrypt.hash(new_password, 10);
    await updateUser(inspection.user_id, { password_hash: newHash });
    await markResetTokenUsed(token_id);
    const user = await getUserById(inspection.user_id);
    if (user) await logAudit(user.id, user.email, "ADMIN_PASSWORD_RESET_COMPLETED");
    return res.json({ status: "ok", message: "Admin password updated successfully. You may now log in." });
  } catch (error) {
    return res.status(500).json({ error: "Reset password failed." });
  }
}

router.post("/auth/admin-reset-password", handleAdminResetPassword);
router.post("/auth/reset-password", handleAdminResetPassword); // Legacy admin endpoint

router.post("/auth/emergency-reset", async (req, res) => {
  try {
    const adminSecret = process.env.ADMIN_SESSION_SECRET;
    if (!adminSecret) return res.status(503).json({ error: "Emergency reset not configured." });
    const cleanResetSecret = process.env.ADMIN_RESET_SECRET;
    const normalize = (s) => String(s || "").replace(/\r\n|\n|\r/g, "").replace(/\\r\\n/g, "").trim();
    const { secret, email, new_password } = req.body;
    const secretValid = (cleanResetSecret && String(secret).trim() === String(cleanResetSecret).trim()) || normalize(secret) === normalize(adminSecret);
    if (!secret || !secretValid) return res.status(403).json({ error: "Forbidden: Invalid admin secret." });
    if (!email || !new_password) return res.status(400).json({ error: "Email and new_password are required." });
    if (String(new_password).length < 8) return res.status(400).json({ error: "New password must be at least 8 characters." });
    let user = await getUserByEmail(String(email).trim().toLowerCase());
    let userSystem = "admin";
    if (!user) { user = await getWebsiteUserByEmail(String(email).trim().toLowerCase()); userSystem = "website"; }
    if (!user) return res.status(404).json({ error: "No user found with that email." });
    const password_hash = await bcrypt.hash(String(new_password), 10);
    if (userSystem === "admin") { await updateUser(user.id, { password_hash }); }
    else { await updateWebsiteUser(user.id, { password_hash }); }
    await logAudit(user.id, user.email, "EMERGENCY_PASSWORD_RESET", null, { system: userSystem });
    return res.json({ status: "ok", message: "Password reset successfully.", email: user.email, system: userSystem });
  } catch (error) {
    console.error("Emergency Reset Error:", error);
    return res.status(500).json({ error: "Emergency reset failed: " + error.message });
  }
});

router.post("/auth/list-users-debug", async (req, res) => {
  try {
    const adminSecret = process.env.ADMIN_SESSION_SECRET;
    if (!adminSecret) return res.status(503).json({ error: "Not configured." });
    const cleanResetSecret = process.env.ADMIN_RESET_SECRET;
    const normalize = (s) => String(s || "").replace(/\r\n|\n|\r/g, "").replace(/\\r\\n/g, "").trim();
    const { secret } = req.body;
    const secretValid = (cleanResetSecret && String(secret).trim() === String(cleanResetSecret).trim()) || normalize(secret) === normalize(adminSecret);
    if (!secret || !secretValid) return res.status(403).json({ error: "Forbidden." });
    const adminUsers = await getUsers();
    return res.json({ status: "ok", admin_users: { count: adminUsers.length, users: adminUsers.map(u => ({ id: u.id, email: u.email, role: u.role, status: u.status })) } });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// POST /api/support/contact -- Website user contact & support auto-reply
router.post("/support/contact", async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const subject = String(req.body.subject || "General Inquiry").trim();
    const message = String(req.body.message || "").trim();

    if (!email || !message) {
      return res.status(400).json({ error: "Email and message content are required." });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }

    await logAudit("website_visitor", email, "SUPPORT_MESSAGE_SUBMITTED", null, { name, subject, messageLength: message.length, ip: req.ip });

    // Asynchronously dispatch confirmation email
    try {
      const origin = req.get("origin") || "https://ykphotoresize.in";
      sendContactConfirmationEmail({ toEmail: email, name, messageSubject: subject, origin }).catch((err) => {
        console.warn("[Contact Confirmation Email Notice]:", err.message);
      });
    } catch (_e) {}

    return res.json({ status: "ok", message: "Your message has been received. Our team will contact you shortly." });
  } catch (error) {
    console.error("Support Contact Error:", error);
    return res.status(500).json({ error: "Failed to submit message." });
  }
});

// POST /api/workspace/email-summary -- Optional email summary for batch exports
router.post("/workspace/email-summary", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const batchSummary = req.body.batchSummary || {};

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Valid email address is required." });
    }

    const origin = req.get("origin") || "https://ykphotoresize.in";
    const result = await sendBatchExportSummaryEmail({ toEmail: email, batchSummary, origin });
    return res.json({ status: "ok", message: "Batch summary dispatched.", result });
  } catch (error) {
    console.error("Workspace Email Summary Error:", error);
    return res.status(500).json({ error: "Failed to dispatch batch summary." });
  }
});

export default router;
