import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import archiver from "archiver";
import { buildOutputName, resolveOutputFormat, resolveResizeOptions } from "../utils/resize.js";
import { buildJobPaths, getJob, summarizeFiles, updateJob } from "./job-store.js";

const activeJobs = new Map();

export function isJobActive(jobId) {
  return activeJobs.has(jobId);
}

export function startJob(jobId) {
  if (activeJobs.has(jobId)) {
    return activeJobs.get(jobId);
  }

  const run = processJob(jobId)
    .catch(async (error) => {
      console.error(`Job ${jobId} crashed`, error);
      const current = await getJob(jobId);
      if (current) {
        await updateJob(jobId, {
          ...current,
          status: "failed",
          completedAt: new Date().toISOString(),
          progress: {
            completed: current.progress?.completed || 0,
            total: current.progress?.total || current.files.length,
            label: "Batch failed"
          }
        });
      }
    })
    .finally(() => {
      activeJobs.delete(jobId);
    });

  activeJobs.set(jobId, run);
  return run;
}

async function processJob(jobId) {
  const job = await getJob(jobId);
  if (!job) {
    throw new Error(`Job ${jobId} was not found.`);
  }

  const paths = buildJobPaths(jobId);
  let files = job.files.map((file) => ({ ...file, status: "queued", error: null, outputName: null, outputBytes: 0 }));

  await updateJob(jobId, {
    ...job,
    status: "processing",
    startedAt: new Date().toISOString(),
    files,
    counts: summarizeFiles(files),
    progress: {
      completed: 0,
      total: files.length,
      label: "Processing images"
    },
    archive: null
  });

  const CONCURRENCY = 4;
  let completedCount = 0;
  let lastProgressSave = Date.now();

  async function processItem(index) {
    const file = files[index];
    if (!file) return;

    try {
      const result = await processSingleFile(file, job.settings, paths.processedDir);
      files[index] = {
        ...file,
        status: "done",
        outputPath: result.outputPath,
        outputName: result.outputName,
        outputBytes: result.outputBytes,
        outputWidth: result.outputWidth,
        outputHeight: result.outputHeight
      };
    } catch (error) {
      files[index] = {
        ...file,
        status: "error",
        error: error.message
      };
    }
    completedCount += 1;

    const now = Date.now();
    if (now - lastProgressSave > 400 || completedCount % 20 === 0 || completedCount === files.length) {
      lastProgressSave = now;
      await updateJob(jobId, (current) => ({
        ...current,
        files,
        counts: summarizeFiles(files),
        progress: {
          completed: completedCount,
          total: files.length,
          percentage: Math.round((completedCount / files.length) * 100),
          label: `Processing images (${completedCount} of ${files.length})`
        }
      })).catch(() => {});
    }
  }

  let queuePointer = 0;
  async function runWorker() {
    while (queuePointer < files.length) {
      const idx = queuePointer++;
      await processItem(idx);
    }
  }

  const pool = [];
  for (let i = 0; i < Math.min(CONCURRENCY, files.length); i += 1) {
    pool.push(runWorker());
  }
  await Promise.all(pool);

  const successfulFiles = files.filter((file) => file.status === "done");
  if (!successfulFiles.length) {
    await updateJob(jobId, (current) => ({
      ...current,
      status: "failed",
      completedAt: new Date().toISOString(),
      files,
      counts: summarizeFiles(files),
      progress: {
        completed: files.length,
        total: files.length,
        label: "No files were completed"
      }
    }));
    return;
  }

  const duplicateName = findDuplicateOutputName(successfulFiles);
  if (duplicateName) {
    throw new Error(`Duplicate output filename "${duplicateName}". Rename the source images so every exam upload filename is unique.`);
  }

  await createArchive(successfulFiles, paths.archivePath);
  const archiveStats = await fsPromises.stat(paths.archivePath);
  const counts = summarizeFiles(files);

  await updateJob(jobId, (current) => ({
    ...current,
    status: counts.failed ? "completed_with_errors" : "completed",
    completedAt: new Date().toISOString(),
    files,
    counts,
    progress: {
      completed: files.length,
      total: files.length,
      percentage: 100,
      label: "Batch ready"
    },
    archive: {
      path: paths.archivePath,
      fileName: `${job.settings.examUpload ? "exam-photos" : "yk-photo-resize"}-${jobId}.zip`,
      size: archiveStats.size
    }
  }));
}

async function processSingleFile(file, settings, processedDir) {
  const inspect = sharp(file.inputPath, { failOn: "warning" }).rotate();
  const metadata = await inspect.metadata();
  const outputFormat = resolveOutputFormat(settings.outputFormat, metadata.format);
  const outputName = buildOutputName(file.originalName, settings.suffix, outputFormat);
  const outputPath = path.join(processedDir, outputName);
  const resizeOptions = resolveResizeOptions(metadata, settings);
  const sourceFormat = resolveOutputFormat("keep", metadata.format);
  const shouldPassthrough = !resizeOptions && sourceFormat === outputFormat;

  if (shouldPassthrough) {
    await fsPromises.copyFile(file.inputPath, outputPath);
    const fileStats = await fsPromises.stat(outputPath);
    return {
      outputName,
      outputPath,
      outputBytes: fileStats.size,
      outputWidth: metadata.width || null,
      outputHeight: metadata.height || null
    };
  }

  let pipeline = sharp(file.inputPath, { failOn: "warning" }).rotate();

  if (resizeOptions) {
    pipeline = pipeline.resize(resizeOptions);
  }

  if (outputFormat === "jpeg") {
    pipeline = pipeline.flatten({ background: settings.background }).jpeg({
      quality: settings.quality,
      mozjpeg: true
    });
  } else if (outputFormat === "png") {
    pipeline = pipeline.png();
  } else {
    pipeline = pipeline.webp({ quality: settings.quality });
  }

  const info = await pipeline.toFile(outputPath);

  return {
    outputName,
    outputPath,
    outputBytes: info.size,
    outputWidth: info.width || metadata.width || null,
    outputHeight: info.height || metadata.height || null
  };
}

async function createArchive(files, archivePath) {
  await fsPromises.mkdir(path.dirname(archivePath), { recursive: true });

  await new Promise((resolve, reject) => {
    const output = fs.createWriteStream(archivePath);
    const archive = archiver("zip", {
      forceLocalTime: true,
      forceZip64: false,
      zlib: { level: 6 }
    });

    output.on("close", resolve);
    output.on("error", reject);
    archive.on("error", reject);

    archive.pipe(output);

    for (const file of files) {
      archive.file(file.outputPath, { name: file.outputName });
    }

    archive.finalize();
  });
}

function findDuplicateOutputName(files) {
  const names = new Set();
  for (const file of files) {
    const name = String(file.outputName || "").toLocaleLowerCase();
    if (names.has(name)) {
      return file.outputName;
    }
    names.add(name);
  }
  return "";
}
