import express from "express";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import multer from "multer";
import { nanoid } from "nanoid";
import { ensureDir, cleanFilePart } from "../utils/fs.js";
import { buildJobPaths, createJobRecord, deleteJob, getJob, summarizeFiles, updateJob } from "../services/job-store.js";
import { isJobActive, startJob } from "../services/image-worker.js";
import { getSiteControls } from "../services/db.js";

const router = express.Router();

const storage = multer.diskStorage({
  destination(req, _file, callback) {
    try {
      const uploadDir = req.uploadDir || buildJobPaths(req.jobId || req.params.jobId || "temp").uploadsDir;
      fsSync.mkdirSync(uploadDir, { recursive: true });
      callback(null, uploadDir);
    } catch (err) {
      callback(err);
    }
  },
  filename(_req, file, callback) {
    callback(null, `${Date.now()}-${cleanFilePart(file.originalname, "image")}`);
  }
});

const upload = multer({
  storage,
  limits: {
    files: 1000000,
    fileSize: 500 * 1024 * 1024,
    fieldSize: 500 * 1024 * 1024
  }
});

const uploadChunk = multer({
  storage: multer.diskStorage({
    destination(req, _file, callback) {
      try {
        const jobId = req.params.jobId || "temp";
        const uploadDir = buildJobPaths(jobId).uploadsDir;
        fsSync.mkdirSync(uploadDir, { recursive: true });
        callback(null, uploadDir);
      } catch (err) {
        callback(err);
      }
    },
    filename(_req, file, callback) {
      callback(null, `${Date.now()}-${cleanFilePart(file.originalname, "image")}`);
    }
  }),
  limits: {
    files: 5000,
    fileSize: 500 * 1024 * 1024,
    fieldSize: 500 * 1024 * 1024
  }
});

router.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "yk-photo-resize-backend"
  });
});

// 1. INIT CHUNKED JOB (Supports 100,000+ files)
router.post("/jobs/init", async (req, res, next) => {
  try {
    const controls = await getSiteControls();
    const clientIp = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.socket?.remoteAddress || "";

    if (isIpBlocked(clientIp, controls.ipBlocklist)) {
      return res.status(403).json({ error: "Access Denied: Your IP address has been restricted." });
    }
    if (controls.maintenanceMode) {
      return res.status(503).json({ error: "Maintenance Mode: Processing services are temporarily paused." });
    }
    if (controls.uploadsEnabled === false) {
      return res.status(403).json({ error: "Uploads Paused: Image uploads are currently paused." });
    }

    const totalFiles = Math.max(1, parseInt(req.body.totalFiles, 10) || 1);
    const settings = normalizeSettings(req.body.settings || req.body);
    const jobId = nanoid(14);
    const paths = buildJobPaths(jobId);
    await Promise.all([
      ensureDir(paths.uploadsDir),
      ensureDir(paths.processedDir),
      ensureDir(paths.archivePath ? (await import("node:path")).dirname(paths.archivePath) : paths.uploadsDir)
    ]);

    const job = {
      id: jobId,
      status: "uploading",
      createdAt: new Date().toISOString(),
      settings,
      files: [],
      counts: { total: totalFiles, uploaded: 0, completed: 0, failed: 0 },
      progress: {
        completed: 0,
        total: totalFiles,
        uploaded: 0,
        percentage: 0,
        label: "Ready for chunked upload"
      },
      archive: null
    };

    await createJobRecord(job);
    res.status(201).json({
      status: "ok",
      jobId,
      chunkBatchSize: 40,
      maxConcurrentChunks: 2
    });
  } catch (error) {
    next(error);
  }
});

