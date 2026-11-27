import crypto from "node:crypto";

const DEFAULT_SETTINGS = {
  defaultFormat: "jpeg",
  defaultQuality: 80,
  maxZipsPerBatch: 50,
  maxTotalImages: 10000,
  retentionHours: 48,
  allowMasterZipDownload: true,
  preserveFolderStructure: true,
};

const VALID_STATUSES = new Set([
  "queued",
  "uploading",
  "processing",
  "completed",
  "completed_with_errors",
  "failed",
  "cancelled",
  "expired",
]);

let poolPromise;
const num = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
const id = (prefix) => `${prefix}_${crypto.randomUUID()}`;
const dbUrl = () => String(process.env.DATABASE_URL || process.env.POSTGRES_URL || "").replace(/\r|\n/g, "").trim();

export const status = (value, fallback = "queued") => {
  const next = String(value || fallback).toLowerCase().replace(/\s+/g, "_");
  return VALID_STATUSES.has(next) ? next : fallback;
};

async function pool() {
  if (!dbUrl()) throw new Error("Bulk Resizer production storage is not configured.");
  if (!poolPromise) {
    poolPromise = (async () => {
      const { Pool } = await import("pg");
      const url = dbUrl();
      const client = new Pool({ connectionString: url, ssl: url.includes("localhost") ? false : { rejectUnauthorized: false } });
      await client.query(`
        CREATE TABLE IF NOT EXISTS bulk_resizer_jobs (
          id TEXT PRIMARY KEY,
          website_user_id TEXT NOT NULL,
          user_name TEXT,
          user_email TEXT,
          user_ip TEXT,
          status TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          started_at TIMESTAMPTZ,
          completed_at TIMESTAMPTZ,
          total_zips INTEGER NOT NULL DEFAULT 0,
          completed_zips INTEGER NOT NULL DEFAULT 0,
          failed_zips INTEGER NOT NULL DEFAULT 0,
          total_images INTEGER NOT NULL DEFAULT 0,
          processed_images INTEGER NOT NULL DEFAULT 0,
          total_bytes BIGINT NOT NULL DEFAULT 0,
          output_bytes BIGINT NOT NULL DEFAULT 0,
          processing_time_ms BIGINT NOT NULL DEFAULT 0,
          settings JSONB NOT NULL DEFAULT '{}'::jsonb,
          error TEXT
        );
        ALTER TABLE bulk_resizer_jobs ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

        CREATE TABLE IF NOT EXISTS bulk_resizer_archives (
          id TEXT PRIMARY KEY,
          job_id TEXT NOT NULL REFERENCES bulk_resizer_jobs(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          input_bytes BIGINT NOT NULL DEFAULT 0,
          output_bytes BIGINT NOT NULL DEFAULT 0,
          image_count INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'uploading',
          error TEXT,
          input_complete BOOLEAN NOT NULL DEFAULT FALSE,
          output_complete BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS bulk_resizer_archive_chunks (
          archive_id TEXT NOT NULL REFERENCES bulk_resizer_archives(id) ON DELETE CASCADE,
          kind TEXT NOT NULL CHECK (kind IN ('input','output')),
          part INTEGER NOT NULL,
          data BYTEA NOT NULL,
          PRIMARY KEY (archive_id, kind, part)
        );
        CREATE TABLE IF NOT EXISTS bulk_resizer_settings (
          id TEXT PRIMARY KEY,
          data JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS bulk_resizer_jobs_created_idx ON bulk_resizer_jobs(created_at DESC);
        CREATE INDEX IF NOT EXISTS bulk_resizer_archives_job_idx ON bulk_resizer_archives(job_id);
      `);
      return client;
    })();
  }
  return poolPromise;
}

function archive(row) {
  if (!row) return null;
  return {
    id: row.id,
    jobId: row.job_id,
    name: row.name,
    inputBytes: num(row.input_bytes),
    outputBytes: num(row.output_bytes),
    size: num(row.input_bytes),
    imageCount: num(row.image_count),
    status: row.status,
    error: row.error || null,
    inputComplete: Boolean(row.input_complete),
    outputComplete: Boolean(row.output_complete),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    downloadPath: row.output_complete ? `/api/admin/bulk-resizer/archives/${row.id}/download` : null,
  };
}

