import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import {
  clearAiActivityLog,
  getAdminEscalations,
  getAiActivityLog,
  getAiAgentConfig,
  solveBulkResizerError,
  updateAiAgentConfig,
} from "../services/ai-error-agent.js";
import { runWebsiteManagerAgent } from "../services/website-manager-agent.js";

const router = Router();

router.get("/ai-agent/health", (_req, res) => {
  const cfg = getAiAgentConfig();
  res.json({
    ok: true,
    aiEnabled: Boolean(process.env.OPENAI_API_KEY) && cfg.enabled,
    enabled: cfg.enabled,
    autoRetry: cfg.autoRetry,
    model: cfg.model,
  });
});

router.post("/ai-agent/solve-error", async (req, res, next) => {
  try {
    const { errorMessage, statusCode, fileInfo, settings, route } = req.body || {};
    if (!errorMessage) {
      return res.status(400).json({ error: "errorMessage is required." });
    }

    const result = await solveBulkResizerError({
      errorMessage,
      statusCode: Number(statusCode || 0),
      fileInfo: fileInfo || {},
      settings: settings || {},
      route: route || "/bulk-resizer",
    });

    res.json({ ok: true, ...result });
  } catch (error) {
    next(error);
  }
});

router.get("/ai-agent/escalations", (_req, res) => {
  res.json({ ok: true, escalations: getAdminEscalations() });
});

router.get("/admin/ai-agent/status", requireAuth, (_req, res) => {
  res.json({
    ok: true,
    aiKeyConfigured: Boolean(process.env.OPENAI_API_KEY),
    config: getAiAgentConfig(),
    activity: getAiActivityLog(),
    escalations: getAdminEscalations(),
  });
});

router.post("/admin/ai-agent/config", requireAuth, (req, res) => {
  const updated = updateAiAgentConfig(req.body || {});
  res.json({ ok: true, config: updated });
});

router.post("/admin/ai-agent/clear", requireAuth, (_req, res) => {
  clearAiActivityLog();
  res.json({ ok: true });
});

router.post("/admin/ai-agent/command", requireAuth, requireRole(["super_admin", "admin"]), async (req, res, next) => {
  try {
    const command = String(req.body?.command || "").trim();
    const previousResponseId = req.body?.previousResponseId ? String(req.body.previousResponseId) : undefined;
    if (!command) {
      return res.status(400).json({ error: "command is required." });
    }

    const result = await runWebsiteManagerAgent({
      command,
      previousResponseId,
      adminUser: req.user,
    });
    res.json({ ok: true, ...result });
  } catch (error) {
    next(error);
  }
});

export default router;
