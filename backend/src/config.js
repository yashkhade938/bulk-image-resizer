import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const isVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
const defaultStorageDir = isVercel ? path.join("/tmp", "storage") : path.resolve(rootDir, "storage");
const storageDir = path.resolve(process.env.STORAGE_DIR || defaultStorageDir);

function parseOrigins(value) {
  return (value || "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export const config = {
  host: process.env.HOST || "0.0.0.0",
  port: Number(process.env.PORT) || 4000,
  rootDir,
  storageDir,
  jobsDir: path.join(storageDir, "jobs"),
  uploadsDir: path.join(storageDir, "uploads"),
  processedDir: path.join(storageDir, "processed"),
  archivesDir: path.join(storageDir, "archives"),
  allowedOrigins: parseOrigins(process.env.CORS_ORIGIN || "http://127.0.0.1:8000,http://localhost:8000")
};
