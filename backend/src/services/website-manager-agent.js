import OpenAI from "openai";
import {
  deleteWebsiteUser,
  getAuditLogs,
  getContentItems,
  getSiteControls,
  getUserByEmail,
  getUserById,
  getUsers,
  getWebsiteUserByEmail,
  getWebsiteUserById,
  getWebsiteUsers,
  logAudit,
  saveSiteControls,
  updateUser,
  updateWebsiteUser,
} from "./db.js";
import {
  getBulkResizerJobs,
  getBulkResizerSettings,
  getBulkResizerStats,
  purgeBulkResizerStorage,
  reconcileStaleBulkResizerJobsAndArchives,
} from "./bulk-resizer-store.js";
import { getAiAgentConfig } from "./ai-error-agent.js";

const MANAGER_INSTRUCTIONS = `
You are the YK Photo Resize Website Manager AI inside the Admin Dashboard (https://ykphotoresize.in/admin/dashboard).
You help the administrator inspect and manage the entire website using your tools:
- Website overview (users, site controls, bulk resizer stats, content count)
- Site controls (read or update maintenance mode / feature switches)
- Website users (list/search users, suspend or activate a user)
- Bulk Resizer operations (inspect recent/failed jobs, reconcile stale jobs)
- Audit logs (inspect recent admin/system events)

Rules:
- Always use tools to fetch real data; never invent user counts, job IDs, or settings.
- Summarize results concisely and clearly, listing any actions taken.
`.trim();

const tools = [
  {
    type: "function",
    name: "get_website_overview",
    description: "Fetch live website overview: bulk resizer stats, user count, content items count, and site controls.",
    parameters: { type: "object", additionalProperties: false, properties: {} },
  },
  {
    type: "function",
    name: "manage_site_controls",
    description: "Get or update site-wide controls/switches (such as maintenanceMode or announcements).",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: { type: "string", enum: ["get", "update"] },
        patch: { type: "object" },
      },
      required: ["action"],
    },
  },
  {
    type: "function",
    name: "list_website_users",
    description: "List website users (sanitized) with optional search query.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        query: { type: "string" },
        limit: { type: "number" },
      },
    },
  },
  {
    type: "function",
    name: "update_website_user_status",
    description: "Activate or suspend a website user by user ID.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        userId: { type: "string" },
        status: { type: "string", enum: ["active", "suspended"] },
      },
      required: ["userId", "status"],
    },
  },
  {
    type: "function",
    name: "get_bulk_resizer_jobs",
    description: "List recent bulk resizer jobs, optionally filtered by status.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        status: { type: "string" },
        limit: { type: "number" },
      },
    },
  },
  {
    type: "function",
    name: "reconcile_bulk_resizer",
    description: "Reconcile stale or stuck bulk resizer jobs and archives.",
    parameters: { type: "object", additionalProperties: false, properties: {} },
  },
  {
    type: "function",
    name: "delete_website_user",
    description: "Remove/delete a website user by userId or email.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        userId: { type: "string" },
        email: { type: "string" },
      },
    },
  },
  {
    type: "function",
    name: "list_admin_users",
    description: "List admin/staff users and their roles and status.",
    parameters: { type: "object", additionalProperties: false, properties: {} },
  },
  {
    type: "function",
    name: "update_user_access_permission",
    description: "Change access role, status, or permissions for an admin user (super_admin only) or website user.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        targetType: { type: "string", enum: ["admin", "website"] },
        userId: { type: "string" },
        email: { type: "string" },
        role: { type: "string" },
        status: { type: "string" },
        permissions: { type: "array", items: { type: "string" } },
      },
      required: ["targetType"],
    },
  },
  {
    type: "function",
    name: "maintain_website",
    description: "Perform website maintenance: enable/disable maintenance mode, reconcile stale jobs, or purge bulk resizer storage.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: {
          type: "string",
          enum: ["enable_maintenance", "disable_maintenance", "reconcile_jobs", "purge_storage"],
        },
        message: { type: "string" },
      },
      required: ["action"],
    },
  },
  {
    type: "function",
    name: "get_recent_audit_logs",
    description: "Fetch the most recent admin and system audit logs.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: { limit: { type: "number" } },
    },
  },
];

