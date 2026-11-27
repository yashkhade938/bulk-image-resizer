import { Router } from "express";
import bcrypt from "bcryptjs";
import path from "path";
import fs from "fs/promises";
import { config } from "../config.js";
import { ensureDir } from "../utils/fs.js";
import {
  getUsers,
  getUserById,
  getUserByEmail,
  createUser,
  updateUser,
  deleteUser,
  getWebsiteUsers,
  getWebsiteUserById,
  getWebsiteUserByEmail,
  updateWebsiteUser,
  deleteWebsiteUser,
  getSessions,
  getWebsiteSessions,
  getAuditLogs,
  logAudit,
  getSiteControls,
  saveSiteControls,
  getContentItems,
  createContentItem,
  updateContentItem,
  deleteContentItem,
  getApprovedContentItems,
  getNotificationsForUser,
  markNotificationsRead
} from "../services/db.js";
import {
  getBulkResizerStats,
  getBulkResizerJobs,
  getBulkResizerZips,
  getBulkResizerArchiveContent,
  deleteBulkResizerJob,
  retryBulkResizerJob,
  getBulkResizerSettings,
  updateBulkResizerSettings,
  purgeBulkResizerStorage,
  reconcileStaleBulkResizerJobsAndArchives
} from "../services/bulk-resizer-store.js";
import { requireAuth, requireRole, requirePermission } from "../middleware/auth.js";

const router = Router();

// In-memory real-time telemetry state for live website workstation activities
const liveWorkstationClients = new Map();
let lastBatchExportData = null;

function pruneStaleWorkstationClients() {
  const cutoff = Date.now() - 3 * 60 * 1000; // 3 minutes inactivity
  for (const [clientId, client] of liveWorkstationClients.entries()) {
    if (client.lastPing < cutoff) {
      liveWorkstationClients.delete(clientId);
    }
  }
}

function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash, ...safeUser } = user;
  return safeUser;
}

async function readJsonFile(filePath, defaultValue) {
  try {
    const { default: fs } = await import("fs/promises");
    const raw = await fs.readFile(filePath, "utf-8");
    return JSON.parse(raw);
  } catch (error) {
    return defaultValue;
  }
}

async function writeJsonFile(filePath, data) {
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf-8");
}

async function readJobTelemetry() {
  try {
    await ensureDir(config.jobsDir);
    const files = await fs.readdir(config.jobsDir);
    const jobFiles = files.filter((entry) => entry.endsWith(".json"));
    const jobs = [];

    for (const file of jobFiles) {
      const job = await readJsonFile(path.join(config.jobsDir, file), null);
      if (job) {
        jobs.push(job);
      }
    }

    return jobs.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  } catch (error) {
    return [];
  }
}

function formatEvent(log) {
  return {
    id: log.id,
    action: log.action,
    actorEmail: log.actor_email || "system",
    timestamp: log.timestamp,
    summary: buildEventSummary(log)
  };
}

function buildEventSummary(log) {
  const metadata = log.metadata || {};
  switch (log.action) {
    case "WEBSITE_LOGIN":
      return `Website user ${log.actor_email || "User"} signed in`;
    case "WEBSITE_USER_REGISTERED":
      return `New website user registered: ${log.actor_email || metadata.email || "User"}`;
    case "WEBSITE_PASSWORD_CHANGED":
      return `Website user ${log.actor_email || "User"} updated password`;
    case "WEBSITE_PASSWORD_RESET_COMPLETED":
      return `Password recovery completed for ${log.actor_email || "User"}`;
    case "WEBSITE_FORGOT_PASSWORD_EMAIL_SENT":
      return `Password reset email dispatched to ${log.actor_email || "User"}`;
    case "WORKSPACE_BATCH_PROCESSED":
      return `Batch processed: ${metadata.count || metadata.fileCount || 0} images (${metadata.savingsPercent || "optimized"})`;
    case "PHOTO_MATCHER_SYNC":
      return `Photo Matcher inspection run (${metadata.matchedCount || 0} pairs)`;
    case "SUPPORT_MESSAGE_SUBMITTED":
      return `Support inquiry received: "${metadata.subject || "General Inquiry"}"`;
    case "LOGIN":
      return `Admin ${log.actor_email || "User"} signed in`;
    case "USER_CREATED":
      return `Created ${metadata.target_email || "a new user"}`;
    case "ROLE_CHANGED":
      return `${metadata.target_email || "User"} changed to ${metadata.new_role || "new role"}`;
    case "SETTINGS_CHANGED":
      return "Website controls were updated";
    case "CONTENT_ITEM_CREATED":
      return `Created content item "${metadata.title || "Untitled"}"`;
    case "CONTENT_ITEM_STATUS_CHANGED":
      return `Marked "${metadata.title || "Untitled"}" as ${metadata.status || "updated"}`;
    case "CONTENT_ITEM_DELETED":
      return `Deleted content item "${metadata.title || "Untitled"}"`;
    default:
      return log.action.replaceAll("_", " ").toLowerCase();
  }
}

