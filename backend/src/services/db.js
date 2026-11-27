import fs from "fs/promises";
import syncFs from "fs";
import path from "path";
import crypto from "crypto";

// Load environment variables automatically for local development
if (!process.env.VERCEL) {
  try {
    if (typeof process.loadEnvFile === "function") {
      if (syncFs.existsSync(".env.local")) {
        process.loadEnvFile(".env.local");
      } else if (syncFs.existsSync(".env")) {
        process.loadEnvFile(".env");
      }
    }
  } catch (_err) {}
}

import { config } from "../config.js";
import { ensureDir } from "../utils/fs.js";

const dbDir = path.join(config.storageDir, "db");
const adminDir = path.join(config.storageDir, "admin");
// Legacy combined file (kept as backup — NOT used for reads anymore)
const USERS_FILE = path.join(dbDir, "users.json");
// Structurally separated files
const ADMIN_USERS_FILE = path.join(dbDir, "admin_users.json");
const WEBSITE_USERS_FILE = path.join(dbDir, "website_users.json");
const ADMIN_SESSIONS_FILE = path.join(dbDir, "admin_sessions.json");
const WEBSITE_SESSIONS_FILE = path.join(dbDir, "website_sessions.json");
// Legacy session file (kept for backward compat reads)
const SESSIONS_FILE = path.join(dbDir, "sessions.json");
const AUDIT_LOGS_FILE = path.join(dbDir, "audit_logs.json");
const RESET_TOKENS_FILE = path.join(dbDir, "reset_tokens.json");
const SITE_CONTROLS_FILE = path.join(adminDir, "site-controls.json");
const CONTENT_ITEMS_FILE = path.join(adminDir, "content-items.json");

function getConnectionString() {
  const raw = process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
  return String(raw).replace(/\\r\\n|\r|\n/g, "").trim();
}

const usePostgres = Boolean(getConnectionString());

let pgStatePromise = null;

try {
  await Promise.all([ensureDir(dbDir), ensureDir(adminDir)]);
} catch (_e) {}

const DEFAULT_SITE_CONTROLS = {
  maintenanceMode: false,
  uploadsEnabled: true,
  supportEnabled: true,
  enablePhotoMatcher: true,
  homepageHeadline: "Professional-Grade Batch Processing",
  homepageDescription: "The digital curator for the modern visual scholar. Experience precision resizing engineered for premium editorial standards.",
  siteTagline: "",
  announcementType: "info",
  announcementLink: "",
  announcementCta: "",
  siteMetaTitle: "YK Photo Resize | Professional-Grade Batch Processing",
  enableSearchIndexing: true,
  maxFilesPerBatch: 30000,
  maxFileSizeMB: 25,
  allowedFormats: ["jpg", "jpeg", "png", "webp"],
  targetSpeed: 140,
  enableWelcomeModal: false,
  welcomeModalTitle: "What's New in YK Photo Resize",
  welcomeModalBody: "Experience precision batch photo resizing engineered for archival standards. Try our new Photo Matcher tool for seamless document pairing.",
  welcomeModalCtaLabel: "Explore Workstation →",
  welcomeModalCtaLink: "/workspace",
  welcomeModalFrequency: "once_per_session",
  rateLimitPerMinute: 30,
  ipBlocklist: "",
  sessionInactivityTimeoutMinutes: 60,
  enableBotProtection: true,
  updatedAt: new Date().toISOString()
};

function cloneDefaultSiteControls() {
  return {
    ...DEFAULT_SITE_CONTROLS,
    updatedAt: new Date().toISOString()
  };
}

function normalizeDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

// Admin user row normalizer (includes role field)
function normalizeUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    password_hash: row.password_hash,
    role: row.role,
    status: row.status,
    created_at: normalizeDate(row.created_at),
    updated_at: normalizeDate(row.updated_at),
    last_login: normalizeDate(row.last_login)
  };
}

// Website user row normalizer (no role field — separate system)
function normalizeWebsiteUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    password_hash: row.password_hash,
    status: row.status || "active",
    created_at: normalizeDate(row.created_at),
    updated_at: normalizeDate(row.updated_at),
    last_login_at: normalizeDate(row.last_login_at)
  };
}

function normalizeSessionRow(row) {
  if (!row) return null;
  return {
    session_id: row.session_id,
    user_id: row.user_id,
    session_type: row.session_type || "admin",
    created_at: normalizeDate(row.created_at),
    expires_at: normalizeDate(row.expires_at),
    ip_address: row.ip_address || ""
  };
}

function normalizeAuditRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    actor_user_id: row.actor_user_id,
    actor_email: row.actor_email,
    action: row.action,
    target_user_id: row.target_user_id,
    metadata: row.metadata || {},
    timestamp: normalizeDate(row.timestamp)
  };
}

function normalizeResetTokenRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    user_id: row.user_id,
    token_hash: row.token_hash,
    expires_at: normalizeDate(row.expires_at),
    used: Boolean(row.used)
  };
}

function normalizeContentItemRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    type: row.type,
    targetPath: row.target_path,
    status: row.status,
    textContent: row.text_content || "",
    externalUrl: row.external_url || "",
    createdAt: normalizeDate(row.created_at),
    updatedAt: normalizeDate(row.updated_at),
    createdBy: row.created_by || "",
    updatedBy: row.updated_by || ""
  };
}

async function readJson(filePath, defaultValue = []) {
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    return JSON.parse(raw);
  } catch (_error) {
    return defaultValue;
  }
}

async function writeJson(filePath, data) {
  await ensureDir(path.dirname(filePath));
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf-8");
}

async function readSeedJson(relativePath, defaultValue = []) {
  try {
    const seedPath = path.join(config.rootDir, relativePath);
    const raw = await fs.readFile(seedPath, "utf-8");
    return JSON.parse(raw);
  } catch (_error) {
    return defaultValue;
  }
}

async function getPgState() {
  if (!usePostgres) {
    return null;
  }

  if (!pgStatePromise) {
    pgStatePromise = initPostgres();
  }

  return pgStatePromise;
}

async function initPostgres() {
  const { Pool } = await import("pg");
  const connectionString = getConnectionString();
  const pool = new Pool({
    connectionString,
    ssl: connectionString && connectionString.includes("localhost") ? false : { rejectUnauthorized: false }
  });

  // === ADMIN SYSTEM TABLES ===
  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_login TIMESTAMPTZ
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_sessions (
      session_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
      session_type TEXT NOT NULL DEFAULT 'admin',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL,
      ip_address TEXT
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id TEXT PRIMARY KEY,
      actor_user_id TEXT,
      actor_email TEXT,
      action TEXT NOT NULL,
      target_user_id TEXT,
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      used BOOLEAN NOT NULL DEFAULT FALSE
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_site_controls (
      id TEXT PRIMARY KEY,
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_content_items (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      type TEXT NOT NULL,
      target_path TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      text_content TEXT,
      external_url TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_by TEXT,
      updated_by TEXT
    );
  `);

  // === WEBSITE SYSTEM TABLES (structurally separate from admin) ===
  await pool.query(`
    CREATE TABLE IF NOT EXISTS website_users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_login_at TIMESTAMPTZ
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS website_sessions (
      session_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES website_users(id) ON DELETE CASCADE,
      session_type TEXT NOT NULL DEFAULT 'website',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL,
      ip_address TEXT
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS website_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES website_users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      used BOOLEAN NOT NULL DEFAULT FALSE
    );
  `);

  await bootstrapPostgres(pool);
  return { pool };
}

async function bootstrapPostgres(pool) {
  const { default: bcrypt } = await import("bcryptjs");

  const configuredAdminEmail = String(process.env.ADMIN_USERNAME || process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const configuredAdminPassword = String(process.env.ADMIN_PASSWORD || "");
  const adminEmails = configuredAdminEmail ? [configuredAdminEmail] : [];
  for (const email of adminEmails) {
    const normalized = email.toLowerCase().trim();
    const { rows } = await pool.query("SELECT * FROM admin_users WHERE LOWER(email) = $1 LIMIT 1", [normalized]);
    if (rows.length === 0) {
      if (!configuredAdminPassword) continue;
      const hash = await bcrypt.hash(configuredAdminPassword, 10);
      const id = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      await pool.query(
        `INSERT INTO admin_users (id, name, email, password_hash, role, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, 'super_admin', 'active', NOW(), NOW())`,
        [id, normalized.split("@")[0], normalized, hash]
      );
    } else if (rows[0].role !== "super_admin" || rows[0].status !== "active") {
      await pool.query(
        "UPDATE admin_users SET role = 'super_admin', status = 'active', updated_at = NOW() WHERE LOWER(email) = $1",
        [normalized]
      );
    }
  }

  const userCount = Number((await pool.query("SELECT COUNT(*)::int AS count FROM admin_users")).rows[0]?.count || 0);
  if (userCount === 0) {
    // Seed from admin_users.json (admins only — structurally separated)
    const seededAdmins = await readSeedJson(path.join("storage", "db", "admin_users.json"), []);
    for (const user of seededAdmins) {
      await pool.query(
        `
          INSERT INTO admin_users (id, name, email, password_hash, role, status, created_at, updated_at, last_login)
          VALUES ($1, $2, $3, $4, $5, $6, $7::timestamptz, $8::timestamptz, $9::timestamptz)
          ON CONFLICT (id) DO NOTHING
        `,
        [
          user.id,
          user.name,
          String(user.email || "").toLowerCase(),
          user.password_hash,
          user.role || "admin",
          user.status || "active",
          user.created_at || new Date().toISOString(),
          user.updated_at || new Date().toISOString(),
          user.last_login || null
        ]
      );
    }
  }

  // Seed website_users from website_users.json (structurally separate)
  const websiteUserCount = Number((await pool.query("SELECT COUNT(*)::int AS count FROM website_users")).rows[0]?.count || 0);
  if (websiteUserCount === 0) {
    const seededWebsiteUsers = await readSeedJson(path.join("storage", "db", "website_users.json"), []);
    for (const user of seededWebsiteUsers) {
      await pool.query(
        `
          INSERT INTO website_users (id, name, email, password_hash, status, created_at, updated_at, last_login_at)
          VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz, $8::timestamptz)
          ON CONFLICT (id) DO NOTHING
        `,
        [
          user.id,
          user.name,
          String(user.email || "").toLowerCase(),
          user.password_hash,
          user.status || "active",
          user.created_at || new Date().toISOString(),
          user.updated_at || new Date().toISOString(),
          user.last_login_at || null
        ]
      );
    }
  }

  const siteControlCount = Number((await pool.query("SELECT COUNT(*)::int AS count FROM admin_site_controls")).rows[0]?.count || 0);
  if (siteControlCount === 0) {
    const seededControls = await readJson(SITE_CONTROLS_FILE, cloneDefaultSiteControls());
    await pool.query(
      `
        INSERT INTO admin_site_controls (id, data, updated_at)
        VALUES ('live', $1::jsonb, NOW())
        ON CONFLICT (id) DO NOTHING
      `,
      [JSON.stringify({ ...cloneDefaultSiteControls(), ...seededControls })]
    );
  }

  const contentCount = Number((await pool.query("SELECT COUNT(*)::int AS count FROM admin_content_items")).rows[0]?.count || 0);
  if (contentCount === 0) {
    const seededItems = await readJson(CONTENT_ITEMS_FILE, []);
    for (const item of seededItems) {
      await pool.query(
        `
          INSERT INTO admin_content_items (
            id, title, type, target_path, status, text_content, external_url, created_at, updated_at, created_by, updated_by
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8::timestamptz, $9::timestamptz, $10, $11)
          ON CONFLICT (id) DO NOTHING
        `,
        [
          item.id,
          item.title,
          item.type || "page-copy",
          item.targetPath || "",
          item.status || "draft",
          item.textContent || "",
          item.externalUrl || "",
          item.createdAt || new Date().toISOString(),
          item.updatedAt || item.createdAt || new Date().toISOString(),
          item.createdBy || "",
          item.updatedBy || ""
        ]
      );
    }
  }
}

// ============================================================
// ADMIN SYSTEM — queries admin_users table / admin_users.json
// ============================================================
export async function getUsers() {
  if (usePostgres) {
    const { pool } = await getPgState();
    const { rows } = await pool.query("SELECT * FROM admin_users ORDER BY created_at DESC");
    return rows.map(normalizeUserRow);
  }
  return readJson(ADMIN_USERS_FILE, []);
}

export async function getUserById(id) {
  if (!id) return null;

  if (usePostgres) {
    const { pool } = await getPgState();
    const { rows } = await pool.query("SELECT * FROM admin_users WHERE id = $1 LIMIT 1", [id]);
    return normalizeUserRow(rows[0]);
  }

  const users = await getUsers();
  return users.find((u) => u.id === id) || null;
}

export async function getUserByEmail(email) {
  if (!email) return null;
  const normalized = String(email).trim().toLowerCase();

  if (usePostgres) {
    const { pool } = await getPgState();
    const { rows } = await pool.query("SELECT * FROM admin_users WHERE LOWER(email) = $1 LIMIT 1", [normalized]);
    return normalizeUserRow(rows[0]);
  }

  const users = await getUsers();
  return users.find((u) => String(u.email || "").toLowerCase() === normalized) || null;
}

export async function createUser(userData) {
  const newUser = {
    id: userData.id || `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    name: userData.name || String(userData.email || "").split("@")[0],
    email: String(userData.email || "").trim().toLowerCase(),
    password_hash: userData.password_hash,
    role: userData.role || "viewer",
    status: userData.status || "active",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    last_login: null
  };

  if (usePostgres) {
    const { pool } = await getPgState();
    await pool.query(
      `
        INSERT INTO admin_users (id, name, email, password_hash, role, status, created_at, updated_at, last_login)
        VALUES ($1, $2, $3, $4, $5, $6, $7::timestamptz, $8::timestamptz, $9)
      `,
      [
        newUser.id,
        newUser.name,
        newUser.email,
        newUser.password_hash,
        newUser.role,
        newUser.status,
        newUser.created_at,
        newUser.updated_at,
        newUser.last_login
      ]
    );
    return newUser;
  }

  const users = await getUsers();
  users.unshift(newUser);
  await writeJson(ADMIN_USERS_FILE, users);
  return newUser;
}