async function executeManagerTool(name, args = {}, adminUser = {}) {
  if (name === "get_website_overview") {
    const [stats, controls, users, content, resizerSettings] = await Promise.all([
      getBulkResizerStats(),
      getSiteControls(),
      getWebsiteUsers(),
      getContentItems(),
      getBulkResizerSettings(),
    ]);
    return {
      totalWebsiteUsers: Array.isArray(users) ? users.length : 0,
      totalContentItems: Array.isArray(content) ? content.length : 0,
      bulkResizerStats: stats,
      bulkResizerSettings: resizerSettings,
      siteControls: controls,
    };
  }

  if (name === "manage_site_controls") {
    const current = await getSiteControls();
    if (args.action === "update" && args.patch && typeof args.patch === "object") {
      const updated = { ...(current || {}), ...args.patch };
      await saveSiteControls(updated);
      await logAudit(adminUser.id || "ai-agent", adminUser.email || "admin", "ai_site_controls_updated", null, {
        patch: args.patch,
      });
      return { ok: true, siteControls: updated };
    }
    return { ok: true, siteControls: current };
  }

  if (name === "list_website_users") {
    const users = await getWebsiteUsers();
    const q = String(args.query || "").trim().toLowerCase();
    const limit = Math.min(Number(args.limit || 20), 50);
    const filtered = (Array.isArray(users) ? users : [])
      .filter((u) => !q || String(u.email || "").toLowerCase().includes(q) || String(u.name || "").toLowerCase().includes(q))
      .slice(0, limit)
      .map((u) => ({ id: u.id, email: u.email, name: u.name, status: u.status, createdAt: u.createdAt }));
    return { count: filtered.length, users: filtered };
  }

  if (name === "update_website_user_status") {
    const updated = await updateWebsiteUser(args.userId, { status: args.status });
    await logAudit(adminUser.id || "ai-agent", adminUser.email || "admin", "ai_user_status_updated", args.userId, {
      status: args.status,
    });
    return { ok: Boolean(updated), userId: args.userId, status: args.status };
  }

  if (name === "get_bulk_resizer_jobs") {
    const result = await getBulkResizerJobs({
      status: args.status || undefined,
      limit: Math.min(Number(args.limit || 15), 50),
    });
    return result;
  }

  if (name === "reconcile_bulk_resizer") {
    const result = await reconcileStaleBulkResizerJobsAndArchives();
    await logAudit(adminUser.id || "ai-agent", adminUser.email || "admin", "ai_reconcile_bulk_resizer", null, result || {});
    return { ok: true, result };
  }

  if (name === "delete_website_user") {
    const target = args.userId
      ? await getWebsiteUserById(args.userId)
      : args.email
        ? await getWebsiteUserByEmail(args.email)
        : null;
    if (!target) return { ok: false, error: "Website user not found." };
    await deleteWebsiteUser(target.id);
    await logAudit(adminUser.id || "ai-agent", adminUser.email || "admin", "WEBSITE_USER_DELETED", target.id, {
      target_email: target.email,
      via: "ai_website_manager",
    });
    return { ok: true, deletedUserId: target.id, email: target.email };
  }

  if (name === "list_admin_users") {
    const admins = await getUsers();
    return {
      count: Array.isArray(admins) ? admins.length : 0,
      users: (Array.isArray(admins) ? admins : []).map((u) => ({
        id: u.id,
        email: u.email,
        role: u.role,
        status: u.status,
        permissions: u.permissions || [],
      })),
    };
  }

  if (name === "update_user_access_permission") {
    if (args.targetType === "admin") {
      if (adminUser.role !== "super_admin") {
        return { ok: false, error: "Only super_admin can change admin user roles or permissions." };
      }
      const target = args.userId
        ? await getUserById(args.userId)
        : args.email
          ? await getUserByEmail(args.email)
          : null;
      if (!target) return { ok: false, error: "Admin user not found." };
      const patch = {};
      if (args.role) patch.role = args.role;
      if (args.status) patch.status = args.status;
      if (Array.isArray(args.permissions)) patch.permissions = args.permissions;
      const updated = await updateUser(target.id, patch);
      await logAudit(adminUser.id || "ai-agent", adminUser.email || "admin", "AI_ACCESS_PERMISSION_UPDATED", target.id, {
        target_email: target.email,
        patch,
      });
      return { ok: Boolean(updated), targetType: "admin", userId: target.id, email: target.email, patch };
    }

    const target = args.userId
      ? await getWebsiteUserById(args.userId)
      : args.email
        ? await getWebsiteUserByEmail(args.email)
        : null;
    if (!target) return { ok: false, error: "Website user not found." };
    const patch = {};
    if (args.status) patch.status = args.status;
    if (args.role) patch.role = args.role;
    if (Array.isArray(args.permissions)) patch.permissions = args.permissions;
    const updated = await updateWebsiteUser(target.id, patch);
    await logAudit(adminUser.id || "ai-agent", adminUser.email || "admin", "AI_WEBSITE_USER_PERMISSION_UPDATED", target.id, {
      target_email: target.email,
      patch,
    });
    return { ok: Boolean(updated), targetType: "website", userId: target.id, email: target.email, patch };
  }

  if (name === "maintain_website") {
    if (args.action === "enable_maintenance" || args.action === "disable_maintenance") {
      const current = await getSiteControls();
      const maintenanceMode = args.action === "enable_maintenance";
      const updated = {
        ...(current || {}),
        maintenanceMode,
        ...(args.message ? { maintenanceMessage: args.message } : {}),
      };
      await saveSiteControls(updated);
      await logAudit(adminUser.id || "ai-agent", adminUser.email || "admin", "AI_MAINTENANCE_MODE_TOGGLED", null, {
        maintenanceMode,
      });
      return { ok: true, maintenanceMode, siteControls: updated };
    }
    if (args.action === "reconcile_jobs") {
      const result = await reconcileStaleBulkResizerJobsAndArchives();
      await logAudit(adminUser.id || "ai-agent", adminUser.email || "admin", "AI_RECONCILE_JOBS", null, result || {});
      return { ok: true, result };
    }
    if (args.action === "purge_storage") {
      const result = await purgeBulkResizerStorage();
      await logAudit(adminUser.id || "ai-agent", adminUser.email || "admin", "AI_PURGE_STORAGE", null, result || {});
      return { ok: true, result };
    }
  }

  if (name === "get_recent_audit_logs") {
    const logs = await getAuditLogs();
    const limit = Math.min(Number(args.limit || 15), 50);
    return { logs: (Array.isArray(logs) ? logs : []).slice(0, limit) };
  }

  return { ok: false, error: `Unknown tool: ${name}` };
}