async function buildTelemetrySnapshot() {
  pruneStaleWorkstationClients();

  const [contentItems, adminSessions, websiteSessions, auditLogs, jobs, siteControls, adminUsers, websiteUsers] = await Promise.all([
    getContentItems(),
    getSessions(),
    getWebsiteSessions(),
    getAuditLogs(),
    readJobTelemetry(),
    getSiteControls(),
    getUsers(),
    getWebsiteUsers()
  ]);

  const now = Date.now();
  const validAdminSessions = adminSessions.filter((session) => new Date(session.expires_at).getTime() > now);
  const validWebsiteSessions = websiteSessions.filter((session) => new Date(session.expires_at).getTime() > now);
  
  // Aggregate live workstation clients (browser tabs active in last 3 mins)
  let liveClientsCount = liveWorkstationClients.size;
  let liveQueuedCount = 0;
  let liveProcessingActive = false;
  let liveSpeedAccumulator = 0;
  let liveSpeedCount = 0;

  for (const client of liveWorkstationClients.values()) {
    if (client.isProcessing) liveProcessingActive = true;
    liveQueuedCount += Number(client.queuedCount || 0);
    if (client.currentSpeed && Number(client.currentSpeed) > 0) {
      liveSpeedAccumulator += Number(client.currentSpeed);
      liveSpeedCount += 1;
    }
  }

  // Aggregate batch processing jobs from audit log events
  const auditBatchJobs = auditLogs
    .filter((log) => log.action === "WORKSPACE_BATCH_PROCESSED" || log.action === "PHOTO_MATCHER_SYNC")
    .map((log) => ({
      id: String(log.id).replace("log_", "job_"),
      status: "completed",
      fileCount: Number(log.metadata?.count || log.metadata?.fileCount || log.metadata?.matchedCount || 1),
      processedCount: Number(log.metadata?.count || log.metadata?.fileCount || log.metadata?.matchedCount || 1),
      createdAt: log.timestamp,
      completedAt: log.timestamp,
      archiveName: log.metadata?.fileName || `batch_export_${String(log.id).slice(-8)}.zip`,
      actorEmail: log.actor_email || "website_user"
    }));

  const activeWorkstationJobs = [];
  for (const client of liveWorkstationClients.values()) {
    if (client.isProcessing || Number(client.queuedCount || 0) > 0) {
      activeWorkstationJobs.push({
        id: `job_live_${String(client.clientId || "workstation").slice(-6)}`,
        status: client.isProcessing ? "processing" : "queued",
        fileCount: Number(client.queuedCount || 10),
        processedCount: client.isProcessing ? Math.round(Number(client.queuedCount || 10) * 0.5) : 0,
        createdAt: new Date(client.lastPing).toISOString(),
        completedAt: null,
        archiveName: "In Progress...",
        actorEmail: client.ip || "workstation_client"
      });
    }
  }

  const combinedJobs = [
    ...activeWorkstationJobs,
    ...jobs.map((j) => ({
      id: j.id,
      status: j.status,
      fileCount: j.fileCount || (j.files ? j.files.length : (j.counts?.total || 0)),
      processedCount: j.counts?.completed || 0,
      createdAt: j.createdAt,
      completedAt: j.completedAt,
      archiveName: j.archive?.fileName || null,
      actorEmail: j.userId || "system"
    })),
    ...auditBatchJobs
  ].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

  const totalActiveSessions = Math.max(validAdminSessions.length + validWebsiteSessions.length, liveClientsCount);
  const activeJobs = combinedJobs.filter((job) => ["queued", "processing"].includes(job.status));
  const completedJobs = combinedJobs.filter((job) => job.status === "completed");
  
  const serverQueuedFiles = activeJobs.reduce((sum, job) => {
    const total = Number(job.fileCount || 0);
    const completed = Number(job.processedCount || 0);
    return sum + Math.max(0, total - completed);
  }, 0);

  const totalQueuedFiles = serverQueuedFiles + liveQueuedCount;
  const processedItems = auditBatchJobs.reduce((sum, j) => sum + j.processedCount, 0) + jobs.reduce((sum, job) => sum + Number(job.counts?.completed || 0), 0);

  const averageSpeed = liveSpeedCount > 0
    ? Math.round(liveSpeedAccumulator / liveSpeedCount)
    : Number(siteControls.targetSpeed || 140);

  const lastExportJob = completedJobs[0] || null;
  const recentEvents = auditLogs.slice(0, 15).map(formatEvent);

  const isLiveProcessing = activeJobs.length > 0 || liveProcessingActive;

  return {
    contentCount: contentItems.length,
    totalWebsiteUsers: websiteUsers.length,
    totalAdminUsers: adminUsers.length,
    activeSessions: totalActiveSessions,
    websiteSessionsCount: validWebsiteSessions.length,
    adminSessionsCount: validAdminSessions.length,
    queuedJobs: totalQueuedFiles,
    activeJobs: activeJobs.length + (liveProcessingActive ? 1 : 0),
    averageSpeed,
    processedItems,
    averageProgress: isLiveProcessing ? 65 : 0,
    queueLoad: Math.min(100, totalQueuedFiles === 0 ? 0 : Math.round((totalQueuedFiles / Math.max(totalQueuedFiles, 500)) * 100)),
    systemHealth: isLiveProcessing ? "Processing" : "Optimal",
    liveProcessingState: isLiveProcessing ? "Active" : "Idle",
    lastExport: lastBatchExportData || (lastExportJob
      ? {
          fileName: lastExportJob.archiveName || `${lastExportJob.id}.zip`,
          completedAt: lastExportJob.completedAt || lastExportJob.createdAt || null
        }
      : null),
    jobs: combinedJobs.slice(0, 25),
    recentEvents
  };
}

// ----------------------------------------------------
// SEPARATE ADMIN USERS & WEBSITE USERS API ENDPOINTS
// ----------------------------------------------------

// GET /api/admin/admin-users - List admin accounts (admin_users table ONLY)
router.get("/admin/admin-users", requireAuth, requireRole(["super_admin", "admin"]), async (_req, res) => {
  try {
    const users = await getUsers(); // admin_users table only
    res.json({ status: "ok", users: users.map(sanitizeUser) });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch admin users." });
  }
});

// POST /api/admin/admin-users - Create new Admin account (Super Admin only)
router.post("/admin/admin-users", requireAuth, requireRole(["super_admin"]), async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const role = String(req.body.role || "admin").trim();

    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }
    if (role === "viewer") {
      return res.status(400).json({ error: "Admin accounts cannot have normal viewer role." });
    }

    const existing = await getUserByEmail(email);
    if (existing) {
      return res.status(400).json({ error: "User email already exists." });
    }

    const password_hash = await bcrypt.hash(password, 10);
    const newAdmin = await createUser({
      name: name || email.split("@")[0],
      email,
      password_hash,
      role,
      status: "active"
    });

    await logAudit(
      req.user.id,
      req.user.email,
      "ADMIN_CREATED",
      newAdmin.id,
      { assigned_role: role, target_email: email }
    );

    res.json({ status: "ok", user: sanitizeUser(newAdmin) });
  } catch (error) {
    res.status(500).json({ error: "Failed to create admin user: " + error.message });
  }
});

