import express, { Router } from "express";
import { requireWebsiteAuth } from "../middleware/auth.js";
import {
  createBulkResizerArchive,
  createBulkResizerJob,
  finalizeBulkResizerArchive,
  getBulkResizerArchive,
  getBulkResizerArchiveContent,
  getBulkResizerJob,
  getBulkResizerSettings,
  saveBulkResizerArchiveChunk,
  updateBulkResizerArchive,
  updateBulkResizerJob,
} from "../services/bulk-resizer-store.js";

const router = Router();
const CHUNK_LIMIT = 1024 * 1024;
const rawChunk = express.raw({ type: "application/octet-stream", limit: "1mb" });
const ip = (req) => String(req.headers["x-forwarded-for"] || req.ip || "").split(",")[0].trim();
const owner = (job, req) => job && job.websiteUserId === req.user.id;

async function ownedJob(req, res) {
  const job = await getBulkResizerJob(req.params.jobId);
  if (!job) { res.status(404).json({ error: "Bulk Resizer job not found." }); return null; }
  if (!owner(job, req)) { res.status(403).json({ error: "This job belongs to another website user." }); return null; }
  return job;
}

router.get("/bulk-resizer/settings", requireWebsiteAuth, async (_req, res, next) => {
  try { res.json({ settings: await getBulkResizerSettings() }); } catch (error) { next(error); }
});

router.post("/bulk-resizer/jobs", requireWebsiteAuth, async (req, res, next) => {
  try {
    const settings = await getBulkResizerSettings();
    const totalZips = Number(req.body?.totalZips || 0), totalImages = Number(req.body?.totalImages || 0);
    if (!Number.isInteger(totalZips) || totalZips < 1 || totalZips > Number(settings.maxZipsPerBatch || 50)) return res.status(400).json({ error: `A batch can contain up to ${settings.maxZipsPerBatch} ZIP files.` });
    if (!Number.isFinite(totalImages) || totalImages < 0 || totalImages > Number(settings.maxTotalImages || 10000)) return res.status(400).json({ error: `A batch can contain up to ${settings.maxTotalImages} images.` });
    const user = req.user;
    const job = await createBulkResizerJob({ websiteUserId: user.id, user: user.name, userEmail: user.email, userIp: ip(req), status: "uploading", totalZips, totalImages, totalBytes: req.body?.totalBytes, settings: req.body?.settings || {} });
    res.status(201).json({ job });
  } catch (error) { next(error); }
});

router.get("/bulk-resizer/jobs/:jobId", requireWebsiteAuth, async (req, res, next) => {
  try { const job = await ownedJob(req, res); if (job) res.json({ job }); } catch (error) { next(error); }
});

router.patch("/bulk-resizer/jobs/:jobId", requireWebsiteAuth, async (req, res, next) => {
  try { if (!(await ownedJob(req, res))) return; const job = await updateBulkResizerJob(req.params.jobId, req.body || {}); res.json({ job }); } catch (error) { next(error); }
});

router.post("/bulk-resizer/jobs/:jobId/archives", requireWebsiteAuth, async (req, res, next) => {
  try {
    if (!(await ownedJob(req, res))) return;
    const archive = await createBulkResizerArchive(req.params.jobId, req.body || {});
    res.status(201).json({ archive });
  } catch (error) { next(error); }
});

router.patch("/bulk-resizer/jobs/:jobId/archives/:archiveId", requireWebsiteAuth, async (req, res, next) => {
  try {
    if (!(await ownedJob(req, res))) return;
    const archive = await getBulkResizerArchive(req.params.archiveId);
    if (!archive || archive.jobId !== req.params.jobId) return res.status(404).json({ error: "ZIP record not found." });
    res.json({ archive: await updateBulkResizerArchive(archive.id, req.body || {}) });
  } catch (error) { next(error); }
});

router.put("/bulk-resizer/jobs/:jobId/archives/:archiveId/chunks/:kind/:part", requireWebsiteAuth, rawChunk, async (req, res, next) => {
  try {
    if (!(await ownedJob(req, res))) return;
    const archive = await getBulkResizerArchive(req.params.archiveId), part = Number(req.params.part), kind = req.params.kind;
    if (!archive || archive.jobId !== req.params.jobId) return res.status(404).json({ error: "ZIP record not found." });
    if (!['input', 'output'].includes(kind) || !Number.isInteger(part) || part < 0 || part > 100000 || !Buffer.isBuffer(req.body) || !req.body.length || req.body.length > CHUNK_LIMIT) return res.status(400).json({ error: "Invalid ZIP chunk." });
    await saveBulkResizerArchiveChunk(archive.id, kind, part, req.body);
    res.status(204).end();
  } catch (error) { next(error); }
});

router.post("/bulk-resizer/jobs/:jobId/archives/:archiveId/finalize/:kind", requireWebsiteAuth, async (req, res, next) => {
  try {
    if (!(await ownedJob(req, res))) return;
    const archive = await getBulkResizerArchive(req.params.archiveId), kind = req.params.kind;
    if (!archive || archive.jobId !== req.params.jobId) return res.status(404).json({ error: "ZIP record not found." });
    if (!['input', 'output'].includes(kind)) return res.status(400).json({ error: "Invalid ZIP content type." });
    res.json({ archive: await finalizeBulkResizerArchive(archive.id, kind, req.body?.bytes) });
  } catch (error) { next(error); }
});

router.get("/bulk-resizer/jobs/:jobId/archives/:archiveId/download", requireWebsiteAuth, async (req, res, next) => {
  try {
    if (!(await ownedJob(req, res))) return;
    const content = await getBulkResizerArchiveContent(req.params.archiveId, "output");
    if (!content || content.archive.jobId !== req.params.jobId) return res.status(404).json({ error: "Output ZIP is not available." });
    res.attachment(content.archive.name); res.type("application/zip"); res.send(content.data);
  } catch (error) { next(error); }
});

export default router;