function job(row, zips = []) {
  if (!row) return null;
  return {
    id: row.id,
    date: row.created_at,
    createdAt: row.created_at,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    updatedAt: row.updated_at || row.created_at,
    websiteUserId: row.website_user_id,
    user: row.user_name || "Website user",
    userEmail: row.user_email || "",
    userIp: row.user_ip || "",
    status: row.status,
    totalZips: num(row.total_zips),
    completedZips: num(row.completed_zips),
    failedZips: num(row.failed_zips),
    totalImages: num(row.total_images),
    processedImages: num(row.processed_images),
    totalBytes: num(row.total_bytes),
    outputBytes: num(row.output_bytes),
    processingTimeMs: num(row.processing_time_ms),
    settings: row.settings || {},
    error: row.error || null,
    zips,
  };
}

async function jobWithArchives(client, row) {
  if (!row) return null;
  const result = await client.query("SELECT * FROM bulk_resizer_archives WHERE job_id = $1 ORDER BY created_at", [row.id]);
  return job(row, result.rows.map(archive));
}

export async function reconcileStaleBulkResizerJobsAndArchives(customClient) {
  const client = customClient || (await pool());
  try {
    // 1. Inactive uploading jobs > 15m -> expired
    await client.query(`
      UPDATE bulk_resizer_jobs
      SET status = 'expired',
          error = COALESCE(error, 'Upload session expired or was abandoned by client.'),
          updated_at = NOW()
      WHERE status = 'uploading'
        AND created_at < NOW() - INTERVAL '15 minutes'
        AND (updated_at IS NULL OR updated_at < NOW() - INTERVAL '15 minutes')
    `);

    // 2. Inactive processing jobs > 30m -> failed
    await client.query(`
      UPDATE bulk_resizer_jobs
      SET status = 'failed',
          error = COALESCE(error, 'Processing timed out or connection was lost.'),
          updated_at = NOW()
      WHERE status = 'processing'
        AND (updated_at IS NULL OR updated_at < NOW() - INTERVAL '30 minutes')
    `);

    // 3. Output complete archives -> completed
    await client.query(`
      UPDATE bulk_resizer_archives
      SET status = 'completed',
          updated_at = NOW()
      WHERE status IN ('uploading', 'processing')
        AND output_complete = TRUE
    `);

    // 4. Archives of completed jobs -> completed
    await client.query(`
      UPDATE bulk_resizer_archives a
      SET status = 'completed',
          updated_at = NOW()
      FROM bulk_resizer_jobs j
      WHERE a.job_id = j.id
        AND a.status IN ('uploading', 'processing')
        AND j.status = 'completed'
    `);

    // 5. Archives of terminated jobs -> match parent
    await client.query(`
      UPDATE bulk_resizer_archives a
      SET status = CASE
            WHEN j.status IN ('failed', 'cancelled', 'expired') THEN j.status
            ELSE 'expired'
          END,
          error = COALESCE(a.error, 'Archive processing was not completed before job ended.'),
          updated_at = NOW()
      FROM bulk_resizer_jobs j
      WHERE a.job_id = j.id
        AND a.status IN ('uploading', 'processing')
        AND a.output_complete = FALSE
        AND (
          j.status IN ('completed_with_errors', 'failed', 'cancelled', 'expired')
          OR (a.created_at < NOW() - INTERVAL '15 minutes' AND (a.updated_at IS NULL OR a.updated_at < NOW() - INTERVAL '15 minutes'))
        )
    `);

    // 6. Remaining orphan uploading archives > 15m -> expired
    await client.query(`
      UPDATE bulk_resizer_archives
      SET status = 'expired',
          error = COALESCE(error, 'Upload was interrupted or abandoned.'),
          updated_at = NOW()
      WHERE status = 'uploading'
        AND created_at < NOW() - INTERVAL '15 minutes'
        AND (updated_at IS NULL OR updated_at < NOW() - INTERVAL '15 minutes')
    `);
  } catch (err) {
    console.warn("Bulk Resizer stale job reconciliation notice:", err?.message || err);
  }
}

export async function getBulkResizerSettings() {
  const client = await pool();
  const result = await client.query("SELECT data FROM bulk_resizer_settings WHERE id = 'live'");
  return { ...DEFAULT_SETTINGS, ...(result.rows[0]?.data || {}) };
}

export async function updateBulkResizerSettings(settings) {
  const client = await pool();
  const next = { ...(await getBulkResizerSettings()), ...settings };
  await client.query("INSERT INTO bulk_resizer_settings (id,data) VALUES ('live',$1) ON CONFLICT (id) DO UPDATE SET data=EXCLUDED.data, updated_at=NOW()", [next]);
  return next;
}