// GET /api/admin/website-users - List ONLY website users (website_users table ONLY)
router.get("/admin/website-users", requireAuth, requireRole(["super_admin", "admin"]), async (_req, res) => {
  try {
    const [users, auditLogs] = await Promise.all([
      getWebsiteUsers(),
      getAuditLogs()
    ]);

    const usersWithUsage = users.map((u) => {
      const safe = sanitizeUser(u);
      const userEmail = String(u.email || "").toLowerCase().trim();
      const userId = String(u.id || "");

      const userBatchLogs = auditLogs.filter((log) => {
        const actorEmail = String(log.actor_email || "").toLowerCase().trim();
        const logUserId = String(log.user_id || "");
        const metaEmail = String(log.metadata?.email || "").toLowerCase().trim();
        const isUserMatch = actorEmail === userEmail || logUserId === userId || metaEmail === userEmail;
        return isUserMatch && (log.action === "WORKSPACE_BATCH_PROCESSED" || log.action === "PHOTO_MATCHER_SYNC");
      });

      const photosProcessed = userBatchLogs.reduce((sum, log) => {
        return sum + Number(log.metadata?.count || log.metadata?.fileCount || log.metadata?.matchedCount || 1);
      }, 0) || Number(u.photos_processed || 0);

      const filesUploaded = userBatchLogs.reduce((sum, log) => {
        return sum + Number(log.metadata?.count || log.metadata?.fileCount || 1);
      }, 0) || Number(u.files_uploaded || 0);

      const userActivityLogs = auditLogs.filter((log) => {
        const actorEmail = String(log.actor_email || "").toLowerCase().trim();
        const logUserId = String(log.user_id || "");
        const metaEmail = String(log.metadata?.email || "").toLowerCase().trim();
        return actorEmail === userEmail || logUserId === userId || metaEmail === userEmail;
      });

      const lastActiveFromLogs = userActivityLogs[0]?.timestamp || null;
      const lastActive = u.last_login_at || u.last_login || lastActiveFromLogs || u.updated_at || u.created_at;

      return {
        ...safe,
        photos_processed: photosProcessed,
        files_uploaded: filesUploaded,
        last_login_at: lastActive
      };
    });

    res.json({ status: "ok", users: usersWithUsage });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch website users." });
  }
});

// GET /api/admin/website-users/:id - Get individual website user
router.get("/admin/website-users/:id", requireAuth, requireRole(["super_admin", "admin"]), async (req, res) => {
  try {
    const { id } = req.params;
    const [user, auditLogs] = await Promise.all([
      getWebsiteUserById(id),
      getAuditLogs()
    ]);
    if (!user) return res.status(404).json({ error: "Website user not found." });

    const userEmail = String(user.email || "").toLowerCase().trim();
    const userId = String(user.id || "");

    const userBatchLogs = auditLogs.filter((log) => {
      const actorEmail = String(log.actor_email || "").toLowerCase().trim();
      const logUserId = String(log.user_id || "");
      const metaEmail = String(log.metadata?.email || "").toLowerCase().trim();
      const isUserMatch = actorEmail === userEmail || logUserId === userId || metaEmail === userEmail;
      return isUserMatch && (log.action === "WORKSPACE_BATCH_PROCESSED" || log.action === "PHOTO_MATCHER_SYNC");
    });

    const photosProcessed = userBatchLogs.reduce((sum, log) => {
      return sum + Number(log.metadata?.count || log.metadata?.fileCount || log.metadata?.matchedCount || 1);
    }, 0) || Number(user.photos_processed || 0);

    const filesUploaded = userBatchLogs.reduce((sum, log) => {
      return sum + Number(log.metadata?.count || log.metadata?.fileCount || 1);
    }, 0) || Number(user.files_uploaded || 0);

    const userActivityLogs = auditLogs.filter((log) => {
      const actorEmail = String(log.actor_email || "").toLowerCase().trim();
      const logUserId = String(log.user_id || "");
      const metaEmail = String(log.metadata?.email || "").toLowerCase().trim();
      return actorEmail === userEmail || logUserId === userId || metaEmail === userEmail;
    });

    const lastActiveFromLogs = userActivityLogs[0]?.timestamp || null;
    const lastActive = user.last_login_at || user.last_login || lastActiveFromLogs || user.updated_at || user.created_at;

    const usage = {
      photosProcessed,
      filesUploaded,
      lastActive
    };

    res.json({
      status: "ok",
      user: {
        ...sanitizeUser(user),
        photos_processed: photosProcessed,
        files_uploaded: filesUploaded,
        last_login_at: lastActive
      },
      usage
    });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch website user details." });
  }
});

// PATCH /api/admin/website-users/:id - Update Website User details
router.patch("/admin/website-users/:id", requireAuth, requireRole(["super_admin", "admin"]), async (req, res) => {
  try {
    const { id } = req.params;
    const { name, email, status } = req.body;
    const targetUser = await getWebsiteUserById(id); // website_users table
    if (!targetUser) return res.status(404).json({ error: "Website user not found." });
    const updates = {};
    if (name !== undefined) updates.name = String(name).trim();
    if (email !== undefined) {
      const normalized = String(email).trim().toLowerCase();
      if (normalized !== targetUser.email) {
        const existing = await getWebsiteUserByEmail(normalized);
        if (existing && existing.id !== id) return res.status(409).json({ error: "That email is already in use." });
      }
      updates.email = normalized;
    }
    if (status !== undefined) updates.status = String(status).toLowerCase();
    const updated = await updateWebsiteUser(id, updates); // website_users table
    await logAudit(req.user.id, req.user.email, "WEBSITE_USER_UPDATED", id, { target_email: updated.email });
    res.json({ status: "ok", user: sanitizeUser(updated) });
  } catch (error) {
    res.status(500).json({ error: "Failed to update website user details." });
  }
});