// 2. UPLOAD CHUNK (Receives batches of 20-50 files without browser memory pressure)
router.post("/jobs/:jobId/chunk", uploadChunk.array("images", 100), async (req, res, next) => {
  try {
    const { jobId } = req.params;
    let job = await getJob(jobId);
    if (!job) {
      const paths = buildJobPaths(jobId);
      await Promise.all([
        ensureDir(paths.uploadsDir),
        ensureDir(paths.processedDir),
        ensureDir(paths.archivePath ? (await import("node:path")).dirname(paths.archivePath) : paths.uploadsDir)
      ]);
      job = {
        id: jobId,
        status: "uploading",
        createdAt: new Date().toISOString(),
        settings: normalizeSettings(req.body),
        files: [],
        counts: { total: 0, uploaded: 0, completed: 0, failed: 0 },
        progress: {
          completed: 0,
          total: 0,
          uploaded: 0,
          percentage: 0,
          label: "Uploading photos..."
        },
        archive: null
      };
      await createJobRecord(job);
    }

    if (!req.files || !req.files.length) {
      return res.status(400).json({ error: "No files received in this chunk." });
    }

    const newFiles = req.files.map((file) => ({
      id: nanoid(10),
      originalName: file.originalname,
      storedName: file.filename,
      inputPath: file.path,
      mimeType: file.mimetype,
      size: file.size,
      status: "queued",
      error: null,
      outputName: null,
      outputBytes: 0
    }));

    const updatedJob = await updateJob(jobId, (current) => {
      const mergedFiles = [...(current.files || []), ...newFiles];
      const totalUploaded = mergedFiles.length;
      const totalExpected = Math.max(current.counts?.total || 0, totalUploaded);

      return {
        ...current,
        files: mergedFiles,
        counts: {
          ...current.counts,
          total: totalExpected,
          uploaded: totalUploaded
        },
        progress: {
          ...current.progress,
          total: totalExpected,
          uploaded: totalUploaded,
          label: `Uploaded ${totalUploaded} of ${totalExpected} files`
        }
      };
    });

    res.json({
      status: "ok",
      jobId,
      uploadedInChunk: req.files.length,
      totalUploaded: updatedJob?.files?.length || newFiles.length,
      totalExpected: updatedJob?.counts?.total || newFiles.length
    });
  } catch (error) {
    next(error);
  }
});

// 3. START QUEUE PROCESSING
router.post("/jobs/:jobId/start", async (req, res, next) => {
  try {
    const { jobId } = req.params;
    const job = await getJob(jobId);
    if (!job) {
      return res.status(404).json({ error: "Job not found." });
    }

    if (!job.files || !job.files.length) {
      return res.status(400).json({ error: "No files have been uploaded for this job." });
    }

    await updateJob(jobId, {
      ...job,
      status: "queued",
      counts: summarizeFiles(job.files),
      progress: {
        completed: 0,
        total: job.files.length,
        percentage: 0,
        label: "Queued for processing"
      }
    });

    startJob(job.id).catch((error) => {
      console.error(`Job ${job.id} failed`, error);
    });

    res.json({
      status: "ok",
      jobId: job.id,
      status: "queued",
      totalFiles: job.files.length
    });
  } catch (error) {
    next(error);
  }
});

// 4. LEGACY SINGLE-BATCH UPLOAD (Backward compatible)
router.post("/jobs", prepareUpload, upload.array("images", 30000), async (req, res, next) => {
  try {
    if (!req.files || !req.files.length) {
      res.status(400).json({ error: "No image files were uploaded." });
      return;
    }

    const settings = normalizeSettings(req.body);
    const files = req.files.map((file) => ({
      id: nanoid(10),
      originalName: file.originalname,
      storedName: file.filename,
      inputPath: file.path,
      mimeType: file.mimetype,
      size: file.size,
      status: "queued",
      error: null,
      outputName: null,
      outputBytes: 0
    }));

    const job = {
      id: req.jobId,
      status: "queued",
      createdAt: new Date().toISOString(),
      settings,
      files,
      counts: summarizeFiles(files),
      progress: {
        completed: 0,
        total: files.length,
        label: "Queued"
      },
      archive: null
    };

    await createJobRecord(job);
    startJob(job.id).catch((error) => {
      console.error(`Job ${job.id} failed`, error);
    });

    res.status(202).json({
      jobId: job.id,
      status: job.status,
      counts: job.counts,
      progress: job.progress
    });
  } catch (error) {
    next(error);
  }
});

router.get("/jobs/:jobId", async (req, res, next) => {
  try {
    const job = await getJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: "Job not found." });
      return;
    }

    res.json(sanitizeJob(job));
  } catch (error) {
    next(error);
  }
});

router.post("/jobs/:jobId/retry", async (req, res, next) => {
  try {
    const job = await getJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: "Job not found." });
      return;
    }

    if (isJobActive(job.id)) {
      res.status(409).json({ error: "Job is already processing." });
      return;
    }

    const resetFiles = job.files.map((file) => ({
      ...file,
      status: "queued",
      error: null,
      outputName: null,
      outputBytes: 0
    }));

    const paths = buildJobPaths(job.id);
    await fs.rm(paths.processedDir, { recursive: true, force: true });
    await fs.rm(paths.archivePath, { force: true });
    await ensureDir(paths.processedDir);

    const updated = await updateJob(job.id, {
      ...job,
      status: "queued",
      files: resetFiles,
      counts: summarizeFiles(resetFiles),
      progress: {
        completed: 0,
        total: resetFiles.length,
        label: "Queued"
      },
      archive: null
    });

    startJob(job.id).catch((error) => {
      console.error(`Retry for job ${job.id} failed`, error);
    });

    res.json(sanitizeJob(updated));
  } catch (error) {
    next(error);
  }
});

