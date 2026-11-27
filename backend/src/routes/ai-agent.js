import { Router } from "express";
import { getAdminEscalations, solveBulkResizerError } from "../services/ai-error-agent.js";

const router = Router();

router.get("/ai-agent/health", (_req, res) => {
  res.json({
    ok: true,
    aiEnabled: Boolean(process.env.OPENAI_API_KEY),
    model: process.env.OPENAI_MODEL || "gpt-4o-mini",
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

export default router;