export async function createBulkResizerJob(payload) {
  const client = await pool();
  const result = await client.query(
    "INSERT INTO bulk_resizer_jobs (id,website_user_id,user_name,user_email,user_ip,status,total_zips,total_images,total_bytes,settings,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW()) RETURNING *",
    [id("brjob"), payload.websiteUserId, payload.user || "Website user", payload.userEmail || "", payload.userIp || "", status(payload.status, "uploading"), num(payload.totalZips), num(payload.totalImages), num(payload.totalBytes), payload.settings || {}]
  );
  return jobWithArchives(client, result.rows[0]);
}

export async function getBulkResizerJob(jobId) {
  const client = await pool();
  await reconcileStaleBulkResizerJobsAndArchives(client);
  const result = await client.query("SELECT * FROM bulk_resizer_jobs WHERE id=$1", [jobId]);
  return jobWithArchives(client, result.rows[0]);
}

export async function updateBulkResizerJob(jobId, patch) {
  const client = await pool();
  const fields = {
    status: "status",
    startedAt: "started_at",
    completedAt: "completed_at",
    totalZips: "total_zips",
    completedZips: "completed_zips",
    failedZips: "failed_zips",
    totalImages: "total_images",
    processedImages: "processed_images",
    totalBytes: "total_bytes",
    outputBytes: "output_bytes",
    processingTimeMs: "processing_time_ms",
    error: "error",
  };
  const numeric = new Set(["totalZips", "completedZips", "failedZips", "totalImages", "processedImages", "totalBytes", "outputBytes", "processingTimeMs"]);
  const list = Object.keys(fields).filter((key) => Object.hasOwn(patch, key));

  if (list.length > 0) {
    const values = list.map((key) => (key === "status" ? status(patch[key]) : numeric.has(key) ? num(patch[key]) : patch[key]));
    const set = list.map((key, index) => `${fields[key]}=$${index + 1}`).join(", ");
    values.push(jobId);
    await client.query(`UPDATE bulk_resizer_jobs SET ${set}, updated_at=NOW() WHERE id=$${values.length}`, values);
  }

  // If patch includes child archives array, synchronize child archive records
  if (Array.isArray(patch.archives) && patch.archives.length > 0) {
    for (const item of patch.archives) {
      if (item.remoteArchiveId) {
        await client.query(
          `UPDATE bulk_resizer_archives
           SET status = $1,
               output_bytes = $2,
               image_count = COALESCE(NULLIF($3, 0), image_count),
               error = $4,
               updated_at = NOW()
           WHERE id = $5 AND job_id = $6`,
          [status(item.status), num(item.outputBytes), num(item.imageCount), item.error || null, item.remoteArchiveId, jobId]
        );
      } else if (item.name) {
        await client.query(
          `UPDATE bulk_resizer_archives
           SET status = $1,
               output_bytes = $2,
               image_count = COALESCE(NULLIF($3, 0), image_count),
               error = $4,
               updated_at = NOW()
           WHERE name = $5 AND job_id = $6`,
          [status(item.status), num(item.outputBytes), num(item.imageCount), item.error || null, item.name, jobId]
        );
      }
    }
  }

  return getBulkResizerJob(jobId);
}

export async function createBulkResizerArchive(jobId, payload) {
  const client = await pool();
  const result = await client.query(
    "INSERT INTO bulk_resizer_archives (id,job_id,name,input_bytes,image_count,status,error,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,NOW(),NOW()) RETURNING *",
    [id("brzip"), jobId, String(payload.name || "archive.zip").slice(0, 255), num(payload.inputBytes || payload.size), num(payload.imageCount), status(payload.status, "uploading"), payload.error || null]
  );
  return archive(result.rows[0]);
}

export async function getBulkResizerArchive(archiveId) {
  const client = await pool();
  const result = await client.query("SELECT * FROM bulk_resizer_archives WHERE id=$1", [archiveId]);
  return archive(result.rows[0]);
}