export async function updateUser(id, updates) {
  if (usePostgres) {
    const current = await getUserById(id);
    if (!current) return null;

    const next = {
      ...current,
      ...updates,
      updated_at: new Date().toISOString()
    };

    const { pool } = await getPgState();
    await pool.query(
      `
        UPDATE admin_users
        SET name = $2,
            email = $3,
            password_hash = $4,
            role = $5,
            status = $6,
            created_at = $7::timestamptz,
            updated_at = $8::timestamptz,
            last_login = $9::timestamptz
        WHERE id = $1
      `,
      [
        id,
        next.name,
        String(next.email || "").toLowerCase(),
        next.password_hash,
        next.role,
        next.status,
        next.created_at,
        next.updated_at,
        next.last_login || null
      ]
    );

    return getUserById(id);
  }

  const users = await getUsers();
  const index = users.findIndex((u) => u.id === id);
  if (index === -1) return null;

  users[index] = {
    ...users[index],
    ...updates,
    updated_at: new Date().toISOString()
  };

  await writeJson(ADMIN_USERS_FILE, users);
  return users[index];
}

export async function deleteUser(id) {
  if (usePostgres) {
    const { pool } = await getPgState();
    await pool.query("DELETE FROM admin_users WHERE id = $1", [id]);
    return true;
  }

  const users = await getUsers();
  await writeJson(ADMIN_USERS_FILE, users.filter((u) => u.id !== id));
  return true;
}

