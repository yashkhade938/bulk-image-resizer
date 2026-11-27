import path from "node:path";
import { cleanFilePart } from "./fs.js";

const SUPPORTED_FORMATS = new Set(["jpeg", "png", "webp"]);

export function normalizeSourceFormat(value) {
  if (!value) {
    return "jpeg";
  }

  const normalized = String(value).toLowerCase();
  if (normalized === "jpg") {
    return "jpeg";
  }

  return SUPPORTED_FORMATS.has(normalized) ? normalized : "jpeg";
}

export function resolveOutputFormat(preferredFormat, sourceFormat) {
  if (!preferredFormat || preferredFormat === "keep") {
    return normalizeSourceFormat(sourceFormat);
  }

  return normalizeSourceFormat(preferredFormat);
}

export function normalizeSuffix(value) {
  const cleaned = cleanFilePart(String(value || "").replace(/\.[^.]+$/, ""), "").replace(/\s+/g, "-");
  return cleaned ? `-${cleaned}` : "";
}

export function buildOutputName(originalName, suffix, outputFormat) {
  const parsed = path.parse(originalName);
  const safeBase = cleanFilePart(parsed.name || "image", "image");
  return `${safeBase}${normalizeSuffix(suffix)}.${outputFormat === "jpeg" ? "jpg" : outputFormat}`;
}

export function resolveResizeOptions(metadata, settings) {
  const width = metadata.width || 0;
  const height = metadata.height || 0;
  const longestSide = Math.max(width, height);

  if (!width || !height) {
    return null;
  }

  if (settings.mode === "fit") {
    return {
      width: settings.maxWidth,
      height: settings.maxHeight,
      fit: "inside",
      withoutEnlargement: settings.noUpscale
    };
  }

  if (settings.mode === "longest") {
    if (!longestSide) {
      return null;
    }

    const scale = settings.longestSide / longestSide;
    const safeScale = settings.noUpscale ? Math.min(scale, 1) : scale;
    if (safeScale === 1) {
      return null;
    }

    return {
      width: Math.max(1, Math.round(width * safeScale)),
      height: Math.max(1, Math.round(height * safeScale)),
      fit: "fill"
    };
  }

  const percentageScale = settings.percentage / 100;
  const safeScale = settings.noUpscale ? Math.min(percentageScale, 1) : percentageScale;
  if (safeScale === 1) {
    return null;
  }

  return {
    width: Math.max(1, Math.round(width * safeScale)),
    height: Math.max(1, Math.round(height * safeScale)),
    fit: "fill"
  };
}