async function runDeterministicCommand(command, adminUser) {
  const lower = String(command || "").toLowerCase();
  const toolsExecuted = [];

  if (lower.includes("reconcile") || lower.includes("stale") || lower.includes("clean")) {
    const data = await executeManagerTool("reconcile_bulk_resizer", {}, adminUser);
    toolsExecuted.push("reconcile_bulk_resizer");
    return {
      mode: "deterministic-fallback",
      toolsExecuted,
      reply: `Reconciled stale bulk-resizer jobs: ${JSON.stringify(data.result)}`,
    };
  }

  if (lower.includes("audit") || lower.includes("log")) {
    const data = await executeManagerTool("get_recent_audit_logs", { limit: 10 }, adminUser);
    toolsExecuted.push("get_recent_audit_logs");
    return {
      mode: "deterministic-fallback",
      toolsExecuted,
      reply: `Fetched ${data.logs.length} recent audit log(s): ${data.logs.slice(0, 5).map((l) => `${l.action} (${l.actorEmail || "system"})`).join(", ") || "none"}.`,
    };
  }

  if (lower.includes("user")) {
    const data = await executeManagerTool("list_website_users", { limit: 15 }, adminUser);
    toolsExecuted.push("list_website_users");
    return {
      mode: "deterministic-fallback",
      toolsExecuted,
      reply: `Found ${data.count} website user(s): ${data.users.slice(0, 5).map((u) => `${u.email} (${u.status || "active"})`).join(", ") || "none"}.`,
    };
  }

  if (lower.includes("job") || lower.includes("fail")) {
    const data = await executeManagerTool("get_bulk_resizer_jobs", { limit: 10 }, adminUser);
    toolsExecuted.push("get_bulk_resizer_jobs");
    return {
      mode: "deterministic-fallback",
      toolsExecuted,
      reply: `Bulk Resizer jobs snapshot: ${JSON.stringify(data).slice(0, 400)}`,
    };
  }

  const overview = await executeManagerTool("get_website_overview", {}, adminUser);
  toolsExecuted.push("get_website_overview");
  return {
    mode: "deterministic-fallback",
    toolsExecuted,
    reply: `Website overview — Users: ${overview.totalWebsiteUsers}, Content items: ${overview.totalContentItems}, Bulk Resizer stats: ${JSON.stringify(overview.bulkResizerStats)}.`,
  };
}

export async function runWebsiteManagerAgent({ command, previousResponseId, adminUser }) {
  const apiKey = process.env.OPENAI_API_KEY;
  const cfg = getAiAgentConfig();
  const model = cfg.model || process.env.OPENAI_MODEL || "gpt-4o-mini";
  const toolsExecuted = [];

  if (!apiKey) {
    return await runDeterministicCommand(command, adminUser);
  }

  try {
    const client = new OpenAI({ apiKey });
    let response = await client.responses.create({
      model,
      instructions: MANAGER_INSTRUCTIONS,
      tools,
      ...(previousResponseId ? { previous_response_id: previousResponseId } : {}),
      input: command,
    });

    while (response.output.some((item) => item.type === "function_call")) {
      const calls = response.output.filter((item) => item.type === "function_call");
      const outputs = await Promise.all(
        calls.map(async (call) => {
          toolsExecuted.push(call.name);
          const result = await executeManagerTool(call.name, JSON.parse(call.arguments || "{}"), adminUser);
          return {
            type: "function_call_output",
            call_id: call.call_id,
            output: JSON.stringify(result),
          };
        })
      );

      response = await client.responses.create({
        model,
        instructions: MANAGER_INSTRUCTIONS,
        tools,
        previous_response_id: response.id,
        input: outputs,
      });
    }

    return {
      mode: "openai-agent",
      model,
      responseId: response.id,
      toolsExecuted,
      reply: response.output_text || "Done.",
    };
  } catch (err) {
    console.error("Website Manager AI fallback:", err?.message || err);
    return await runDeterministicCommand(command, adminUser);
  }
}