// PATCH /api/admin/website-users/:id/status - Suspend / Activate Website User
router.patch("/admin/website-users/:id/status", requireAuth, requireRole(["super_admin", "admin"]), async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const targetUser = await getWebsiteUserById(id); // website_users table
    if (!targetUser) return res.status(404).json({ error: "Website user not found." });
    const updated = await updateWebsiteUser(id, { status }); // website_users table
    await logAudit(req.user.id, req.user.email,
      status === "suspended" ? "WEBSITE_USER_SUSPENDED" : "WEBSITE_USER_ACTIVATED",
      id, { status, target_email: targetUser.email }
    );
    res.json({ status: "ok", user: sanitizeUser(updated) });
  } catch (error) {
    res.status(500).json({ error: "Failed to update website user status." });
  }
});

// POST /api/admin/website-users - Create new website user from Admin Panel
router.post("/admin/website-users", requireAuth, requireRole(["super_admin", "admin"]), async (req, res) => {
  try {
    const { name, email, password, status = "active" } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }
    const normalized = String(email).trim().toLowerCase();
    const existing = await getWebsiteUserByEmail(normalized);
    if (existing) {
      return res.status(409).json({ error: "A website user with this email already exists." });
    }
    const password_hash = await bcrypt.hash(password, 10);
    const newUser = await createWebsiteUser({
      name: String(name || "").trim() || normalized.split("@")[0],
      email: normalized,
      password_hash,
      status: ["active", "suspended"].includes(status) ? status : "active"
    });

    await logAudit(req.user.id, req.user.email, "WEBSITE_USER_CREATED", newUser.id, { target_email: newUser.email });
    res.json({ status: "ok", user: sanitizeUser(newUser) });
  } catch (error) {
    res.status(500).json({ error: "Failed to create website user: " + error.message });
  }
});

// POST /api/admin/website-users/:id/reset-password - Reset password for website user
router.post("/admin/website-users/:id/reset-password", requireAuth, requireRole(["super_admin", "admin"]), async (req, res) => {
  try {
    const { id } = req.params;
    const { new_password } = req.body;
    if (!new_password || String(new_password).length < 6) {
      return res.status(400).json({ error: "New password must be at least 6 characters." });
    }
    const targetUser = await getWebsiteUserById(id);
    if (!targetUser) return res.status(404).json({ error: "Website user not found." });

    const password_hash = await bcrypt.hash(new_password, 10);
    await updateWebsiteUser(id, { password_hash });

    await logAudit(req.user.id, req.user.email, "WEBSITE_USER_PASSWORD_RESET", id, { target_email: targetUser.email });
    res.json({ status: "ok", message: `Password reset successfully for ${targetUser.email}.` });
  } catch (error) {
    res.status(500).json({ error: "Failed to reset password: " + error.message });
  }
});

// DELETE /api/admin/website-users/:id - Delete Website User account
router.delete("/admin/website-users/:id", requireAuth, requireRole(["super_admin", "admin"]), async (req, res) => {
  try {
    const { id } = req.params;
    const targetUser = await getWebsiteUserById(id); // website_users table
    if (!targetUser) return res.status(404).json({ error: "Website user not found." });
    await deleteWebsiteUser(id); // website_users table
    await logAudit(req.user.id, req.user.email, "WEBSITE_USER_DELETED", id, { target_email: targetUser.email });
    res.json({ status: "ok", message: `Website user ${targetUser.email} deleted successfully.` });
  } catch (error) {
    res.status(500).json({ error: "Failed to delete website user." });
  }
});

// Legacy /api/admin/users fallback for backward compatibility
router.get("/admin/users", requireAuth, requireRole(["super_admin", "admin"]), async (_req, res) => {
  try {
    const users = await getUsers();
    res.json({ status: "ok", users: users.map(sanitizeUser) });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch users." });
  }
});
router.get("/admin/users/:id", requireAuth, requireRole(["super_admin", "admin"]), async (req, res) => {
  try {
    const { id } = req.params;
    const user = await getUserById(id);
    if (!user) return res.status(404).json({ error: "User not found." });
    res.json({ status: "ok", user: sanitizeUser(user), usage: { photosProcessed: user.photos_processed || 0 } });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch user." });
  }
});

// PATCH /api/admin/users/:id/role - Change User Role (Super Admin only)
router.patch("/admin/users/:id/role", requireAuth, requireRole(["super_admin"]), async (req, res) => {
  try {
    const { id } = req.params;
    const { role } = req.body;

    const targetUser = await getUserById(id);
    if (!targetUser) {
      return res.status(404).json({ error: "User not found." });
    }

    const oldRole = targetUser.role;
    const updated = await updateUser(id, { role });

    await logAudit(
      req.user.id,
      req.user.email,
      "ROLE_CHANGED",
      id,
      { old_role: oldRole, new_role: role, target_email: targetUser.email }
    );

    res.json({ status: "ok", user: sanitizeUser(updated) });
  } catch (error) {
    res.status(500).json({ error: "Failed to update user role." });
  }
});

// PATCH /api/admin/users/:id/status - Activate / Suspend User (Super Admin only)
router.patch("/admin/users/:id/status", requireAuth, requireRole(["super_admin"]), async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const targetUser = await getUserById(id);
    if (!targetUser) {
      return res.status(404).json({ error: "User not found." });
    }

    const updated = await updateUser(id, { status });

    await logAudit(
      req.user.id,
      req.user.email,
      status === "suspended" ? "USER_DEACTIVATED" : "USER_ACTIVATED",
      id,
      { status, target_email: targetUser.email }
    );

    res.json({ status: "ok", user: sanitizeUser(updated) });
  } catch (error) {
    res.status(500).json({ error: "Failed to update user status." });
  }
});

// DELETE /api/admin/users/:id - Delete User Account (Super Admin only)
router.delete("/admin/users/:id", requireAuth, requireRole(["super_admin"]), async (req, res) => {
  try {
    const { id } = req.params;
    const targetUser = await getUserById(id);
    if (!targetUser) {
      return res.status(404).json({ error: "User not found." });
    }

    await deleteUser(id);
    await logAudit(
      req.user.id,
      req.user.email,
      "USER_DELETED",
      id,
      { target_email: targetUser.email }
    );

    res.json({ status: "ok", deletedId: id });
  } catch (error) {
    res.status(500).json({ error: "Failed to delete user." });
  }
});