// Explicit named admin aliases (preferred going forward)
export const getAdminUsers = getUsers;
export const getAdminUserById = getUserById;
export const getAdminUserByEmail = getUserByEmail;
export const createAdminUser = createUser;
export const updateAdminUser = updateUser;
export const deleteAdminUser = deleteUser;

// ============================================================
// WEBSITE SYSTEM — queries website_users table / website_users.json
// ============================================================
export async function getWebsiteUsers() {
  if (usePostgres) {
    const { pool } = await getPgState();
    const { rows } = await pool.query("SELECT * FROM website_users ORDER BY created_at DESC");
    return rows.map(normalizeWebsiteUserRow);
  }
  return readJson(WEBSITE_USERS_FILE, []);
}

export async function getWebsiteUserById(id) {
  if (!id) return null;
  if (usePostgres) {
    const { pool } = await getPgState();
    const { rows } = await pool.query("SELECT * FROM website_users WHERE id = $1 LIMIT 1", [id]);
    return normalizeWebsiteUserRow(rows[0]);
  }
  const users = await getWebsiteUsers();
  return users.find((u) => u.id === id) || null;
}

export async function getWebsiteUserByEmail(email) {
  if (!email) return null;
  const normalized = String(email).trim().toLowerCase();
  if (usePostgres) {
    const { pool } = await getPgState();
    const { rows } = await pool.query("SELECT * FROM website_users WHERE LOWER(email) = $1 LIMIT 1", [normalized]);
    return normalizeWebsiteUserRow(rows[0]);
  }
  const users = await getWebsiteUsers();
  return users.find((u) => String(u.email || "").toLowerCase() === normalized) || null;
}

export async function createWebsiteUser(userData) {
  const newUser = {
    id: userData.id || `wusr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    name: userData.name || String(userData.email || "").split("@")[0],
    email: String(userData.email || "").trim().toLowerCase(),
    password_hash: userData.password_hash,
    status: userData.status || "active",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    last_login_at: null
  };
  if (usePostgres) {
    const { pool } = await getPgState();
    await pool.query(
      `INSERT INTO website_users (id, name, email, password_hash, status, created_at, updated_at, last_login_at)
       VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz, $8)`,
      [newUser.id, newUser.name, newUser.email, newUser.password_hash, newUser.status, newUser.created_at, newUser.updated_at, newUser.last_login_at]
    );
    return newUser;
  }
  const users = await getWebsiteUsers();
  users.unshift(newUser);
  await writeJson(WEBSITE_USERS_FILE, users);
  return newUser;
}

export async function updateWebsiteUser(id, updates) {
  if (usePostgres) {
    const current = await getWebsiteUserById(id);
    if (!current) return null;
    const next = { ...current, ...updates, updated_at: new Date().toISOString() };
    const { pool } = await getPgState();
    await pool.query(
      `UPDATE website_users SET name=$2, email=$3, password_hash=$4, status=$5, updated_at=$6::timestamptz, last_login_at=$7::timestamptz WHERE id=$1`,
      [id, next.name, String(next.email||'').toLowerCase(), next.password_hash, next.status, next.updated_at, next.last_login_at || null]
    );
    return getWebsiteUserById(id);
  }
  const users = await getWebsiteUsers();
  const index = users.findIndex((u) => u.id === id);
  if (index === -1) return null;
  users[index] = { ...users[index], ...updates, updated_at: new Date().toISOString() };
  await writeJson(WEBSITE_USERS_FILE, users);
  return users[index];
}

export async function deleteWebsiteUser(id) {
  if (usePostgres) {
    const { pool } = await getPgState();
    await pool.query("DELETE FROM website_users WHERE id = $1", [id]);
    return true;
  }
  const users = await getWebsiteUsers();
  await writeJson(WEBSITE_USERS_FILE, users.filter((u) => u.id !== id));
  return true;
}

// ============================================================
// ADMIN SESSION OPERATIONS — admin_sessions table
// ============================================================
export async function getSessions() {
  if (usePostgres) {
    const { pool } = await getPgState();
    const { rows } = await pool.query("SELECT * FROM admin_sessions ORDER BY created_at DESC");
    return rows.map(normalizeSessionRow);
  }
  return readJson(ADMIN_SESSIONS_FILE, []);
}

export async function createSession(userId, ip = "") {
  const newSession = {
    session_id: `sess_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    user_id: userId,
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    ip_address: ip
  };

  if (usePostgres) {
    const { pool } = await getPgState();
    await pool.query(
      `
        INSERT INTO admin_sessions (session_id, user_id, created_at, expires_at, ip_address)
        VALUES ($1, $2, $3::timestamptz, $4::timestamptz, $5)
      `,
      [newSession.session_id, newSession.user_id, newSession.created_at, newSession.expires_at, newSession.ip_address]
    );
    return newSession;
  }

  const sessions = await getSessions();
  sessions.unshift(newSession);
  await writeJson(ADMIN_SESSIONS_FILE, sessions.slice(0, 500));
  return newSession;
}

