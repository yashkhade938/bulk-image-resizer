import path from "node:path";
import { config } from "../config.js";
import { ensureDir, readJson, removeDir, writeJson } from "../utils/fs.js";

export function buildJobPaths(jobId) {
  return {
    metadataPath: path.join(config.jobsDir, `${jobId}.json`),
    uploadsDir: path.join(config.uploadsDir, jobId),
    processedDir: path.join(config.processedDir, jobId),
    archivePath: path.join(config.archivesDir, `${jobId}.zip`)
  };
}

export function summarizeFiles(files) {
  return files.reduce(
    (summary, file) => {
      summary.total += 1;
      if (file.status === "done") {
        summary.completed += 1;
      }
      if (file.status === "error") {
        summary.failed += 1;
      }
      return summary;
    },
    { total: 0, completed: 0, failed: 0 }
  );
}

export async function createJobRecord(job) {
  const paths = buildJobPaths(job.id);
  await Promise.all([ensureDir(paths.uploadsDir), ensureDir(paths.processedDir), ensureDir(path.dirname(paths.archivePath))]);
  await writeJson(paths.metadataPath, job);
  return job;
}

export async function getJob(jobId) {
  const paths = buildJobPaths(jobId);
  return readJson(paths.metadataPath, null);
}

export async function updateJob(jobId, update) {
  const current = await getJob(jobId);
  if (!current) {
    return null;
  }

  const next = typeof update === "function" ? await update(current) : { ...current, ...update };
  await writeJson(buildJobPaths(jobId).metadataPath, next);
  return next;
}

export async function deleteJob(jobId) {
  const paths = buildJobPaths(jobId);
  await Promise.all([
    removeDir(paths.uploadsDir),
    removeDir(paths.processedDir),
    removeDir(paths.archivePath),
    removeDir(paths.metadataPath)
  ]);
}