// PATCH /api/admin/users/:id - Update User Details (Super Admin & Admin)
router.patch("/admin/users/:id", requireAuth, requireRole(["super_admin", "admin"]), async (req, res) => {
  try {
    const { id } = req.params;
    const targetUser = await getUserById(id);
    if (!targetUser) {
      return res.status(404).json({ error: "User not found." });
    }

    const updates = {};
    if (req.body.name !== undefined) {
      const name = String(req.body.name).trim();
      if (name) updates.name = name;
    }
    if (req.body.email !== undefined) {
      const email = String(req.body.email).trim().toLowerCase();
      if (email && email !== targetUser.email) {
        const existing = await getUserByEmail(email);
        if (existing && existing.id !== id) {
          return res.status(409).json({ error: "Email address is already taken." });
        }
        updates.email = email;
      }
    }
    if (req.body.role !== undefined && req.user.role === "super_admin") {
      updates.role = String(req.body.role).trim();
    }
    if (req.body.status !== undefined && req.user.role === "super_admin") {
      updates.status = String(req.body.status).trim();
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: "No editable fields were provided." });
    }

    const updated = await updateUser(id, updates);
    await logAudit(req.user.id, req.user.email, "USER_UPDATED", id, {
      target_email: updated.email,
      updates: Object.keys(updates)
    });

    res.json({ status: "ok", user: sanitizeUser(updated) });
  } catch (error) {
    res.status(500).json({ error: "Failed to update user: " + error.message });
  }
});

// GET /api/admin/notifications - Get User Notifications
router.get("/admin/notifications", requireAuth, async (req, res) => {
  try {
    const data = await getNotificationsForUser(req.user.id);
    res.json({ status: "ok", ...data });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch notifications." });
  }
});

// POST /api/admin/notifications/mark-read - Mark Notifications as Read
router.post("/admin/notifications/mark-read", requireAuth, async (req, res) => {
  try {
    const { notificationIds, markAll } = req.body;
    const data = await markNotificationsRead(req.user.id, notificationIds, Boolean(markAll));
    res.json({ status: "ok", ...data });
  } catch (error) {
    res.status(500).json({ error: "Failed to mark notifications as read." });
  }
});

// GET /api/admin/audit-logs - View Audit Logs
router.get("/admin/audit-logs", requireAuth, requireRole(["super_admin", "admin", "manager"]), async (_req, res) => {
  try {
    const logs = await getAuditLogs();
    res.json({ status: "ok", logs });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch audit logs." });
  }
});

// GET /api/admin/search - Global Search across Admin Entities
router.get("/admin/search", requireAuth, async (req, res) => {
  try {
    const rawQuery = String(req.query.q || req.query.query || "").trim();
    if (!rawQuery) {
      return res.json({
        status: "ok",
        query: "",
        results: {
          adminUsers: [],
          websiteUsers: [],
          processingJobs: [],
          contentItems: [],
          auditLogs: []
        },
        totalCount: 0
      });
    }

    const q = rawQuery.toLowerCase();
    const adminUser = req.user;
    const isSuperAdmin = adminUser.role === "super_admin";
    const isAdmin = ["super_admin", "admin", "manager", "staff"].includes(adminUser.role);

    // 1. Search Admin Users
    let matchedAdminUsers = [];
    if (isAdmin) {
      const allAdminUsers = (await getUsers()) || [];
      matchedAdminUsers = allAdminUsers
        .filter((u) => {
          const name = String(u.name || "").toLowerCase();
          const email = String(u.email || "").toLowerCase();
          const id = String(u.id || "").toLowerCase();
          const role = String(u.role || "").toLowerCase();
          return name.includes(q) || email.includes(q) || id.includes(q) || role.includes(q);
        })
        .slice(0, 15)
        .map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          status: u.status,
          type: "adminUser"
        }));
    }

    // 2. Search Website Users
    const allWebsiteUsers = (await getWebsiteUsers()) || [];
    const matchedWebsiteUsers = allWebsiteUsers
      .filter((u) => {
        const name = String(u.name || "").toLowerCase();
        const email = String(u.email || "").toLowerCase();
        const id = String(u.id || "").toLowerCase();
        const status = String(u.status || "").toLowerCase();
        return name.includes(q) || email.includes(q) || id.includes(q) || status.includes(q);
      })
      .slice(0, 15)
      .map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        status: u.status,
        type: "websiteUser"
      }));

    // 3. Search Processing Jobs & Files
    const allJobs = (await readJobTelemetry()) || [];
    const matchedProcessingJobs = allJobs
      .filter((j) => {
        const id = String(j.id || "").toLowerCase();
        const status = String(j.status || "").toLowerCase();
        const hasMatchingFile =
          Array.isArray(j.files) &&
          j.files.some((f) => {
            const orig = String(f.originalName || "").toLowerCase();
            const out = String(f.outputName || "").toLowerCase();
            return orig.includes(q) || out.includes(q);
          });
        return id.includes(q) || status.includes(q) || hasMatchingFile;
      })
      .slice(0, 15)
      .map((j) => ({
        id: j.id,
        status: j.status,
        fileCount: (j.files && j.files.length) || (j.counts && j.counts.total) || 0,
        createdAt: j.createdAt || j.startedAt,
        type: "processingJob"
      }));

    // 4. Search Content Items
    const allContent = (await getContentItems()) || [];
    const matchedContentItems = allContent
      .filter((c) => {
        const title = String(c.title || "").toLowerCase();
        const summary = String(c.summary || "").toLowerCase();
        const id = String(c.id || "").toLowerCase();
        const category = String(c.category || "").toLowerCase();
        return title.includes(q) || summary.includes(q) || id.includes(q) || category.includes(q);
      })
      .slice(0, 15)
      .map((c) => ({
        id: c.id,
        title: c.title,
        category: c.category,
        status: c.status,
        type: "contentItem"
      }));

    // 5. Search Audit Logs (Only if super_admin)
    let matchedAuditLogs = [];
    if (isSuperAdmin) {
      const allLogs = (await getAuditLogs()) || [];
      matchedAuditLogs = allLogs
        .filter((l) => {
          const action = String(l.action || "").toLowerCase();
          const actorEmail = String(l.actor_email || "").toLowerCase();
          const id = String(l.id || "").toLowerCase();
          return action.includes(q) || actorEmail.includes(q) || id.includes(q);
        })
        .slice(0, 15)
        .map((l) => ({
          id: l.id,
          action: l.action,
          actor_email: l.actor_email,
          timestamp: l.timestamp,
          type: "auditLog"
        }));
    }

    const totalCount =
      matchedAdminUsers.length +
      matchedWebsiteUsers.length +
      matchedProcessingJobs.length +
      matchedContentItems.length +
      matchedAuditLogs.length;

    return res.json({
      status: "ok",
      query: rawQuery,
      results: {
        adminUsers: matchedAdminUsers,
        websiteUsers: matchedWebsiteUsers,
        processingJobs: matchedProcessingJobs,
        contentItems: matchedContentItems,
        auditLogs: matchedAuditLogs
      },
      totalCount
    });
  } catch (error) {
    console.error("Global Search Error:", error);
    return res.status(500).json({ error: "Failed to execute global search: " + error.message });
  }
});