export async function getSession(sessionId) {
  if (!sessionId) return null;

  if (usePostgres) {
    const { pool } = await getPgState();
    const { rows } = await pool.query("SELECT * FROM admin_sessions WHERE session_id = $1 LIMIT 1", [sessionId]);
    const session = normalizeSessionRow(rows[0]);
    if (!session) return null;
    if (new Date(session.expires_at) < new Date()) {
      await deleteSession(sessionId);
      return null;
    }
    return session;
  }

  const sessions = await getSessions();
  const session = sessions.find((s) => s.session_id === sessionId);
  if (!session) return null;
  if (new Date(session.expires_at) < new Date()) {
    await deleteSession(sessionId);
    return null;
  }
  return session;
}

export async function deleteSession(sessionId) {
  if (!sessionId) return true;
  if (usePostgres) {
    const { pool } = await getPgState();
    await pool.query("DELETE FROM admin_sessions WHERE session_id = $1", [sessionId]);
    return true;
  }

  const sessions = await getSessions();
  await writeJson(ADMIN_SESSIONS_FILE, sessions.filter((s) => s.session_id !== sessionId));
  return true;
}

export async function deleteUserSessions(userId) {
  if (!userId) return true;
  if (usePostgres) {
    const { pool } = await getPgState();
    await pool.query("DELETE FROM admin_sessions WHERE user_id = $1", [userId]);
    return true;
  }

  const sessions = await getSessions();
  await writeJson(ADMIN_SESSIONS_FILE, sessions.filter((s) => s.user_id !== userId));
  return true;
}

// Admin session explicit aliases
export const createAdminSession = createSession;
export const getAdminSession = getSession;
export const deleteAdminSession = deleteSession;
export const deleteAdminUserSessions = deleteUserSessions;