router.get("/jobs/:jobId/download", async (req, res, next) => {
  try {
    const job = await getJob(req.params.jobId);
    if (!job || !job.archive?.path) {
      res.status(404).json({ error: "Completed archive not found." });
      return;
    }

    res.download(job.archive.path, job.archive.fileName);
  } catch (error) {
    next(error);
  }
});

router.delete("/jobs/:jobId", async (req, res, next) => {
  try {
    const job = await getJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: "Job not found." });
      return;
    }

    await deleteJob(job.id);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

// In-memory sliding window rate limiter per client IP
const ipRequestHistory = new Map();

function isIpRateLimited(ip, limitPerMinute) {
  if (!ip) return false;
  const now = Date.now();
  const windowMs = 60 * 1000;
  const requests = ipRequestHistory.get(ip) || [];
  const validRequests = requests.filter((time) => now - time < windowMs);
  
  if (validRequests.length >= limitPerMinute) {
    return true;
  }
  validRequests.push(now);
  ipRequestHistory.set(ip, validRequests);

  // Periodic cleanup of stale IPs
  if (ipRequestHistory.size > 2000) {
    for (const [key, list] of ipRequestHistory.entries()) {
      if (list.every((t) => now - t > windowMs)) {
        ipRequestHistory.delete(key);
      }
    }
  }
  return false;
}

function isIpBlocked(clientIp, ipBlocklistStr) {
  if (!clientIp || !ipBlocklistStr) return false;
  const blockedIps = ipBlocklistStr
    .split(/[\n,;]/)
    .map((s) => s.trim())
    .filter(Boolean);
  return blockedIps.includes(clientIp);
}

async function prepareUpload(req, res, next) {
  try {
    const controls = await getSiteControls();
    const clientIp = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.socket?.remoteAddress || "";

    if (isIpBlocked(clientIp, controls.ipBlocklist)) {
      return res.status(403).json({
        error: "Access Denied: Your IP address has been restricted by platform security."
      });
    }

    if (isIpRateLimited(clientIp, Number(controls.rateLimitPerMinute || 30))) {
      return res.status(429).json({
        error: `Rate Limit Exceeded: You have exceeded the maximum limit of ${controls.rateLimitPerMinute || 30} uploads/min. Please wait a moment.`
      });
    }

    if (controls.maintenanceMode) {
      return res.status(503).json({
        error: "Maintenance Mode: Processing services are temporarily paused for system maintenance. Please check back shortly."
      });
    }
    if (controls.uploadsEnabled === false) {
      return res.status(403).json({
        error: "Uploads Paused: Image uploads are currently paused by site administrators."
      });
    }

    req.jobId = nanoid(14);
    req.uploadDir = buildJobPaths(req.jobId).uploadsDir;
    await ensureDir(req.uploadDir);
    next();
  } catch (error) {
    next(error);
  }
}

function sanitizeJob(job) {
  return {
    id: job.id,
    status: job.status,
    createdAt: job.createdAt,
    startedAt: job.startedAt || null,
    completedAt: job.completedAt || null,
    settings: job.settings,
    counts: job.counts,
    progress: job.progress,
    archive: job.archive
      ? {
          fileName: job.archive.fileName,
          size: job.archive.size,
          downloadPath: `/api/jobs/${job.id}/download`
        }
      : null,
    // Return up to 50 recent sample files to keep polling payload under 5KB
    files: (job.files || []).slice(0, 50).map((file) => ({
      id: file.id,
      originalName: file.originalName,
      size: file.size,
      status: file.status,
      error: file.error,
      outputName: file.outputName,
      outputBytes: file.outputBytes,
      outputWidth: file.outputWidth || null,
      outputHeight: file.outputHeight || null
    }))
  };
}

function normalizeSettings(body) {
  const mode = ["percentage", "fit", "longest"].includes(body.resizeMode) ? body.resizeMode : "percentage";
  const examUpload = ["true", "1", true, 1].includes(body.examUpload);

  return {
    mode,
    percentage: clampInteger(body.percentage, 50, 1, 1000),
    maxWidth: clampInteger(body.maxWidth, 1200, 1, 100000),
    maxHeight: clampInteger(body.maxHeight, 1200, 1, 100000),
    longestSide: clampInteger(body.longestSide, 1200, 1, 100000),
    outputFormat: examUpload ? "jpeg" : ["keep", "jpeg", "png", "webp"].includes(body.outputFormat) ? body.outputFormat : "keep",
    quality: clampInteger(body.quality, 90, 1, 100),
    noUpscale: !["false", "0", false].includes(body.noUpscale),
    suffix: examUpload ? "" : String(body.suffix || ""),
    examUpload,
    background: /^#[0-9a-f]{6}$/i.test(String(body.background || "")) ? String(body.background) : "#ffffff"
  };
}

function clampInteger(value, fallback, min, max) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.max(min, Math.min(max, parsed));
}

export default router;