// ----------------------------------------------------
// SITE CONTROLS & CONTENT ENDPOINTS
// ----------------------------------------------------

async function handleGetSiteControls(_req, res) {
  try {
    const controls = await getSiteControls();
    res.json({
      status: "ok",
      maintenanceMode: Boolean(controls.maintenanceMode),
      uploadsEnabled: controls.uploadsEnabled !== false,
      supportEnabled: controls.supportEnabled !== false,
      enablePhotoMatcher: controls.enablePhotoMatcher !== false,
      homepageHeadline: controls.homepageHeadline || "",
      homepageDescription: controls.homepageDescription || "",
      siteTagline: controls.siteTagline || "",
      announcementType: controls.announcementType || "info",
      announcementLink: controls.announcementLink || "",
      announcementCta: controls.announcementCta || "",
      siteMetaTitle: controls.siteMetaTitle || "YK Photo Resize | Professional-Grade Batch Processing",
      enableSearchIndexing: controls.enableSearchIndexing !== false,
      maxFilesPerBatch: Number(controls.maxFilesPerBatch || 30000),
      maxFileSizeMB: Number(controls.maxFileSizeMB || 25),
      allowedFormats: Array.isArray(controls.allowedFormats) ? controls.allowedFormats : ["jpg", "jpeg", "png", "webp"],
      targetSpeed: Number(controls.targetSpeed || 140),
      enableWelcomeModal: Boolean(controls.enableWelcomeModal),
      welcomeModalTitle: controls.welcomeModalTitle || "What's New in YK Photo Resize",
      welcomeModalBody: controls.welcomeModalBody || "",
      welcomeModalCtaLabel: controls.welcomeModalCtaLabel || "Explore Workstation →",
      welcomeModalCtaLink: controls.welcomeModalCtaLink || "/workspace",
      welcomeModalFrequency: controls.welcomeModalFrequency || "once_per_session",
      rateLimitPerMinute: Number(controls.rateLimitPerMinute || 30),
      ipBlocklist: controls.ipBlocklist || "",
      sessionInactivityTimeoutMinutes: Number(controls.sessionInactivityTimeoutMinutes || 60),
      enableBotProtection: controls.enableBotProtection !== false,
      updatedAt: controls.updatedAt || null,
      updatedBy: controls.updatedBy || null,
      ...controls
    });
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch site controls: " + err.message });
  }
}

async function handlePostSiteControls(req, res) {
  try {
    const payload = {
      maintenanceMode: Boolean(req.body.maintenanceMode),
      uploadsEnabled: req.body.uploadsEnabled !== false,
      supportEnabled: req.body.supportEnabled !== false,
      enablePhotoMatcher: req.body.enablePhotoMatcher !== false,
      homepageHeadline: String(req.body.homepageHeadline || "").trim(),
      homepageDescription: String(req.body.homepageDescription || "").trim(),
      siteTagline: String(req.body.siteTagline || "").trim(),
      announcementType: ["info", "warning", "alert", "success"].includes(req.body.announcementType) ? req.body.announcementType : "info",
      announcementLink: String(req.body.announcementLink || "").trim(),
      announcementCta: String(req.body.announcementCta || "").trim(),
      siteMetaTitle: String(req.body.siteMetaTitle || "YK Photo Resize | Professional-Grade Batch Processing").trim(),
      enableSearchIndexing: req.body.enableSearchIndexing !== false,
      maxFilesPerBatch: Math.max(1, Math.min(100000, Number(req.body.maxFilesPerBatch || 30000))),
      maxFileSizeMB: Math.max(1, Math.min(500, Number(req.body.maxFileSizeMB || 25))),
      allowedFormats: Array.isArray(req.body.allowedFormats) && req.body.allowedFormats.length > 0 
        ? req.body.allowedFormats.map((f) => String(f).toLowerCase().replace(/^\./, '')) 
        : ["jpg", "jpeg", "png", "webp"],
      targetSpeed: Number(req.body.targetSpeed || 140),
      enableWelcomeModal: Boolean(req.body.enableWelcomeModal),
      welcomeModalTitle: String(req.body.welcomeModalTitle || "").trim(),
      welcomeModalBody: String(req.body.welcomeModalBody || "").trim(),
      welcomeModalCtaLabel: String(req.body.welcomeModalCtaLabel || "").trim(),
      welcomeModalCtaLink: String(req.body.welcomeModalCtaLink || "").trim(),
      welcomeModalFrequency: ["once_per_session", "once_ever", "always"].includes(req.body.welcomeModalFrequency) ? req.body.welcomeModalFrequency : "once_per_session",
      rateLimitPerMinute: Math.max(5, Math.min(600, Number(req.body.rateLimitPerMinute || 30))),
      ipBlocklist: String(req.body.ipBlocklist || "").trim(),
      sessionInactivityTimeoutMinutes: Math.max(5, Math.min(10080, Number(req.body.sessionInactivityTimeoutMinutes || 60))),
      enableBotProtection: req.body.enableBotProtection !== false,
      updatedAt: new Date().toISOString(),
      updatedBy: req.user ? req.user.email : "Admin"
    };

    const controls = await saveSiteControls(payload);

    await logAudit(
      req.user ? req.user.id : "system",
      req.user ? req.user.email : "system",
      "SETTINGS_CHANGED",
      null,
      { payload: controls }
    );

    res.json({ status: "ok", controls });
  } catch (err) {
    res.status(500).json({ error: "Failed to update site controls: " + err.message });
  }
}

