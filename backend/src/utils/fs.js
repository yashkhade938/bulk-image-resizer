import fs from "node:fs/promises";
import path from "node:path";

export async function ensureDir(targetPath) {
  try {
    await fs.mkdir(targetPath, { recursive: true });
  } catch (error) {
    if (error.code !== "EEXIST" && error.code !== "EROFS" && error.code !== "EPERM") {
      // Non-fatal warning
      console.warn(`[ensureDir Notice]: ${targetPath}:`, error.message);
    }
  }
}

export async function readJson(filePath, fallback = null) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch (error) {
    if (error.code === "ENOENT") {
      return fallback;
    }
    throw error;
  }
}

export async function writeJson(filePath, value) {
  await ensureDir(path.dirname(filePath));
  await fs.writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

export async function removeDir(targetPath) {
  const retryableCodes = new Set(["EBUSY", "EPERM", "ENOTEMPTY"]);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await fs.rm(targetPath, { recursive: true, force: true });
      return;
    } catch (error) {
      if (!retryableCodes.has(error.code) || attempt === 4) {
        throw error;
      }

      await new Promise((resolve) => {
        setTimeout(resolve, 200 * (attempt + 1));
      });
    }
  }
}

export function cleanFilePart(value, fallback = "file") {
  const cleaned = (value || "")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

  return cleaned || fallback;
}
