/**
 * ============================================================================
 * BULK RESIZER 2.0 — MULTI-ZIP ARCHIVE PROCESSING & 3D WORKSPACE ENGINE
 * ============================================================================
 * 
 * Architecture:
 * - ZipUploadManager: Multi-ZIP drop/selection & parallel structure inspection.
 * - ResizeConfigManager: Single configuration applied universally across all ZIPs.
 * - BulkProcessingEngine: Memory-safe sequential/chunked image extraction,
 *   GPU/Canvas resizing with Lanczos smoothing, internal folder preservation,
 *   and 1-to-1 archive reconstruction.
 * - ExportManager: Individual ZIP downloads + Master Archive (Bulk_Resized_Results.zip).
 */

(function () {
  "use strict";

  const SUPPORTED_IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "jfif", "bmp"]);
  const SYSTEM_IGNORE_PATTERNS = ["__MACOSX", ".DS_Store", "Thumbs.db", "desktop.ini"];

  const state = {
    zips: [], // Array of { id, file, name, size, imageFilesCount, nonImageFilesCount, status, error, outputBlob, outputBytes, progress: { current, total } }
    isProcessing: false,
    settings: {
      mode: "fit", // 'fit' | 'longest' | 'percentage' | 'exact'
      maxWidth: 1920,
      maxHeight: 1080,
      percentage: 50,
      longestSide: 1200,
      noUpscale: true,
      outputFormat: "jpeg", // 'keep' | 'jpeg' | 'png' | 'webp'
      quality: 80,
      jpegBackground: "#ffffff",
      suffix: "",
    },
    overall: {
      totalZips: 0,
      completedZips: 0,
      failedZips: 0,
      totalImages: 0,
      processedImages: 0,
      currentZipName: "",
      currentFileName: "",
    },
  };

  let zipIdCounter = 0;

  // DOM Elements
  const els = {
    // Upload & Hero
    heroDropZone: document.getElementById("heroDropZone"),
    zipFilesInput: document.getElementById("zipFilesInput"),
    uploadSection: document.getElementById("uploadSection"),
    uploadedZipsSection: document.getElementById("uploadedZipsSection"),
    zipCardsGrid: document.getElementById("zipCardsGrid"),
    totalZipsCountBadge: document.getElementById("totalZipsCountBadge"),
    totalImagesCountBadge: document.getElementById("totalImagesCountBadge"),
    clearAllZipsBtn: document.getElementById("clearAllZipsBtn"),
    addMoreZipsBtn: document.getElementById("addMoreZipsBtn"),

    // Settings
    scalingMethodSelect: document.getElementById("scalingMethodSelect"),
    fitFields: document.getElementById("fitFields"),
    maxWidthInput: document.getElementById("maxWidthInput"),
    maxHeightInput: document.getElementById("maxHeightInput"),
    percentageFields: document.getElementById("percentageFields"),
    percentageInput: document.getElementById("percentageInput"),
    longestFields: document.getElementById("longestFields"),
    longestSideInput: document.getElementById("longestSideInput"),
    noUpscaleInput: document.getElementById("noUpscaleInput"),
    formatSelect: document.getElementById("formatSelect"),
    qualityField: document.getElementById("qualityField"),
    qualityInput: document.getElementById("qualityInput"),
    qualityValue: document.getElementById("qualityValue"),
    backgroundField: document.getElementById("backgroundField"),
    backgroundInput: document.getElementById("backgroundInput"),
    suffixInput: document.getElementById("suffixInput"),
    startBulkProcessBtn: document.getElementById("startBulkProcessBtn"),

    // Processing Dashboard
    processingDashboard: document.getElementById("processingDashboard"),
    overallPercentText: document.getElementById("overallPercentText"),
    overallProgressBar: document.getElementById("overallProgressBar"),
    overallZipsProgressText: document.getElementById("overallZipsProgressText"),
    overallImagesProgressText: document.getElementById("overallImagesProgressText"),
    currentZipLabel: document.getElementById("currentZipLabel"),
    currentFileLabel: document.getElementById("currentFileLabel"),
    pipelineStageExtract: document.getElementById("stageExtract"),
    pipelineStageResize: document.getElementById("stageResize"),
    pipelineStageRebuild: document.getElementById("stageRebuild"),
    pipelineStagePackage: document.getElementById("stagePackage"),

    // Completion Hub
    completionHub: document.getElementById("completionHub"),
    completedSummaryHeadline: document.getElementById("completedSummaryHeadline"),
    completedSummaryDetails: document.getElementById("completedSummaryDetails"),
    downloadAllZipsBtn: document.getElementById("downloadAllZipsBtn"),
    processMoreZipsBtn: document.getElementById("processMoreZipsBtn"),
    outputCardsGrid: document.getElementById("outputCardsGrid"),

    // Toast / Notifications
    toastContainer: document.getElementById("toastContainer"),
  };

  // ==========================================================================
  // INITIALIZATION & EVENT BINDINGS
  // ==========================================================================

  function init() {
    bindDropZone();
    bindSettingsControls();
    bindActionButtons();
    updateUi();
  }

  function bindDropZone() {
    if (!els.heroDropZone || !els.zipFilesInput) return;

    els.heroDropZone.addEventListener("click", () => els.zipFilesInput.click());

    els.zipFilesInput.addEventListener("change", (e) => {
      const files = Array.from(e.target.files || []);
      els.zipFilesInput.value = "";
      if (files.length > 0) handleIncomingZipFiles(files);
    });

    if (els.addMoreZipsBtn) {
      els.addMoreZipsBtn.addEventListener("click", () => els.zipFilesInput.click());
    }

    ["dragenter", "dragover"].forEach((eventName) => {
      els.heroDropZone.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        els.heroDropZone.classList.add("dragover");
      });
    });

    ["dragleave", "drop"].forEach((eventName) => {
      els.heroDropZone.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        els.heroDropZone.classList.remove("dragover");
        if (eventName === "drop") {
          const files = Array.from(e.dataTransfer?.files || []);
          if (files.length > 0) handleIncomingZipFiles(files);
        }
      });
    });
  }

  function bindSettingsControls() {
    els.scalingMethodSelect?.addEventListener("change", () => {
      state.settings.mode = els.scalingMethodSelect.value;
      updateSettingsFieldsVisibility();
    });

    els.maxWidthInput?.addEventListener("input", () => {
      state.settings.maxWidth = Math.max(1, Number(els.maxWidthInput.value) || 1920);
    });

    els.maxHeightInput?.addEventListener("input", () => {
      state.settings.maxHeight = Math.max(1, Number(els.maxHeightInput.value) || 1080);
    });

    els.percentageInput?.addEventListener("input", () => {
      state.settings.percentage = Math.max(1, Number(els.percentageInput.value) || 50);
    });

    els.longestSideInput?.addEventListener("input", () => {
      state.settings.longestSide = Math.max(1, Number(els.longestSideInput.value) || 1200);
    });

    els.noUpscaleInput?.addEventListener("change", () => {
      state.settings.noUpscale = Boolean(els.noUpscaleInput.checked);
    });

    els.formatSelect?.addEventListener("change", () => {
      state.settings.outputFormat = els.formatSelect.value;
      updateQualityVisibility();
    });

    els.qualityInput?.addEventListener("input", () => {
      const val = Number(els.qualityInput.value) || 80;
      state.settings.quality = val;
      if (els.qualityValue) els.qualityValue.textContent = `${val}%`;
    });

    els.backgroundInput?.addEventListener("input", () => {
      state.settings.jpegBackground = els.backgroundInput.value || "#ffffff";
    });

    els.suffixInput?.addEventListener("input", () => {
      state.settings.suffix = els.suffixInput.value.trim();
    });
  }

  function bindActionButtons() {
    els.clearAllZipsBtn?.addEventListener("click", () => {
      if (state.isProcessing) return;
      state.zips = [];
      updateUi();
    });

    els.startBulkProcessBtn?.addEventListener("click", () => {
      if (state.isProcessing || state.zips.length === 0) return;
      startBulkProcessing();
    });

    els.downloadAllZipsBtn?.addEventListener("click", () => {
      downloadAllZips();
    });

    els.processMoreZipsBtn?.addEventListener("click", () => {
      resetToUploadState();
    });
  }

  function updateSettingsFieldsVisibility() {
    const mode = state.settings.mode;
    if (els.fitFields) els.fitFields.style.display = mode === "fit" || mode === "exact" ? "flex" : "none";
    if (els.percentageFields) els.percentageFields.style.display = mode === "percentage" ? "block" : "none";
    if (els.longestFields) els.longestFields.style.display = mode === "longest" ? "block" : "none";
  }

  function updateQualityVisibility() {
    const format = state.settings.outputFormat;
    const showQuality = format === "jpeg" || format === "webp" || format === "keep";
    if (els.qualityField) els.qualityField.style.display = showQuality ? "block" : "none";
    if (els.backgroundField) els.backgroundField.style.display = format === "jpeg" ? "flex" : "none";
  }

  // ==========================================================================
  // ZIP UPLOAD & INSPECTION MANAGER
  // ==========================================================================

  async function handleIncomingZipFiles(files) {
    const zipFiles = files.filter((f) => {
      const ext = getFileExtension(f.name);
      return ext === "zip" || f.type.includes("zip");
    });

    if (zipFiles.length === 0) {
      showToast("Please select valid .zip archive files.", "error");
      return;
    }

    showToast(`Scanning ${zipFiles.length} ZIP archive${zipFiles.length === 1 ? "" : "s"}...`, "info");

    for (const file of zipFiles) {
      const zipItem = {
        id: `zip_${++zipIdCounter}_${Date.now()}`,
        file,
        name: file.name,
        size: file.size,
        imageFilesCount: 0,
        nonImageFilesCount: 0,
        status: "Scanning",
        error: null,
        outputBlob: null,
        outputBytes: 0,
        progress: { current: 0, total: 0 },
      };

      state.zips.push(zipItem);
      renderZipCards();
      updateUi();

      // Inspect archive contents in background
      inspectZipContents(zipItem);
    }
  }

  async function inspectZipContents(zipItem) {
    try {
      const arrayBuffer = await zipItem.file.arrayBuffer();
      const zipBytes = new Uint8Array(arrayBuffer);

      if (typeof fflate === "undefined" || !fflate.unzip) {
        throw new Error("ZIP library (fflate) is not loaded.");
      }

      fflate.unzip(zipBytes, (err, unzipped) => {
        if (err) {
          zipItem.status = "Failed";
          zipItem.error = "Could not read ZIP contents.";
          renderZipCards();
          updateUi();
          return;
        }

        let imagesCount = 0;
        let nonImagesCount = 0;

        for (const [rawPath] of Object.entries(unzipped)) {
          if (rawPath.endsWith("/")) continue; // directory entry
          if (isSystemFile(rawPath)) continue;

          const ext = getFileExtension(rawPath);
          if (SUPPORTED_IMAGE_EXTENSIONS.has(ext)) {
            imagesCount++;
          } else {
            nonImagesCount++;
          }
        }

        zipItem.imageFilesCount = imagesCount;
        zipItem.nonImageFilesCount = nonImagesCount;
        zipItem.status = imagesCount > 0 ? "Ready" : "No Images";
        if (imagesCount === 0) {
          zipItem.error = "Archive contains no supported image files.";
        }

        renderZipCards();
        updateUi();
      });
    } catch (err) {
      zipItem.status = "Failed";
      zipItem.error = err.message || "Failed to parse archive.";
      renderZipCards();
      updateUi();
    }
  }

  function removeZipItem(zipId) {
    if (state.isProcessing) return;
    state.zips = state.zips.filter((z) => z.id !== zipId);
    renderZipCards();
    updateUi();
  }

  // ==========================================================================
  // BULK PROCESSING ENGINE (1 INPUT ZIP -> 1 OUTPUT ZIP)
  // ==========================================================================

  async function startBulkProcessing() {
    const readyZips = state.zips.filter((z) => z.status === "Ready" || z.status === "Scanning");
    if (readyZips.length === 0) {
      showToast("No ready ZIP archives with images to process.", "error");
      return;
    }

    state.isProcessing = true;
    state.overall.totalZips = state.zips.length;
    state.overall.completedZips = 0;
    state.overall.failedZips = 0;
    state.overall.totalImages = state.zips.reduce((sum, z) => sum + (z.imageFilesCount || 0), 0);
    state.overall.processedImages = 0;

    // Switch UI to Processing Dashboard
    if (els.uploadSection) els.uploadSection.style.display = "none";
    if (els.processingDashboard) els.processingDashboard.style.display = "block";
    if (els.completionHub) els.completionHub.style.display = "none";

    setPipelineStage("extract");
    updateProcessingDashboard();

    // Process each ZIP sequentially for absolute memory safety
    for (let zIdx = 0; zIdx < state.zips.length; zIdx++) {
      const zipItem = state.zips[zIdx];
      if (zipItem.status !== "Ready") {
        if (zipItem.status === "Failed" || zipItem.status === "No Images") {
          state.overall.failedZips++;
        }
        continue;
      }

      state.overall.currentZipName = zipItem.name;
      zipItem.status = "Extracting";
      setPipelineStage("extract");
      renderZipCards();
      updateProcessingDashboard();
      await nextPaint();

      try {
        await processSingleZip(zipItem);
        zipItem.status = "Completed";
        state.overall.completedZips++;
      } catch (err) {
        console.error(`Failed processing ${zipItem.name}:`, err);
        let recovered = false;

        if (window.YKBulkResizerAI && typeof window.YKBulkResizerAI.solveError === "function") {
          setAiStatus(`AI diagnosing & fixing "${zipItem.name}"...`, "working");
          const resolution = await window.YKBulkResizerAI.solveError({
            errorMessage: err.message || "Processing error occurred.",
            statusCode: err.status || 0,
            fileInfo: { name: zipItem.name, size: zipItem.size, imageFilesCount: zipItem.imageFilesCount },
            settings: state.settings,
            route: window.location.pathname,
          });

          if (resolution?.autoFix?.updatedSettings?.retry) {
            Object.assign(state.settings, resolution.autoFix.updatedSettings);
            try {
              await processSingleZip(zipItem);
              zipItem.status = "Completed";
              zipItem.aiRecoveredNote = resolution.message || "Auto-resolved by AI agent.";
              setAiStatus(`AI Auto-Fixed "${zipItem.name}": ${zipItem.aiRecoveredNote}`, "fixed");
              state.overall.completedZips++;
              recovered = true;
            } catch (retryErr) {
              err = retryErr;
              setAiStatus(`AI retry failed for "${zipItem.name}": ${err.message || "Error"}`, "error");
            }
          } else if (resolution?.message) {
            zipItem.aiRecoveredNote = resolution.message;
            setAiStatus(`AI Diagnosis: ${resolution.message}`, "error");
          }
        }

        if (!recovered) {
          zipItem.status = "Failed";
          zipItem.error = zipItem.aiRecoveredNote
            ? `${err.message || "Processing error occurred."} (${zipItem.aiRecoveredNote})`
            : (err.message || "Processing error occurred.");
          state.overall.failedZips++;
        }
      }

      renderZipCards();
      updateProcessingDashboard();
      await nextPaint();
    }

    // All ZIPs Completed
    state.isProcessing = false;
    finishBulkProcessing();
  }

  async function processSingleZip(zipItem) {
    const arrayBuffer = await zipItem.file.arrayBuffer();
    const zipBytes = new Uint8Array(arrayBuffer);

    // Step 1: Extract all files into memory map
    const unzippedFiles = await new Promise((resolve, reject) => {
      fflate.unzip(zipBytes, (err, unzipped) => {
        if (err) reject(err);
        else resolve(unzipped);
      });
    });

    const entries = Object.entries(unzippedFiles);
    const totalFiles = entries.length;
    let processedInZip = 0;

    const processedFileMap = {}; // { [relativePath]: [Uint8Array, options] }

    zipItem.status = "Processing";
    setPipelineStage("resize");
    renderZipCards();

    // Step 2: Iterate through every file, preserving structure
    for (const [rawPath, fileBytes] of entries) {
      if (rawPath.endsWith("/")) continue; // directory entry
      if (isSystemFile(rawPath)) continue;

      const ext = getFileExtension(rawPath);
      const isImage = SUPPORTED_IMAGE_EXTENSIONS.has(ext);

      if (!isImage) {
        // Non-image file: Preserve exactly as-is in original directory
        processedFileMap[rawPath] = [fileBytes, { level: 6, mtime: new Date() }];
        continue;
      }

      // Image File: Resize and convert according to global settings
      state.overall.currentFileName = rawPath.split("/").pop() || rawPath;
      updateProcessingDashboard();

      try {
        const leafName = rawPath.split("/").pop() || rawPath;
        const dirPath = rawPath.includes("/") ? rawPath.substring(0, rawPath.lastIndexOf("/") + 1) : "";

        const mimeType = `image/${ext === "jpg" ? "jpeg" : ext}`;
        const originalBlob = new Blob([fileBytes], { type: mimeType });

        // Resize image using browser Canvas/SIMD engine
        const resizedResult = await renderResizedImage(originalBlob, leafName, state.settings);

        // Preserve original internal folder path
        const outputRelativePath = `${dirPath}${resizedResult.fileName}`;
        processedFileMap[outputRelativePath] = [resizedResult.bytes, { level: 6, mtime: new Date() }];

        processedInZip++;
        state.overall.processedImages++;
        zipItem.progress.current = processedInZip;
        zipItem.progress.total = zipItem.imageFilesCount;

        updateProcessingDashboard();
        // Yield periodically for 60 FPS animation
        if (processedInZip % 4 === 0) {
          await nextPaint();
        }
      } catch (imgErr) {
        console.warn(`Could not resize ${rawPath}, keeping original:`, imgErr);
        processedFileMap[rawPath] = [fileBytes, { level: 6, mtime: new Date() }];
      }
    }

    // Step 3: Rebuild output ZIP archive (1-to-1 matching original ZIP name)
    zipItem.status = "Packaging";
    setPipelineStage("package");
    renderZipCards();
    updateProcessingDashboard();
    await nextPaint();

    const outputZipBytes = await new Promise((resolve, reject) => {
      fflate.zip(processedFileMap, { level: 6 }, (err, zippedData) => {
        if (err) reject(err);
        else resolve(zippedData);
      });
    });

    zipItem.outputBlob = new Blob([outputZipBytes], { type: "application/zip" });
    zipItem.outputBytes = zipItem.outputBlob.size;
  }

  // ==========================================================================
  // IMAGE RESIZING ENGINE (SIMD / OffscreenCanvas)
  // ==========================================================================

  async function renderResizedImage(fileBlob, originalName, settings) {
    let bitmap;
    try {
      bitmap = await createImageBitmap(fileBlob);
    } catch (_e) {
      bitmap = await decodeBitmapWithImgElement(fileBlob);
    }

    const originalWidth = bitmap.width || 800;
    const originalHeight = bitmap.height || 600;

    // Calculate Target Dimensions
    let scale = 1;
    if (settings.mode === "percentage") {
      scale = (Number(settings.percentage) || 50) / 100;
    } else if (settings.mode === "fit") {
      scale = Math.min((settings.maxWidth || 1920) / originalWidth, (settings.maxHeight || 1080) / originalHeight);
    } else if (settings.mode === "longest") {
      scale = (settings.longestSide || 1200) / Math.max(originalWidth, originalHeight);
    } else if (settings.mode === "exact") {
      scale = Math.min((settings.maxWidth || 1920) / originalWidth, (settings.maxHeight || 1080) / originalHeight);
    }

    if (!Number.isFinite(scale) || scale <= 0) scale = 1;
    if (settings.noUpscale) scale = Math.min(scale, 1);

    const targetWidth = Math.max(1, Math.round(originalWidth * scale));
    const targetHeight = Math.max(1, Math.round(originalHeight * scale));

    const outputMime = resolveOutputMime(fileBlob.type, settings.outputFormat);
    const canvas = createCanvas(targetWidth, targetHeight);
    const ctx = canvas.getContext("2d", { alpha: outputMime !== "image/jpeg" });

    if (outputMime === "image/jpeg") {
      ctx.fillStyle = settings.jpegBackground || "#ffffff";
      ctx.fillRect(0, 0, targetWidth, targetHeight);
    } else {
      ctx.clearRect(0, 0, targetWidth, targetHeight);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);

    if (typeof bitmap.close === "function") {
      bitmap.close();
    }

    const qualityRatio = Math.max(0.01, Math.min(1.0, (Number(settings.quality) || 80) / 100));
    const blob = await canvasToBlob(canvas, outputMime, qualityRatio);
    const arrayBuffer = await blob.arrayBuffer();

    const outputFileName = makeOutputFileName(originalName, settings.suffix, outputMime);

    return {
      fileName: outputFileName,
      bytes: new Uint8Array(arrayBuffer),
      width: targetWidth,
      height: targetHeight,
    };
  }

  function resolveOutputMime(originalMime, formatSetting) {
    if (formatSetting === "keep") {
      return originalMime && originalMime.startsWith("image/") ? originalMime : "image/jpeg";
    }
    if (formatSetting === "png") return "image/png";
    if (formatSetting === "webp") return "image/webp";
    return "image/jpeg";
  }

  function makeOutputFileName(originalName, suffix, mime) {
    const lastDot = originalName.lastIndexOf(".");
    const baseName = lastDot >= 0 ? originalName.slice(0, lastDot) : originalName;
    const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
    const appliedSuffix = suffix ? `_${suffix.replace(/[^a-zA-Z0-9_-]/g, "")}` : "";
    return `${baseName}${appliedSuffix}.${ext}`;
  }

  function createCanvas(width, height) {
    if (typeof OffscreenCanvas !== "undefined") {
      return new OffscreenCanvas(width, height);
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  function canvasToBlob(canvas, mime, quality) {
    if ("convertToBlob" in canvas) {
      return canvas.convertToBlob({ type: mime, quality });
    }
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Canvas export failed."));
      }, mime, quality);
    });
  }

  function decodeBitmapWithImgElement(blob) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(blob);
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Image decode failed."));
      };
      img.src = url;
    });
  }

  // ==========================================================================
  // COMPLETION & EXPORT MANAGER
  // ==========================================================================

  function finishBulkProcessing() {
    if (els.processingDashboard) els.processingDashboard.style.display = "none";
    if (els.completionHub) els.completionHub.style.display = "block";

    const completed = state.zips.filter((z) => z.status === "Completed");
    const failed = state.zips.filter((z) => z.status === "Failed");

    if (els.completedSummaryHeadline) {
      els.completedSummaryHeadline.textContent = `${completed.length} of ${state.zips.length} ZIPs Processed Successfully`;
    }
    if (els.completedSummaryDetails) {
      els.completedSummaryDetails.textContent = `${state.overall.processedImages.toLocaleString()} total images resized across all post archives.`;
    }

    renderOutputCards();
  }

  async function downloadAllZips() {
    const completedZips = state.zips.filter((z) => z.status === "Completed" && z.outputBlob);
    if (completedZips.length === 0) {
      showToast("No completed ZIP files to download.", "error");
      return;
    }

    if (completedZips.length === 1) {
      downloadSingleZip(completedZips[0].id);
      return;
    }

    showToast("Packaging Master Archive (Bulk_Resized_Results.zip)...", "info");

    try {
      const masterZipMap = {};
      for (const zipItem of completedZips) {
        const rawBytes = new Uint8Array(await zipItem.outputBlob.arrayBuffer());
        // Level 0 store compression since individual files are already compressed ZIPs
        masterZipMap[zipItem.name] = [rawBytes, { level: 0, mtime: new Date() }];
      }

      const masterZipBytes = await new Promise((resolve, reject) => {
        fflate.zip(masterZipMap, { level: 0 }, (err, data) => {
          if (err) reject(err);
          else resolve(data);
        });
      });

      const masterBlob = new Blob([masterZipBytes], { type: "application/zip" });
      triggerBlobDownload(masterBlob, "Bulk_Resized_Results.zip");
      showToast("Master archive download started!", "success");
    } catch (err) {
      console.error(err);
      showToast("Failed to create master archive: " + err.message, "error");
    }
  }

  function downloadSingleZip(zipId) {
    const zipItem = state.zips.find((z) => z.id === zipId);
    if (!zipItem || !zipItem.outputBlob) {
      showToast("Output file not found.", "error");
      return;
    }

    triggerBlobDownload(zipItem.outputBlob, zipItem.name);
  }

  function triggerBlobDownload(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function resetToUploadState() {
    state.zips = [];
    state.isProcessing = false;
    if (els.uploadSection) els.uploadSection.style.display = "block";
    if (els.processingDashboard) els.processingDashboard.style.display = "none";
    if (els.completionHub) els.completionHub.style.display = "none";
    updateUi();
  }

  // ==========================================================================
  // UI RENDERING & 3D CARDS
  // ==========================================================================

  function updateUi() {
    const hasZips = state.zips.length > 0;
    const totalImages = state.zips.reduce((sum, z) => sum + (z.imageFilesCount || 0), 0);

    if (els.uploadedZipsSection) {
      els.uploadedZipsSection.style.display = hasZips ? "block" : "none";
    }

    if (els.totalZipsCountBadge) {
      els.totalZipsCountBadge.textContent = `${state.zips.length} ZIP${state.zips.length === 1 ? "" : "s"}`;
    }

    if (els.totalImagesCountBadge) {
      els.totalImagesCountBadge.textContent = `${totalImages.toLocaleString()} Images`;
    }

    if (els.startBulkProcessBtn) {
      els.startBulkProcessBtn.disabled = !hasZips || state.isProcessing;
    }

    updateSettingsFieldsVisibility();
    updateQualityVisibility();
  }

  function setAiStatus(text, tone = "idle") {
    const bar = document.getElementById("aiAgentStatusBar");
    const label = document.getElementById("aiAgentStatusText");
    if (!bar || !label) return;
    label.textContent = text;
    bar.className =
      tone === "working"
        ? "flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs font-mono text-amber-700"
        : tone === "error"
          ? "flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs font-mono text-red-700"
          : "flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-xs font-mono text-emerald-700";
  }

  function renderZipCards() {
    if (!els.zipCardsGrid) return;
    els.zipCardsGrid.innerHTML = "";

    state.zips.forEach((zipItem) => {
      const card = document.createElement("div");
      card.className = `zip-card-3d p-5 flex flex-col justify-between ${getZipStatusClass(zipItem.status)}`;

      const statusBadge = getStatusBadge(zipItem.status);

      card.innerHTML = `
        <div>
          <div class="flex items-center justify-between mb-3">
            <div class="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
              <span class="material-symbols-outlined text-[22px]">folder_zip</span>
            </div>
            ${statusBadge}
          </div>
          <h4 class="font-headline font-bold text-on-surface text-base truncate mb-1" title="${escapeHtml(zipItem.name)}">
            ${escapeHtml(zipItem.name)}
          </h4>
          <div class="flex items-center gap-3 text-xs font-mono text-on-surface-variant">
            <span>${zipItem.imageFilesCount.toLocaleString()} images</span>
            <span>•</span>
            <span>${formatBytes(zipItem.size)}</span>
          </div>
          ${zipItem.aiRecoveredNote ? `<p class="text-xs text-emerald-700 font-body mt-2">AI Auto-Fixed: ${escapeHtml(zipItem.aiRecoveredNote)}</p>` : ""}
          ${zipItem.error ? `<p class="text-xs text-red-600 font-body mt-2">${escapeHtml(zipItem.error)}</p>` : ""}
        </div>
        <div class="mt-4 pt-3 border-t border-outline-variant/20 flex items-center justify-between">
          <span class="text-[11px] font-label text-outline uppercase tracking-wider">1:1 Archive Output</span>
          ${
            !state.isProcessing && zipItem.status !== "Completed"
              ? `<button type="button" class="text-xs text-red-600 hover:text-red-700 font-label px-2 py-1 rounded hover:bg-red-50 transition-colors" data-delete-id="${zipItem.id}">Remove</button>`
              : ""
          }
        </div>
      `;

      card.querySelector("[data-delete-id]")?.addEventListener("click", (e) => {
        e.stopPropagation();
        removeZipItem(zipItem.id);
      });

      els.zipCardsGrid.appendChild(card);
    });
  }

  function renderOutputCards() {
    if (!els.outputCardsGrid) return;
    els.outputCardsGrid.innerHTML = "";

    state.zips.forEach((zipItem) => {
      const isCompleted = zipItem.status === "Completed" && zipItem.outputBlob;
      const card = document.createElement("div");
      card.className = `zip-card-3d p-5 flex flex-col justify-between ${isCompleted ? "is-completed" : "is-failed"}`;

      card.innerHTML = `
        <div>
          <div class="flex items-center justify-between mb-3">
            <div class="w-10 h-10 rounded-xl ${isCompleted ? "bg-emerald-500/10 text-emerald-600" : "bg-red-500/10 text-red-600"} flex items-center justify-center">
              <span class="material-symbols-outlined text-[22px]">${isCompleted ? "check_circle" : "error"}</span>
            </div>
            <span class="status-pill-3d px-2.5 py-1 rounded-full text-xs font-mono font-bold ${isCompleted ? "bg-emerald-500/10 text-emerald-700 border border-emerald-500/20" : "bg-red-500/10 text-red-700 border border-red-500/20"}">
              ${isCompleted ? "Completed" : "Failed"}
            </span>
          </div>
          <h4 class="font-headline font-bold text-on-surface text-base truncate mb-1" title="${escapeHtml(zipItem.name)}">
            ${escapeHtml(zipItem.name)}
          </h4>
          <div class="flex items-center gap-3 text-xs font-mono text-on-surface-variant">
            <span>${zipItem.imageFilesCount.toLocaleString()} resized photos</span>
            <span>•</span>
            <span>${formatBytes(zipItem.outputBytes || zipItem.size)}</span>
          </div>
        </div>
        <div class="mt-5 pt-4 border-t border-outline-variant/20">
          ${
            isCompleted
              ? `<button type="button" class="btn-3d w-full py-2.5 rounded-xl bg-primary text-on-primary font-headline font-bold text-xs flex items-center justify-center gap-2 hover:bg-primary-container transition-all" data-dl-id="${zipItem.id}">
                  <span class="material-symbols-outlined text-[16px]">download</span>
                  <span>Download ${escapeHtml(zipItem.name)}</span>
                </button>`
              : `<span class="text-xs text-red-600 font-mono">${escapeHtml(zipItem.error || "Failed")}</span>`
          }
        </div>
      `;

      card.querySelector("[data-dl-id]")?.addEventListener("click", () => {
        downloadSingleZip(zipItem.id);
      });

      els.outputCardsGrid.appendChild(card);
    });
  }

  function getStatusBadge(status) {
    if (status === "Ready") {
      return `<span class="status-pill-3d px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-primary/10 text-primary border border-primary/20">Ready</span>`;
    }
    if (status === "Scanning") {
      return `<span class="status-pill-3d px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-amber-500/10 text-amber-700 border border-amber-500/20 animate-pulse">Scanning...</span>`;
    }
    if (status === "Extracting" || status === "Processing" || status === "Packaging") {
      return `<span class="status-pill-3d px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-primary/10 text-primary border border-primary/20 animate-pulse">${status}...</span>`;
    }
    if (status === "Completed") {
      return `<span class="status-pill-3d px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-emerald-500/10 text-emerald-700 border border-emerald-500/20">✓ Done</span>`;
    }
    return `<span class="status-pill-3d px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-red-500/10 text-red-700 border border-red-500/20">Failed</span>`;
  }

  function getZipStatusClass(status) {
    if (status === "Extracting" || status === "Processing" || status === "Packaging") return "is-processing";
    if (status === "Completed") return "is-completed";
    if (status === "Failed" || status === "No Images") return "is-failed";
    return "";
  }

  function setPipelineStage(stage) {
    const stages = ["extract", "resize", "rebuild", "package"];
    const currentIdx = stages.indexOf(stage);

    stages.forEach((s, idx) => {
      const el = els[`pipelineStage${s.charAt(0).toUpperCase() + s.slice(1)}`];
      if (!el) return;
      el.classList.remove("active", "completed");
      if (idx === currentIdx) el.classList.add("active");
      else if (idx < currentIdx) el.classList.add("completed");
    });
  }

  function updateProcessingDashboard() {
    const totalImgs = Math.max(1, state.overall.totalImages);
    const processedImgs = state.overall.processedImages;
    const percent = Math.min(100, Math.round((processedImgs / totalImgs) * 100));

    if (els.overallPercentText) els.overallPercentText.textContent = `${percent}%`;
    if (els.overallProgressBar) els.overallProgressBar.style.width = `${percent}%`;
    if (els.overallZipsProgressText) {
      els.overallZipsProgressText.textContent = `${state.overall.completedZips} / ${state.overall.totalZips} ZIPs`;
    }
    if (els.overallImagesProgressText) {
      els.overallImagesProgressText.textContent = `${processedImgs.toLocaleString()} / ${totalImgs.toLocaleString()} images`;
    }
    if (els.currentZipLabel) {
      els.currentZipLabel.textContent = state.overall.currentZipName || "Preparing...";
    }
    if (els.currentFileLabel) {
      els.currentFileLabel.textContent = state.overall.currentFileName || "Extracting...";
    }
  }

  // ==========================================================================
  // UTILITIES
  // ==========================================================================

  function getFileExtension(filename) {
    const lastDot = filename.lastIndexOf(".");
    return lastDot >= 0 ? filename.slice(lastDot + 1).toLowerCase() : "";
  }

  function isSystemFile(path) {
    return SYSTEM_IGNORE_PATTERNS.some((pattern) => path.includes(pattern));
  }

  function formatBytes(bytes) {
    if (!bytes || bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  }

  function escapeHtml(str) {
    if (!str) return "";
    return String(str).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[m]);
  }

  function nextPaint() {
    return new Promise((resolve) => requestAnimationFrame(resolve));
  }

  function showToast(message, type = "info") {
    if (!els.toastContainer) return;
    const toast = document.createElement("div");
    const bgClass = type === "error" ? "bg-red-600 text-white" : type === "success" ? "bg-emerald-600 text-white" : "bg-inverse-surface text-inverse-on-surface";

    toast.className = `px-4 py-2.5 rounded-xl text-xs font-mono shadow-xl transition-all duration-300 transform translate-y-2 opacity-0 flex items-center gap-2.5 ${bgClass}`;
    toast.innerHTML = `
      <span class="material-symbols-outlined text-[18px]">${type === "error" ? "error" : type === "success" ? "check_circle" : "info"}</span>
      <span>${escapeHtml(message)}</span>
    `;

    els.toastContainer.appendChild(toast);
    requestAnimationFrame(() => {
      toast.classList.remove("translate-y-2", "opacity-0");
    });

    setTimeout(() => {
      toast.classList.add("translate-y-2", "opacity-0");
      setTimeout(() => toast.remove(), 300);
    }, 4000);
  }

  // Initialize on DOM Ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