// GET /api/admin/site-controls and /api/site-controls
router.get("/admin/site-controls", handleGetSiteControls);
router.get("/site-controls", handleGetSiteControls);

// POST /api/admin/site-controls and /api/site-controls
router.post("/admin/site-controls", requireAuth, requireRole(["super_admin", "admin"]), handlePostSiteControls);
router.post("/site-controls", requireAuth, requireRole(["super_admin", "admin"]), handlePostSiteControls);

// GET /api/admin/content-items
router.get("/admin/content-items", requireAuth, requirePermission("content.manage"), async (_req, res) => {
  try {
    const items = await getContentItems();
    res.json({ status: "ok", items });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch content items." });
  }
});

// POST /api/admin/content-items
router.post("/admin/content-items", requireAuth, requirePermission("content.manage"), async (req, res) => {
  try {
    const item = await createContentItem({
      title: String(req.body.title || "").trim(),
      type: String(req.body.type || "page-copy").trim(),
      targetPath: String(req.body.targetPath || "").trim(),
      status: String(req.body.status || "draft").trim(),
      textContent: String(req.body.textContent || "").trim(),
      externalUrl: String(req.body.externalUrl || "").trim(),
      createdBy: req.user.email,
      updatedBy: req.user.email
    });

    if (!item.title) {
      return res.status(400).json({ error: "Title is required." });
    }

    await logAudit(req.user.id, req.user.email, "CONTENT_ITEM_CREATED", item.id, {
      title: item.title,
      status: item.status,
      targetPath: item.targetPath
    });

    res.json({ status: "ok", item });
  } catch (error) {
    res.status(500).json({ error: "Failed to create content item." });
  }
});

// PATCH /api/admin/content-items/:id
router.patch("/admin/content-items/:id", requireAuth, requirePermission("content.manage"), async (req, res) => {
  try {
    const currentItems = await getContentItems();
    const current = currentItems.find((item) => item.id === req.params.id);
    if (!current) {
      return res.status(404).json({ error: "Content item not found." });
    }

    const next = await updateContentItem(req.params.id, {
      title: req.body.title !== undefined ? String(req.body.title).trim() : current.title,
      status: req.body.status !== undefined ? String(req.body.status).trim() : current.status,
      textContent: req.body.textContent !== undefined ? String(req.body.textContent).trim() : current.textContent,
      externalUrl: req.body.externalUrl !== undefined ? String(req.body.externalUrl).trim() : current.externalUrl,
      targetPath: req.body.targetPath !== undefined ? String(req.body.targetPath).trim() : current.targetPath,
      updatedBy: req.user.email
    });

    await logAudit(req.user.id, req.user.email, "CONTENT_ITEM_STATUS_CHANGED", next.id, {
      title: next.title,
      status: next.status
    });

    res.json({ status: "ok", item: next });
  } catch (error) {
    res.status(500).json({ error: "Failed to update content item." });
  }
});

// DELETE /api/admin/content-items/:id
router.delete("/admin/content-items/:id", requireAuth, requirePermission("content.manage"), async (req, res) => {
  try {
    const deleted = await deleteContentItem(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: "Content item not found." });
    }

    await logAudit(req.user.id, req.user.email, "CONTENT_ITEM_DELETED", deleted.id, {
      title: deleted.title
    });

    res.json({ status: "ok", deletedId: deleted.id });
  } catch (error) {
    res.status(500).json({ error: "Failed to delete content item." });
  }
});

// GET /api/content/live
router.get("/content/live", async (_req, res) => {
  try {
    const [siteControls, items] = await Promise.all([
      getSiteControls(),
      getApprovedContentItems()
    ]);
    res.json({ status: "ok", siteControls, items });
  } catch (_error) {
    res.status(500).json({ error: "Failed to fetch live content." });
  }
});

// GET /api/admin/telemetry
router.get("/admin/telemetry", requireAuth, requirePermission("dashboard.view"), async (_req, res) => {
  try {
    const telemetry = await buildTelemetrySnapshot();
    res.json({ status: "ok", telemetry });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch telemetry." });
  }
});

// POST /api/telemetry/heartbeat -- Real-time workstation client heartbeat
router.post("/telemetry/heartbeat", async (req, res) => {
  try {
    const clientId = String(req.body.clientId || req.ip || `client_${Date.now()}`);
    const isProcessing = Boolean(req.body.isProcessing);
    const queuedCount = Number(req.body.queuedCount || 0);
    const currentSpeed = Number(req.body.currentSpeed || 0);
    const activeTool = String(req.body.activeTool || "workspace");

    liveWorkstationClients.set(clientId, {
      clientId,
      ip: req.ip,
      isProcessing,
      queuedCount,
      currentSpeed,
      activeTool,
      lastPing: Date.now()
    });

    return res.json({ status: "ok" });
  } catch (_e) {
    return res.status(200).json({ status: "ok" });
  }
});

// POST /api/telemetry/event -- Workstation batch export and sync event logger
router.post("/telemetry/event", async (req, res) => {
  try {
    const { type, data } = req.body || {};
    if (type === "batch_completed") {
      lastBatchExportData = {
        fileName: data?.fileName || `batch_export_${Date.now()}.zip`,
        completedAt: new Date().toISOString()
      };
      await logAudit(data?.userId || "website_visitor", data?.email || "anonymous_curator", "WORKSPACE_BATCH_PROCESSED", null, {
        count: data?.count || data?.fileCount || 0,
        originalSize: data?.originalSize || "0 B",
        compressedSize: data?.compressedSize || "0 B",
        savingsPercent: data?.savingsPercent || "0%",
        durationMs: data?.durationMs || 0
      });
    } else if (type === "photo_matcher_sync") {
      await logAudit(data?.userId || "website_visitor", data?.email || "anonymous_curator", "PHOTO_MATCHER_SYNC", null, {
        matchedCount: data?.matchedCount || 0
      });
    }

    return res.json({ status: "ok" });
  } catch (_e) {
    return res.status(200).json({ status: "ok" });
  }
});

