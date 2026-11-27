import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const mobileRoot = path.resolve(__dirname, "..");
const projectRoot = path.resolve(mobileRoot, "..");
const outputDir = path.join(mobileRoot, "web");

const rootFiles = [
  "index.html",
  "styles.css",
  "app.js",
  "site.webmanifest",
  "service-worker.js",
  "robots.txt",
  "sitemap.xml",
  "about-us.html",
  "privacy-policy.html",
  "bulk-photos-resize-yk.html",
  "bulk-image-resize-free.html",
  "resize-images-without-losing-quality.html",
  "compress-images-fast-online.html"
];

const assetFiles = [
  "app-icon.svg",
  "favicon-32.png",
  "favicon-64.png",
  "hero-glass-workspace.svg",
  "pwa-icon-192.png",
  "pwa-icon-512.png"
];

async function main() {
  await fs.rm(outputDir, { recursive: true, force: true });
  await fs.mkdir(path.join(outputDir, "assets"), { recursive: true });

  for (const fileName of rootFiles) {
    await copyFile(path.join(projectRoot, fileName), path.join(outputDir, fileName));
  }

  for (const fileName of assetFiles) {
    await copyFile(path.join(projectRoot, "assets", fileName), path.join(outputDir, "assets", fileName));
  }

  console.log(`Prepared mobile web bundle in ${outputDir}`);
}

async function copyFile(sourcePath, destinationPath) {
  await fs.mkdir(path.dirname(destinationPath), { recursive: true });
  await fs.copyFile(sourcePath, destinationPath);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