export async function updateBulkResizerArchive(archiveId, patch) {
  const client = await pool();
  const fields = { status: "status", error: "error", imageCount: "image_count", inputBytes: "input_bytes", outputBytes: "output_bytes" };
  const numeric = new Set(["imageCount", "inputBytes", "outputBytes"]);
  const list = Object.keys(fields).filter((key) => Object.hasOwn(patch, key));
  if (!list.length) return getBulkResizerArchive(archiveId);
  const values = list.map((key) => (key === "status" ? status(patch[key]) : numeric.has(key) ? num(patch[key]) : patch[key]));
  const set = list.map((key, index) => `${fields[key]}=$${index + 1}`).join(", ");
  values.push(archiveId);
  const result = await client.query(`UPDATE bulk_resizer_archives SET ${set}, updated_at=NOW() WHERE id=$${values.length} RETURNING *`, values);
  return archive(result.rows[0]);
}

export async function saveBulkResizerArchiveChunk(archiveId, kind, part, data) {
  if (!Buffer.isBuffer(data) || data.length > 1024 * 1024) throw new Error("Invalid archive chunk.");
  const client = await pool();
  await client.query("INSERT INTO bulk_resizer_archive_chunks (archive_id,kind,part,data) VALUES ($1,$2,$3,$4) ON CONFLICT (archive_id,kind,part) DO UPDATE SET data=EXCLUDED.data", [archiveId, kind, num(part), data]);
  await client.query("UPDATE bulk_resizer_archives SET updated_at=NOW() WHERE id=$1", [archiveId]);
}

export async function finalizeBulkResizerArchive(archiveId, kind, bytes) {
  const client = await pool();
  const field = kind === "output" ? "output" : "input";
  const result = await client.query(
    `UPDATE bulk_resizer_archives SET ${field}_bytes=$1, ${field}_complete=TRUE, status=$2, updated_at=NOW() WHERE id=$3 RETURNING *`,
    [num(bytes), field === "output" ? "completed" : "processing", archiveId]
  );
  return archive(result.rows[0]);
}

export async function getBulkResizerArchiveContent(archiveId, kind = "output") {
  const current = await getBulkResizerArchive(archiveId);
  if (!current || (kind === "output" && !current.outputComplete)) return null;
  const client = await pool();
  const result = await client.query("SELECT data FROM bulk_resizer_archive_chunks WHERE archive_id=$1 AND kind=$2 ORDER BY part", [archiveId, kind]);
  return { archive: current, data: Buffer.concat(result.rows.map((row) => row.data)) };
}