// ============================================================
// WEBSITE SESSION OPERATIONS — website_sessions table
// ============================================================
export async function createWebsiteSession(userId, ip = "") {
  const newSession = {
    session_id: `wsess_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    user_id: userId,
    session_type: "website",
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    ip_address: ip
  };
  if (usePostgres) {
    const { pool } = await getPgState();
    await pool.query(
      `INSERT INTO website_sessions (session_id, user_id, session_type, created_at, expires_at, ip_address)
       VALUES ($1, $2, $3, $4::timestamptz, $5::timestamptz, $6)`,
      [newSession.session_id, newSession.user_id, newSession.session_type, newSession.created_at, newSession.expires_at, newSession.ip_address]
    );
    return newSession;
  }
  const sessions = await readJson(WEBSITE_SESSIONS_FILE, []);
  sessions.unshift(newSession);
  await writeJson(WEBSITE_SESSIONS_FILE, sessions.slice(0, 500));
  return newSession;
}

export async function getWebsiteSession(sessionId) {
  if (!sessionId) return null;
  if (usePostgres) {
    const { pool } = await getPgState();
    const { rows } = await pool.query("SELECT * FROM website_sessions WHERE session_id = $1 LIMIT 1", [sessionId]);
    const session = normalizeSessionRow(rows[0]);
    if (!session) return null;
    if (new Date(session.expires_at) < new Date()) {
      await deleteWebsiteSession(sessionId);
      return null;
    }
    return session;
  }
  const sessions = await readJson(WEBSITE_SESSIONS_FILE, []);
  const session = sessions.find((s) => s.session_id === sessionId);
  if (!session) return null;
  if (new Date(session.expires_at) < new Date()) {
    await deleteWebsiteSession(sessionId);
    return null;
  }
  return session;
}

export async function deleteWebsiteSession(sessionId) {
  if (!sessionId) return true;
  if (usePostgres) {
    const { pool } = await getPgState();
    await pool.query("DELETE FROM website_sessions WHERE session_id = $1", [sessionId]);
    return true;
  }
  const sessions = await readJson(WEBSITE_SESSIONS_FILE, []);
  await writeJson(WEBSITE_SESSIONS_FILE, sessions.filter((s) => s.session_id !== sessionId));
  return true;
}

export async function deleteWebsiteUserSessions(userId) {
  if (!userId) return true;
  if (usePostgres) {
    const { pool } = await getPgState();
    await pool.query("DELETE FROM website_sessions WHERE user_id = $1", [userId]);
    return true;
  }
  const sessions = await readJson(WEBSITE_SESSIONS_FILE, []);
  await writeJson(WEBSITE_SESSIONS_FILE, sessions.filter((s) => s.user_id !== userId));
  return true;
}

export async function getWebsiteSessions() {
  if (usePostgres) {
    const { pool } = await getPgState();
    const { rows } = await pool.query("SELECT * FROM website_sessions ORDER BY created_at DESC");
    return rows.map(normalizeSessionRow);
  }
  return readJson(WEBSITE_SESSIONS_FILE, []);
}

// Audit Log Operations
export async function logAudit(actorUserId, actorEmail, action, targetUserId = null, metadata = {}) {
  const entry = {
    id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    actor_user_id: actorUserId || "system",
    actor_email: actorEmail || "system",
    action,
    target_user_id: targetUserId,
    metadata,
    timestamp: new Date().toISOString()
  };

  if (usePostgres) {
    const { pool } = await getPgState();
    await pool.query(
      `
        INSERT INTO admin_audit_logs (id, actor_user_id, actor_email, action, target_user_id, metadata, timestamp)
        VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::timestamptz)
      `,
      [entry.id, entry.actor_user_id, entry.actor_email, entry.action, entry.target_user_id, JSON.stringify(entry.metadata), entry.timestamp]
    );
    await pool.query(
      `
        DELETE FROM admin_audit_logs
        WHERE id IN (
          SELECT id FROM admin_audit_logs
          ORDER BY timestamp DESC
          OFFSET 500
        )
      `
    );
    return entry;
  }

  const logs = await readJson(AUDIT_LOGS_FILE, []);
  logs.unshift(entry);
  await writeJson(AUDIT_LOGS_FILE, logs.slice(0, 500));
  return entry;
}

export async function getAuditLogs() {
  if (usePostgres) {
    const { pool } = await getPgState();
    const { rows } = await pool.query("SELECT * FROM admin_audit_logs ORDER BY timestamp DESC LIMIT 500");
    return rows.map(normalizeAuditRow);
  }

  return readJson(AUDIT_LOGS_FILE, []);
}

// Reset Tokens (Supports both admin_reset_tokens and website_reset_tokens)
export async function createResetToken(userId, tokenHash, system = "admin") {
  const randomHex = crypto.randomBytes(16).toString("hex");
  const entry = {
    id: `rst_${Date.now()}_${randomHex}`,
    user_id: userId,
    token_hash: tokenHash,
    system,
    expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    used: false
  };

  if (usePostgres) {
    const { pool } = await getPgState();
    const table = system === "website" ? "website_reset_tokens" : "admin_reset_tokens";
    // Invalidate any previous unused reset tokens for this account
    await pool.query(
      `UPDATE ${table} SET used = TRUE WHERE user_id = $1 AND used = FALSE`,
      [userId]
    );
    await pool.query(
      `
        INSERT INTO ${table} (id, user_id, token_hash, expires_at, used)
        VALUES ($1, $2, $3, $4::timestamptz, $5)
      `,
      [entry.id, entry.user_id, entry.token_hash, entry.expires_at, entry.used]
    );
    return entry;
  }

  const tokens = await readJson(RESET_TOKENS_FILE, []);
  tokens.forEach((t) => {
    // Keep local development reset tokens isolated the same way as the two
    // production database tables. Tokens created before this change are admin tokens.
    if (t.user_id === userId && (t.system || "admin") === system && !t.used) {
      t.used = true;
    }
  });
  tokens.unshift(entry);
  await writeJson(RESET_TOKENS_FILE, tokens.slice(0, 200));
  return entry;
}

export async function inspectResetToken(tokenId) {
  if (!tokenId) return { valid: false, status: "INVALID" };

  if (usePostgres) {
    const { pool } = await getPgState();
    // Check admin reset tokens first
    let res = await pool.query(
      "SELECT * FROM admin_reset_tokens WHERE id = $1 LIMIT 1",
      [tokenId]
    );
    let system = "admin";
    if (!res.rows || res.rows.length === 0) {
      // Check website reset tokens
      res = await pool.query(
        "SELECT * FROM website_reset_tokens WHERE id = $1 LIMIT 1",
        [tokenId]
      );
      system = "website";
    }
    if (!res.rows || res.rows.length === 0) return { valid: false, status: "INVALID" };
    const token = normalizeResetTokenRow(res.rows[0]);
    if (token.used) return { valid: false, status: "USED", user_id: token.user_id, system };
    if (new Date(token.expires_at) <= new Date()) return { valid: false, status: "EXPIRED", user_id: token.user_id, system };
    return { valid: true, status: "VALID", user_id: token.user_id, system, token };
  }

  const tokens = await readJson(RESET_TOKENS_FILE, []);
  const token = tokens.find((t) => t.id === tokenId);
  if (!token) return { valid: false, status: "INVALID" };
  const system = token.system || "admin";
  if (token.used) return { valid: false, status: "USED", user_id: token.user_id, system };
  if (new Date(token.expires_at) <= new Date()) return { valid: false, status: "EXPIRED", user_id: token.user_id, system };
  return { valid: true, status: "VALID", user_id: token.user_id, system, token };
}

export async function getResetToken(tokenId) {
  const result = await inspectResetToken(tokenId);
  return result.valid ? result.token : null;
}

export async function markResetTokenUsed(tokenId) {
  if (usePostgres) {
    const { pool } = await getPgState();
    await pool.query("UPDATE admin_reset_tokens SET used = TRUE WHERE id = $1", [tokenId]);
    await pool.query("UPDATE website_reset_tokens SET used = TRUE WHERE id = $1", [tokenId]);
    return true;
  }

  const tokens = await readJson(RESET_TOKENS_FILE, []);
  const token = tokens.find((t) => t.id === tokenId);
  if (token) {
    token.used = true;
    await writeJson(RESET_TOKENS_FILE, tokens);
  }
  return true;
}

// Site controls
export async function getSiteControls() {
  if (usePostgres) {
    const { pool } = await getPgState();
    const { rows } = await pool.query("SELECT data FROM admin_site_controls WHERE id = 'live' LIMIT 1");
    return rows[0]?.data ? { ...cloneDefaultSiteControls(), ...rows[0].data } : cloneDefaultSiteControls();
  }

  const data = await readJson(SITE_CONTROLS_FILE, cloneDefaultSiteControls());
  return { ...cloneDefaultSiteControls(), ...data };
}

export async function saveSiteControls(data) {
  const next = { ...cloneDefaultSiteControls(), ...data, updatedAt: new Date().toISOString() };

  if (usePostgres) {
    const { pool } = await getPgState();
    await pool.query(
      `
        INSERT INTO admin_site_controls (id, data, updated_at)
        VALUES ('live', $1::jsonb, NOW())
        ON CONFLICT (id)
        DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()
      `,
      [JSON.stringify(next)]
    );
    return next;
  }

  await writeJson(SITE_CONTROLS_FILE, next);
  return next;
}

// Content items
export async function getContentItems() {
  if (usePostgres) {
    const { pool } = await getPgState();
    const { rows } = await pool.query("SELECT * FROM admin_content_items ORDER BY updated_at DESC, created_at DESC");
    return rows.map(normalizeContentItemRow);
  }

  const items = await readJson(CONTENT_ITEMS_FILE, []);
  return Array.isArray(items) ? items.sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0)) : [];
}

export async function getApprovedContentItems() {
  const items = await getContentItems();
  return items.filter((item) => item.status === "approved");
}

export async function createContentItem(item) {
  const next = {
    id: item.id || `cnt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    title: item.title,
    type: item.type || "page-copy",
    targetPath: item.targetPath || "",
    status: item.status || "draft",
    textContent: item.textContent || "",
    externalUrl: item.externalUrl || "",
    createdAt: item.createdAt || new Date().toISOString(),
    updatedAt: item.updatedAt || new Date().toISOString(),
    createdBy: item.createdBy || "",
    updatedBy: item.updatedBy || ""
  };

  if (usePostgres) {
    const { pool } = await getPgState();
    await pool.query(
      `
        INSERT INTO admin_content_items (
          id, title, type, target_path, status, text_content, external_url, created_at, updated_at, created_by, updated_by
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8::timestamptz, $9::timestamptz, $10, $11)
      `,
      [
        next.id,
        next.title,
        next.type,
        next.targetPath,
        next.status,
        next.textContent,
        next.externalUrl,
        next.createdAt,
        next.updatedAt,
        next.createdBy,
        next.updatedBy
      ]
    );
    return next;
  }

  const items = await getContentItems();
  items.unshift(next);
  await writeJson(CONTENT_ITEMS_FILE, items);
  return next;
}

