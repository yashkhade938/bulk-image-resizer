import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

// Load environment variables automatically for local development
if (!process.env.VERCEL) {
  try {
    if (typeof process.loadEnvFile === "function") {
      if (fs.existsSync(".env.local")) {
        process.loadEnvFile(".env.local");
      } else if (fs.existsSync(".env")) {
        process.loadEnvFile(".env");
      }
    }
  } catch (_err) {}
}

import { config } from "./config.js";
import jobsRouter from "./routes/jobs.js";
import authRouter from "./routes/auth.js";
import adminRouter from "./routes/admin.js";
import bulkResizerRouter from "./routes/bulk-resizer.js";
import aiAgentRouter from "./routes/ai-agent.js";
import { ensureDir } from "./utils/fs.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "../../");

const app = express();
app.set("trust proxy", 1);

try {
  await Promise.all([
    ensureDir(config.jobsDir),
    ensureDir(config.uploadsDir),
    ensureDir(config.processedDir),
    ensureDir(config.archivesDir)
  ]);
} catch (_e) {}

app.use(
  cors({
    origin(origin, callback) {
      callback(null, true);
    },
    credentials: true
  })
);

app.use(cookieParser());
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

// /api responses are never cacheable. Authenticated payloads (/api/auth/me,
// /api/admin/users, ...) must never be replayed to a different session by the
// browser HTTP cache, a service worker, a proxy or the CDN.
app.use("/api", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.setHeader("Vary", "Authorization, Cookie");
  next();
});

// Mount routers under both /api and / to handle Vercel serverless rewrites seamlessly
app.use("/api", jobsRouter);
app.use("/api", authRouter);
app.use("/api", adminRouter);
app.use("/api", bulkResizerRouter);
app.use("/api", aiAgentRouter);

app.use("/", jobsRouter);
app.use("/", authRouter);
app.use("/", adminRouter);
app.use("/", bulkResizerRouter);
app.use("/", aiAgentRouter);

// Static file serving with clean URLs (.html extension resolution)
app.use(express.static(rootDir, { extensions: ["html", "htm"] }));

app.get("/", (_req, res) => {
  res.sendFile(path.join(rootDir, "index.html"));
});

app.get("/workspace", (_req, res) => {
  res.sendFile(path.join(rootDir, "workspace.html"));
});

app.get("/photo-matcher", (_req, res) => {
  res.sendFile(path.join(rootDir, "photo-matcher.html"));
});

app.get(["/bulk-resizer", "/bulk-resizer-2", "/bulk-resizer-2.0"], (_req, res) => {
  res.sendFile(path.join(rootDir, "bulk-resizer.html"));
});

app.get("/features", (_req, res) => {
  res.sendFile(path.join(rootDir, "features.html"));
});

app.get("/faq", (_req, res) => {
  res.sendFile(path.join(rootDir, "faq.html"));
});

app.get("/get-started", (_req, res) => {
  res.sendFile(path.join(rootDir, "get-started.html"));
});

app.get("/about-us", (_req, res) => {
  res.sendFile(path.join(rootDir, "about-us.html"));
});

app.get("/privacy-policy", (_req, res) => {
  res.sendFile(path.join(rootDir, "privacy-policy.html"));
});

app.get("/login", (_req, res) => {
  res.sendFile(path.join(rootDir, "login.html"));
});

app.get("/forgot-password", (_req, res) => {
  res.sendFile(path.join(rootDir, "forgot-password.html"));
});

app.get("/reset-password", (_req, res) => {
  res.sendFile(path.join(rootDir, "reset-password.html"));
});

app.get("/signup", (_req, res) => {
  res.sendFile(path.join(rootDir, "signup.html"));
});

app.get("/profile", (_req, res) => {
  res.sendFile(path.join(rootDir, "profile.html"));
});

app.get("/admin", (_req, res) => {
  res.sendFile(path.join(rootDir, "admin/index.html"));
});

app.get("/admin/login", (_req, res) => {
  res.sendFile(path.join(rootDir, "admin/index.html"));
});

app.get("/admin/dashboard", (_req, res) => {
  res.sendFile(path.join(rootDir, "admin/dashboard.html"));
});

app.get(["/admin/bulk-resizer", "/admin/bulk-resizer-2", "/admin/bulk-resizer-2.0"], (_req, res) => {
  res.sendFile(path.join(rootDir, "admin/bulk-resizer.html"));
});

app.use((error, _req, res, _next) => {
  console.error("Express Error Handler:", error);
  const isMulterError = error?.name === "MulterError";
  const statusCode = isMulterError ? 400 : error.statusCode || 500;

  res.status(statusCode).json({
    error: error.message || "Something went wrong in the backend."
  });
});

export default app;

if (process.env.NODE_ENV !== "test" && !process.env.VERCEL && !process.env.TEST_MODE) {
  app.listen(config.port, config.host, () => {
    console.log(`YK Photo Resize backend listening on http://${config.host}:${config.port}`);
  });
}