// ============================================================================
// DEDICATED BULK RESIZER 2.0 ADMIN PANEL ENDPOINTS
// ============================================================================

// GET /api/admin/bulk-resizer/stats - Overview metrics & charts
router.get("/admin/bulk-resizer/stats", requireAuth, requireRole(["super_admin", "admin", "manager", "staff", "viewer"]), async (_req, res) => {
  try {
    const stats = await getBulkResizerStats();
    res.json({ status: "ok", stats });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch Bulk Resizer stats: " + error.message });
  }
});

// GET /api/admin/bulk-resizer/jobs - Job queue & history
router.get("/admin/bulk-resizer/jobs", requireAuth, requireRole(["super_admin", "admin", "manager", "staff", "viewer"]), async (req, res) => {
  try {
    const { status, search, limit, page } = req.query;
    const data = await getBulkResizerJobs({ status, search, limit: Number(limit) || 50, page: Number(page) || 1 });
    res.json({ status: "ok", ...data });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch Bulk Resizer jobs: " + error.message });
  }
});

// GET /api/admin/bulk-resizer/zips - ZIP files registry
router.get("/admin/bulk-resizer/zips", requireAuth, requireRole(["super_admin", "admin", "manager", "staff", "viewer"]), async (req, res) => {
  try {
    const { status, search, limit, page } = req.query;
    const data = await getBulkResizerZips({ status, search, limit: Number(limit) || 50, page: Number(page) || 1 });
    res.json({ status: "ok", ...data });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch ZIP files: " + error.message });
  }
});

// GET /api/admin/bulk-resizer/archives/:archiveId/download - real stored output ZIP
router.get("/admin/bulk-resizer/archives/:archiveId/download", requireAuth, requireRole(["super_admin", "admin", "manager", "staff", "viewer"]), async (req, res) => {
  try {
    const content = await getBulkResizerArchiveContent(req.params.archiveId, "output");
    if (!content) return res.status(404).json({ error: "Output ZIP is not available." });
    res.attachment(content.archive.name);
    res.type("application/zip");
    res.send(content.data);
  } catch (error) {
    res.status(500).json({ error: "Failed to download output ZIP: " + error.message });
  }
});

// POST /api/admin/bulk-resizer/jobs/retry - Retry a failed job
router.post("/admin/bulk-resizer/jobs/retry", requireAuth, requireRole(["super_admin", "admin"]), async (req, res) => {
  try {
    const { jobId } = req.body;
    if (!jobId) return res.status(400).json({ error: "jobId is required" });
    const retried = await retryBulkResizerJob(jobId);
    await logAudit(req.user.id, req.user.email, "BULK_RESIZER_JOB_RETRY", jobId, { jobId });
    res.json({ status: "ok", job: retried });
  } catch (error) {
    res.status(500).json({ error: "Failed to retry job: " + error.message });
  }
});

// DELETE /api/admin/bulk-resizer/jobs/:id - Remove job record
router.delete("/admin/bulk-resizer/jobs/:id", requireAuth, requireRole(["super_admin", "admin"]), async (req, res) => {
  try {
    const { id } = req.params;
    await deleteBulkResizerJob(id);
    await logAudit(req.user.id, req.user.email, "BULK_RESIZER_JOB_DELETED", id, { jobId: id });
    res.json({ status: "ok", message: `Job ${id} deleted successfully.` });
  } catch (error) {
    res.status(500).json({ error: "Failed to delete job: " + error.message });
  }
});

// GET /api/admin/bulk-resizer/settings - Get settings
router.get("/admin/bulk-resizer/settings", requireAuth, requireRole(["super_admin", "admin", "manager", "staff", "viewer"]), async (_req, res) => {
  try {
    const settings = await getBulkResizerSettings();
    res.json({ status: "ok", settings });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch settings: " + error.message });
  }
});

// POST /api/admin/bulk-resizer/settings - Update settings
router.post("/admin/bulk-resizer/settings", requireAuth, requireRole(["super_admin", "admin"]), async (req, res) => {
  try {
    const updated = await updateBulkResizerSettings(req.body);
    await logAudit(req.user.id, req.user.email, "BULK_RESIZER_SETTINGS_UPDATED", null, req.body);
    res.json({ status: "ok", settings: updated });
  } catch (error) {
    res.status(500).json({ error: "Failed to update settings: " + error.message });
  }
});

// POST /api/admin/bulk-resizer/storage/purge - Purge old cache
router.post("/admin/bulk-resizer/storage/purge", requireAuth, requireRole(["super_admin", "admin"]), async (req, res) => {
  try {
    const result = await purgeBulkResizerStorage();
    await logAudit(req.user.id, req.user.email, "BULK_RESIZER_STORAGE_PURGED", null, result);
    res.json({ status: "ok", ...result });
  } catch (error) {
    res.status(500).json({ error: "Failed to purge storage: " + error.message });
  }
});

// POST /api/admin/bulk-resizer/reconcile - Reconcile stale jobs & archives
router.post("/admin/bulk-resizer/reconcile", requireAuth, requireRole(["super_admin", "admin"]), async (req, res) => {
  try {
    await reconcileStaleBulkResizerJobsAndArchives();
    const stats = await getBulkResizerStats();
    await logAudit(req.user.id, req.user.email, "BULK_RESIZER_LIFECYCLE_RECONCILED", null, {});
    res.json({ status: "ok", message: "Lifecycle status reconciliation completed.", stats });
  } catch (error) {
    res.status(500).json({ error: "Failed to reconcile bulk resizer jobs: " + error.message });
  }
});

export default router;