export async function updateContentItem(id, updates) {
  if (usePostgres) {
    const currentItems = await getContentItems();
    const current = currentItems.find((item) => item.id === id);
    if (!current) return null;

    const next = {
      ...current,
      ...updates,
      updatedAt: new Date().toISOString()
    };

    const { pool } = await getPgState();
    await pool.query(
      `
        UPDATE admin_content_items
        SET title = $2,
            type = $3,
            target_path = $4,
            status = $5,
            text_content = $6,
            external_url = $7,
            created_at = $8::timestamptz,
            updated_at = $9::timestamptz,
            created_by = $10,
            updated_by = $11
        WHERE id = $1
      `,
      [
        id,
        next.title,
        next.type,
        next.targetPath,
        next.status,
        next.textContent,
        next.externalUrl,
        next.createdAt,
        next.updatedAt,
        next.createdBy,
        next.updatedBy
      ]
    );

    return next;
  }

  const items = await getContentItems();
  const index = items.findIndex((item) => item.id === id);
  if (index === -1) return null;
  items[index] = { ...items[index], ...updates, updatedAt: new Date().toISOString() };
  await writeJson(CONTENT_ITEMS_FILE, items);
  return items[index];
}

export async function deleteContentItem(id) {
  if (usePostgres) {
    const { pool } = await getPgState();
    const { rows } = await pool.query("DELETE FROM admin_content_items WHERE id = $1 RETURNING *", [id]);
    return normalizeContentItemRow(rows[0]);
  }

  const items = await getContentItems();
  const index = items.findIndex((item) => item.id === id);
  if (index === -1) return null;
  const [deleted] = items.splice(index, 1);
  await writeJson(CONTENT_ITEMS_FILE, items);
  return deleted;
}