export async function getBulkResizerJobs(params = {}) {
  const client = await pool();
  await reconcileStaleBulkResizerJobsAndArchives(client);

  const limit = Math.min(200, Math.max(1, num(params.limit, 50)));
  const page = Math.max(1, num(params.page, 1));
  const values = [];
  const clauses = [];

  if (params.status && params.status !== "all") {
    values.push(status(params.status));
    clauses.push(`status=$${values.length}`);
  }
  if (params.search) {
    values.push(`%${String(params.search).toLowerCase()}%`);
    clauses.push(`(LOWER(id) LIKE $${values.length} OR LOWER(user_email) LIKE $${values.length} OR EXISTS (SELECT 1 FROM bulk_resizer_archives a WHERE a.job_id=bulk_resizer_jobs.id AND LOWER(a.name) LIKE $${values.length}))`);
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const count = await client.query(`SELECT COUNT(*)::int AS count FROM bulk_resizer_jobs ${where}`, values);
  
  const queryValues = [...values, limit, (page - 1) * limit];

  const result = await client.query(
    `SELECT * FROM bulk_resizer_jobs ${where} ORDER BY created_at DESC LIMIT $${queryValues.length - 1} OFFSET $${queryValues.length}`,
    queryValues
  );

  const jobIds = result.rows.map((r) => r.id);
  const archivesByJob = new Map();
  if (jobIds.length > 0) {
    const archivesResult = await client.query(
      "SELECT * FROM bulk_resizer_archives WHERE job_id = ANY($1::text[]) ORDER BY created_at",
      [jobIds]
    );
    for (const archRow of archivesResult.rows) {
      if (!archivesByJob.has(archRow.job_id)) archivesByJob.set(archRow.job_id, []);
      archivesByJob.get(archRow.job_id).push(archive(archRow));
    }
  }

  const jobs = result.rows.map((row) => job(row, archivesByJob.get(row.id) || []));
  const total = num(count.rows[0]?.count);
  return { jobs, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

export async function getBulkResizerZips(params = {}) {
  const client = await pool();
  await reconcileStaleBulkResizerJobsAndArchives(client);

  const limit = Math.min(200, Math.max(1, num(params.limit, 50)));
  const page = Math.max(1, num(params.page, 1));
  const values = [];
  const clauses = [];

  if (params.status && params.status !== "all") {
    values.push(status(params.status));
    clauses.push(`a.status=$${values.length}`);
  }
  if (params.search) {
    values.push(`%${String(params.search).toLowerCase()}%`);
    clauses.push(`(LOWER(a.name) LIKE $${values.length} OR LOWER(a.job_id) LIKE $${values.length})`);
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const count = await client.query(`SELECT COUNT(*)::int AS count FROM bulk_resizer_archives a ${where}`, values);
  
  const queryValues = [...values, limit, (page - 1) * limit];

  const result = await client.query(
    `SELECT a.*, j.created_at AS job_date, j.user_email
     FROM bulk_resizer_archives a
     LEFT JOIN bulk_resizer_jobs j ON j.id=a.job_id
     ${where}
     ORDER BY a.created_at DESC
     LIMIT $${queryValues.length - 1} OFFSET $${queryValues.length}`,
    queryValues
  );
  const total = num(count.rows[0]?.count);
  return {
    zips: result.rows.map((row) => ({ ...archive(row), jobDate: row.job_date, userEmail: row.user_email })),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getBulkResizerStats() {
  const client = await pool();
  await reconcileStaleBulkResizerJobsAndArchives(client);

  const result = await client.query(`
    SELECT
      COALESCE(SUM(total_zips),0)::bigint AS zips,
      COALESCE(SUM(processed_images),0)::bigint AS images,
      COALESCE(SUM(total_bytes),0)::bigint AS input_bytes,
      COALESCE(SUM(output_bytes),0)::bigint AS output_bytes,
      COALESCE(AVG(processing_time_ms),0)::bigint AS avg_time,
      COUNT(*) FILTER (WHERE status IN ('queued','uploading','processing'))::int AS active,
      COUNT(*) FILTER (WHERE status IN ('completed','completed_with_errors'))::int AS completed,
      COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
      COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled,
      COUNT(*) FILTER (WHERE status = 'expired')::int AS expired
    FROM bulk_resizer_jobs
  `);
  const stored = await client.query(
    "SELECT COALESCE(SUM(CASE WHEN input_complete THEN input_bytes ELSE 0 END + CASE WHEN output_complete THEN output_bytes ELSE 0 END),0)::bigint AS bytes FROM bulk_resizer_archives"
  );
  const daily = await client.query(`
    SELECT
      TO_CHAR(day,'YYYY-MM-DD') AS date,
      COALESCE(SUM(total_zips),0)::int AS zips,
      COALESCE(SUM(processed_images),0)::int AS images,
      COUNT(j.id)::int AS jobs
    FROM generate_series(CURRENT_DATE - INTERVAL '6 days',CURRENT_DATE,'1 day') day
    LEFT JOIN bulk_resizer_jobs j ON j.created_at >= day AND j.created_at < day + INTERVAL '1 day'
    GROUP BY day
    ORDER BY day
  `);
  const item = result.rows[0] || {};
  const recent = await getBulkResizerJobs({ limit: 8 });
  return {
    totalZips: num(item.zips),
    totalImages: num(item.images),
    activeJobs: num(item.active),
    completedJobs: num(item.completed),
    failedJobs: num(item.failed),
    cancelledJobs: num(item.cancelled),
    expiredJobs: num(item.expired),
    totalBytes: num(item.input_bytes),
    totalOutputBytes: num(item.output_bytes),
    storageBytes: num(stored.rows[0]?.bytes),
    avgTimePerJob: num(item.avg_time),
    recentJobs: recent.jobs,
    dailyHistory: daily.rows.map((row) => ({
      date: row.date,
      zips: num(row.zips),
      images: num(row.images),
      jobs: num(row.jobs),
    })),
  };
}

export async function deleteBulkResizerJob(jobId) {
  const client = await pool();
  await client.query("DELETE FROM bulk_resizer_jobs WHERE id=$1", [jobId]);
  return { success: true };
}

export async function retryBulkResizerJob() {
  throw new Error("Browser-processed jobs cannot be retried by the admin console.");
}

export async function purgeBulkResizerStorage() {
  const client = await pool();
  const settings = await getBulkResizerSettings();
  const result = await client.query("DELETE FROM bulk_resizer_jobs WHERE created_at < NOW() - ($1::text || ' hours')::interval", [
    num(settings.retentionHours, 48),
  ]);
  return { success: true, purgedCount: result.rowCount || 0 };
}

export async function recordBulkResizerJob(payload) {
  return createBulkResizerJob(payload);
}