// ----------------------------------------------------
// NOTIFICATIONS BACKED BY REAL SYSTEM AUDIT EVENTS
// ----------------------------------------------------
const NOTIFICATION_READS_FILE = path.join(dbDir, "notification_reads.json");

export async function getNotificationsForUser(userId) {
  const auditLogs = await getAuditLogs();
  const reads = await readJson(NOTIFICATION_READS_FILE, {});
  const userReads = reads[userId] || [];
  const readSet = new Set(userReads);

  const notifications = auditLogs.slice(0, 30).map((log) => {
    const isRead = readSet.has(log.id);
    let title = "System Event";
    let type = "info";
    let message = log.action;

    switch (log.action) {
      case "LOGIN":
        title = "User Sign In";
        message = `${log.actor_email || "User"} signed into admin system`;
        type = "info";
        break;
      case "USER_CREATED":
        title = "New User Created";
        message = `Created user account ${log.metadata?.target_email || ""}`;
        type = "success";
        break;
      case "USER_UPDATED":
        title = "User Account Updated";
        message = `Updated user account details`;
        type = "info";
        break;
      case "ROLE_CHANGED":
        title = "Role Assignment Updated";
        message = `Changed role of ${log.metadata?.target_email || "user"} to ${log.metadata?.new_role || ""}`;
        type = "warning";
        break;
      case "USER_ACTIVATED":
        title = "User Activated";
        message = `Activated account ${log.metadata?.target_email || ""}`;
        type = "success";
        break;
      case "USER_DEACTIVATED":
        title = "User Suspended";
        message = `Suspended account ${log.metadata?.target_email || ""}`;
        type = "warning";
        break;
      case "USER_DELETED":
        title = "User Deleted";
        message = `Deleted user ${log.metadata?.target_email || ""}`;
        type = "error";
        break;
      case "PROFILE_UPDATED":
        title = "Profile Updated";
        message = `${log.actor_email || "User"} updated profile details`;
        type = "info";
        break;
      case "SETTINGS_CHANGED":
        title = "Website Settings Updated";
        message = `Website control switches were updated by ${log.actor_email || "admin"}`;
        type = "warning";
        break;
      default:
        title = String(log.action || "System Event").replaceAll("_", " ");
        message = log.metadata?.target_email ? `Action performed on ${log.metadata.target_email}` : `${log.actor_email || "System"} performed ${log.action}`;
        break;
    }

    return {
      id: log.id,
      title,
      message,
      type,
      timestamp: log.timestamp,
      read: isRead
    };
  });

  const unreadCount = notifications.filter((n) => !n.read).length;
  return { notifications, unreadCount };
}

export async function markNotificationsRead(userId, notificationIds = [], markAll = false) {
  const reads = await readJson(NOTIFICATION_READS_FILE, {});
  const userReads = new Set(reads[userId] || []);

  if (markAll) {
    const auditLogs = await getAuditLogs();
    auditLogs.forEach((log) => userReads.add(log.id));
  } else if (Array.isArray(notificationIds)) {
    notificationIds.forEach((id) => userReads.add(id));
  }

  reads[userId] = Array.from(userReads);
  await writeJson(NOTIFICATION_READS_FILE, reads);
  return getNotificationsForUser(userId);
}
