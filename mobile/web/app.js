(function () {
  const state = {
    files: [],
    processing: false,
    hydrating: 0,
    totalBytes: 0,
    largeBatchMode: false,
    tableIdsSignature: "",
    tableSettingsSignature: "",
    backendUrl: "",
    backendAvailable: false,
    backendReady: false,
    theme: document.documentElement.dataset.theme === "dark" ? "dark" : "light",
  };

  const els = {
    dropZone: document.getElementById("dropZone"),
    fileInput: document.getElementById("fileInput"),
    zipInput: document.getElementById("zipInput"),
    folderInput: document.getElementById("folderInput"),
    resizeMode: document.getElementById("resizeMode"),
    percentageFields: document.getElementById("percentageFields"),
    fitFields: document.getElementById("fitFields"),
    longestFields: document.getElementById("longestFields"),
    percentageInput: document.getElementById("percentageInput"),
    maxWidthInput: document.getElementById("maxWidthInput"),
    maxHeightInput: document.getElementById("maxHeightInput"),
    longestSideInput: document.getElementById("longestSideInput"),
    formatSelect: document.getElementById("formatSelect"),
    qualityField: document.getElementById("qualityField"),
    qualityInput: document.getElementById("qualityInput"),
    qualityValue: document.getElementById("qualityValue"),
    suffixInput: document.getElementById("suffixInput"),
    backgroundField: document.getElementById("backgroundField"),
    backgroundInput: document.getElementById("backgroundInput"),
    noUpscaleInput: document.getElementById("noUpscaleInput"),
    clearAllButton: document.getElementById("clearAllButton"),
    downloadZipButton: document.getElementById("downloadZipButton"),
    filesCount: document.getElementById("filesCount"),
    originalSize: document.getElementById("originalSize"),
    outputHint: document.getElementById("outputHint"),
    lastExport: document.getElementById("lastExport"),
    fileTableBody: document.getElementById("fileTableBody"),
    messageBar: document.getElementById("messageBar"),
    progressShell: document.getElementById("progressShell"),
    progressLabel: document.getElementById("progressLabel"),
    progressMeta: document.getElementById("progressMeta"),
    progressFill: document.getElementById("progressFill"),
    backendModeText: document.getElementById("backendModeText"),
    themeToggle: document.getElementById("themeToggle"),
    themeToggleLabel: document.getElementById("themeToggleLabel"),
    themeColorMeta: document.querySelector('meta[name="theme-color"]'),
  };

  const imageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
  const crcTable = buildCrcTable();
  const LARGE_BATCH_THRESHOLD = 600;
  const LARGE_BATCH_TABLE_LIMIT = 80;
  const LOCAL_BACKEND_URL = "http://127.0.0.1:4000";
  let refreshScheduled = false;

  bindEvents();
  initializeTheme();
  refreshUi();
  registerServiceWorker();
  void initializeBackendMode();

  function bindEvents() {
    els.fileInput.addEventListener("change", (event) => addFiles(event.target.files));
    els.zipInput.addEventListener("change", (event) => addFiles(event.target.files));
    els.folderInput.addEventListener("change", (event) => addFiles(event.target.files));
    els.clearAllButton.addEventListener("click", clearAllFiles);
    els.downloadZipButton.addEventListener("click", processAndDownload);
    els.themeToggle?.addEventListener("click", toggleTheme);
    els.resizeMode.addEventListener("change", refreshUi);
    els.formatSelect.addEventListener("change", refreshUi);
    els.qualityInput.addEventListener("input", refreshUi);

    [
      els.percentageInput,
      els.maxWidthInput,
      els.maxHeightInput,
      els.longestSideInput,
      els.suffixInput,
      els.noUpscaleInput,
    ].forEach((element) => {
      element.addEventListener("input", refreshUi);
      element.addEventListener("change", refreshUi);
    });

    ["dragenter", "dragover"].forEach((eventName) => {
      els.dropZone.addEventListener(eventName, (event) => {
        event.preventDefault();
        els.dropZone.classList.add("dragover");
      });
    });

    ["dragleave", "drop"].forEach((eventName) => {
      els.dropZone.addEventListener(eventName, (event) => {
        event.preventDefault();
        if (eventName === "drop") {
          const droppedFiles = event.dataTransfer ? event.dataTransfer.files : [];
          addFiles(droppedFiles);
        }
        els.dropZone.classList.remove("dragover");
      });
    });

    els.dropZone.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        els.fileInput.click();
      }
    });
  }

  async function addFiles(fileList) {
    if (!fileList || state.processing) {
      return;
    }

    const incoming = Array.from(fileList);
    const collectedFiles = [];
    let zipArchiveCount = 0;
    let zipImageCount = 0;
    let zipErrorCount = 0;
    let unsupportedCount = 0;

    for (const file of incoming) {
      if (isZipFile(file)) {
        zipArchiveCount += 1;
        try {
          const extractedFiles = await extractZipImages(file);
          zipImageCount += extractedFiles.length;
          collectedFiles.push(...extractedFiles);
        } catch (error) {
          console.error(error);
          zipErrorCount += 1;
        }
        continue;
      }

      if (!isSupportedImageFile(file)) {
        unsupportedCount += 1;
        continue;
      }

      collectedFiles.push(file);
    }

    const uniqueFiles = [];
    const seenKeys = new Set(state.files.map((entry) => entry.key));
    for (const file of collectedFiles) {
      const key = `${file.name}-${file.size}-${file.lastModified}`;
      if (seenKeys.has(key)) {
        continue;
      }
      seenKeys.add(key);
      uniqueFiles.push(file);
    }

    const queuedEntries = uniqueFiles.map(createQueuedEntry);
    const wasLargeBatchMode = state.largeBatchMode;
    if (queuedEntries.length > 0) {
      state.files = [...state.files, ...queuedEntries];
      state.totalBytes += queuedEntries.reduce((sum, entry) => sum + entry.size, 0);
      syncBatchMode();
      if (!state.largeBatchMode && !state.backendAvailable) {
        state.hydrating += queuedEntries.length;
      }
      refreshUi();
      await nextPaint();
    }

    let nextEntries = queuedEntries;
    if (!state.largeBatchMode && !state.backendAvailable && queuedEntries.length > 0) {
      const hydratedEntries = await mapWithConcurrency(queuedEntries, getHydrationConcurrency(), async (entry) => {
        try {
          await hydrateEntry(entry);
          entry.status = "Ready";
          updateEntryRow(entry, getSettings());
          return entry;
        } catch (error) {
          console.error(error);
          unsupportedCount += 1;
          entry.status = "Error";
          removeEntry(entry.id);
          return null;
        } finally {
          state.hydrating = Math.max(0, state.hydrating - 1);
          scheduleUiRefresh();
        }
      });

      nextEntries = hydratedEntries.filter(Boolean);
    }

    const messages = [];
    if (nextEntries.length > 0) {
      messages.push(`Added ${nextEntries.length} image${nextEntries.length === 1 ? "" : "s"}.`);
    }
    if (unsupportedCount > 0) {
      messages.push(`Skipped ${unsupportedCount} unsupported file${unsupportedCount === 1 ? "" : "s"}.`);
    }
    if (zipArchiveCount > 0) {
      messages.push(`Opened ${zipArchiveCount} ZIP archive${zipArchiveCount === 1 ? "" : "s"} and found ${zipImageCount} image${zipImageCount === 1 ? "" : "s"}.`);
    }
    if (zipErrorCount > 0) {
      messages.push(`Could not open ${zipErrorCount} ZIP archive${zipErrorCount === 1 ? "" : "s"}. Try extracting it manually.`);
    }
    if (!wasLargeBatchMode && state.largeBatchMode && nextEntries.length > 0) {
      messages.push(`Large batch mode is on for faster loading and export.`);
    }

    if (messages.length > 0) {
      const shouldShowError = (unsupportedCount > 0 || zipErrorCount > 0) && nextEntries.length === 0;
      showMessage(messages.join(" "), shouldShowError ? "error" : "info");
    }

    els.fileInput.value = "";
    els.zipInput.value = "";
    els.folderInput.value = "";
    refreshUi();
  }

  function clearAllFiles() {
    if (state.processing) {
      return;
    }

    state.files.forEach(revokePreviewUrl);
    state.files = [];
    state.hydrating = 0;
    state.totalBytes = 0;
    state.largeBatchMode = false;
    state.tableIdsSignature = "";
    hideMessage();
    refreshUi();
  }

  function refreshUi() {
    const settings = getSettings();
    const isQualityVisible = settings.outputFormat !== "png";
    const isBackgroundVisible = settings.outputFormat === "jpeg";

    els.qualityValue.textContent = String(settings.quality);
    els.qualityField.classList.toggle("hidden", !isQualityVisible);
    els.backgroundField.classList.toggle("hidden", !isBackgroundVisible);
    els.percentageFields.classList.toggle("hidden", settings.mode !== "percentage");
    els.fitFields.classList.toggle("hidden", settings.mode !== "fit");
    els.longestFields.classList.toggle("hidden", settings.mode !== "longest");

    const totalBytes = state.totalBytes;
    const pendingCount = state.files.filter((entry) => !isEntryReady(entry)).length;
    els.filesCount.textContent = String(state.files.length);
    els.originalSize.textContent = formatBytes(totalBytes);
    els.downloadZipButton.disabled = state.processing || state.files.length === 0 || (!state.backendAvailable && !state.largeBatchMode && pendingCount > 0);
    els.clearAllButton.disabled = state.processing || state.files.length === 0;

    if (state.files.length === 0) {
      els.outputHint.textContent = "Add images to see details";
    } else if (state.backendAvailable) {
      els.outputHint.textContent = "Server batch mode is ready for larger jobs.";
    } else if (state.largeBatchMode) {
      const visibleRows = Math.min(LARGE_BATCH_TABLE_LIMIT, state.files.length);
      els.outputHint.textContent = `Large batch mode on. Showing ${visibleRows} files for speed.`;
    } else if (pendingCount > 0) {
      els.outputHint.textContent = "Batch preview updates automatically";
    } else {
      const sample = state.files[0];
      const target = calculateTargetDimensions(sample, settings);
      els.outputHint.textContent = `${target.width} x ${target.height} sample output`;
    }

    const idsSignature = state.files.map((entry) => entry.id).join("|");
    const settingsSignature = getTableSettingsSignature(settings);
    if (idsSignature !== state.tableIdsSignature || settingsSignature !== state.tableSettingsSignature) {
      renderTable(settings);
      state.tableIdsSignature = idsSignature;
      state.tableSettingsSignature = settingsSignature;
    }

    if (els.backendModeText) {
      els.backendModeText.textContent = state.backendAvailable ? "Connected local backend" : "Browser resize mode";
    }
  }

  function initializeTheme() {
    applyTheme(state.theme, false);
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) {
      return;
    }

    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./service-worker.js").catch((error) => {
        console.warn("Service worker registration failed.", error);
      });
    });
  }

  function toggleTheme() {
    const nextTheme = state.theme === "dark" ? "light" : "dark";
    applyTheme(nextTheme, true);
  }

  function applyTheme(theme, persist) {
    state.theme = theme === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = state.theme;

    if (persist) {
      try {
        localStorage.setItem("yk-theme", state.theme);
      } catch (error) {
        console.warn("Could not save theme preference.", error);
      }
    }

    if (els.themeToggle) {
      const isDark = state.theme === "dark";
      els.themeToggle.setAttribute("aria-pressed", String(isDark));
      els.themeToggleLabel.textContent = isDark ? "Light mode" : "Dark mode";
    }

    if (els.themeColorMeta) {
      els.themeColorMeta.setAttribute("content", state.theme === "dark" ? "#08131d" : "#edf6ff");
    }
  }

  function renderTable(settings) {
    if (state.files.length === 0) {
      els.fileTableBody.innerHTML = `
        <tr class="empty-row">
          <td colspan="5">No images added yet.</td>
        </tr>
      `;
      return;
    }

    const visibleEntries = state.largeBatchMode ? state.files.slice(0, LARGE_BATCH_TABLE_LIMIT) : state.files;
    const rows = visibleEntries
      .map((entry, index) => {
        const target = isEntryReady(entry) ? calculateTargetDimensions(entry, settings) : null;
        const previewMarkup = state.largeBatchMode
          ? `<div class="preview-placeholder">${String(index + 1).padStart(2, "0")}</div>`
          : `<img class="preview-thumb" src="${ensurePreviewUrl(entry)}" alt="${escapeHtml(entry.name)} preview" />`;
        return `
          <tr data-entry-id="${entry.id}">
            <td>${previewMarkup}</td>
            <td>
              <div class="file-name">${escapeHtml(entry.name)}</div>
              <div class="file-meta">${formatBytes(entry.size)} | ${prettyType(entry.type)}</div>
            </td>
            <td data-original-for="${entry.id}">${isEntryReady(entry) ? `${entry.width} x ${entry.height}` : "-"}</td>
            <td data-output-for="${entry.id}">${target ? `${target.width} x ${target.height}` : "-"}</td>
            <td><span class="status-pill ${getStatusClass(entry.status)}" data-status-for="${entry.id}">${escapeHtml(entry.status)}</span></td>
          </tr>
        `;
      })
      .join("");

    const overflowRow =
      state.largeBatchMode && state.files.length > visibleEntries.length
        ? `
        <tr class="table-limit-row">
          <td colspan="5">Showing the first ${visibleEntries.length} of ${state.files.length} files for speed. The full batch still processes and exports.</td>
        </tr>
      `
        : "";

    els.fileTableBody.innerHTML = `${rows}${overflowRow}`;
  }

  function updateEntryStatus(entry) {
    const statusElement = els.fileTableBody.querySelector(`[data-status-for="${entry.id}"]`);
    if (!statusElement) {
      return;
    }

    statusElement.textContent = entry.status;
    statusElement.className = `status-pill ${getStatusClass(entry.status)}`.trim();
  }

  function updateEntryRow(entry, settings) {
    updateEntryStatus(entry);

    const originalCell = els.fileTableBody.querySelector(`[data-original-for="${entry.id}"]`);
    const outputCell = els.fileTableBody.querySelector(`[data-output-for="${entry.id}"]`);
    if (originalCell) {
      originalCell.textContent = isEntryReady(entry) ? `${entry.width} x ${entry.height}` : "-";
    }
    if (outputCell) {
      const target = isEntryReady(entry) ? calculateTargetDimensions(entry, settings) : null;
      outputCell.textContent = target ? `${target.width} x ${target.height}` : "-";
    }
  }

  function getStatusClass(status) {
    if (status === "Done") {
      return "done";
    }
    if (status === "Error") {
      return "error";
    }
    if (status === "Added" || status === "Loading" || status === "Processing") {
      return "pending";
    }
    return "";
  }

  async function processAndDownload() {
    if (state.processing || state.files.length === 0) {
      return;
    }

    if (!state.backendAvailable && !state.largeBatchMode && state.files.some((entry) => !isEntryReady(entry))) {
      showMessage("Please wait a second and try again.", "info");
      return;
    }

    const settings = getSettings();
    const validationError = validateSettings(settings);
    if (validationError) {
      showMessage(validationError, "error");
      return;
    }

    if (state.backendAvailable) {
      await processWithBackend(settings);
      return;
    }

    hideMessage();
    state.processing = true;
    els.progressShell.classList.remove("hidden");
    setProgress(state.largeBatchMode ? "Starting large batch..." : "Preparing batch...", 0, state.files.length);
    els.downloadZipButton.disabled = true;

    let processedCount = 0;

    try {
      const exportResults = await mapWithConcurrency(
        state.files,
        getProcessingConcurrency(),
        async (entry) => {
          try {
            if (!isEntryReady(entry)) {
              entry.status = "Loading";
              updateEntryStatus(entry);
              await hydrateEntry(entry);
              updateEntryRow(entry, settings);
            }

            entry.status = "Processing";
            updateEntryStatus(entry);
            const result = await renderOutput(entry, settings);
            entry.status = "Done";
            return {
              name: result.fileName,
              data: result.bytes,
              lastModified: entry.file.lastModified,
            };
          } catch (error) {
            entry.status = "Error";
            console.error(error);
            return null;
          } finally {
            processedCount += 1;
            updateEntryStatus(entry);
            setProgress(`Processing photos...`, processedCount, state.files.length);
          }
        },
      );

      const zipEntries = exportResults.filter(Boolean);
      const processedTotalBytes = zipEntries.reduce((sum, entry) => sum + entry.data.length, 0);

      const failedCount = state.files.filter((entry) => entry.status === "Error").length;
      const succeededCount = zipEntries.length;

      if (succeededCount === 0) {
        throw new Error("No images could be processed.");
      }

      setProgress("Building ZIP archive...", state.files.length, state.files.length);
      const zipBlob = createZip(zipEntries);
      const zipName = makeZipName();
      downloadBlob(zipBlob, zipName);

      const summary = `${succeededCount} file${succeededCount === 1 ? "" : "s"} exported${failedCount ? `, ${failedCount} failed` : ""}`;
      els.lastExport.textContent = `${summary} | ${formatBytes(processedTotalBytes)}`;
      showMessage(`Finished. ${summary}.`, failedCount > 0 ? "error" : "info");
    } catch (error) {
      console.error(error);
      showMessage(error.message || "The batch could not be exported.", "error");
    } finally {
      state.processing = false;
      els.downloadZipButton.disabled = state.files.length === 0;
      setProgress("Finished", state.files.length, state.files.length);
      refreshUi();
    }
  }

  async function initializeBackendMode() {
    const configuredUrl = getConfiguredBackendUrl();
    if (!configuredUrl) {
      state.backendReady = true;
      refreshUi();
      return;
    }

    state.backendUrl = configuredUrl;

    try {
      const response = await fetchWithTimeout(`${configuredUrl}/api/health`, {
        method: "GET",
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(`Backend health check failed with ${response.status}.`);
      }

      state.backendAvailable = true;
    } catch (error) {
      console.warn("Backend not available, staying in browser mode.", error);
      state.backendAvailable = false;
    } finally {
      state.backendReady = true;
      refreshUi();
    }
  }

  function getConfiguredBackendUrl() {
    const metaValue = document.querySelector('meta[name="yk-backend-url"]')?.content?.trim();
    if (metaValue) {
      return metaValue.replace(/\/+$/, "");
    }

    const protocol = window.location.protocol;
    const hostname = window.location.hostname;
    const isLocalHost = hostname === "127.0.0.1" || hostname === "localhost";
    const isLocalFile = protocol === "file:";

    if (isLocalHost || isLocalFile) {
      return LOCAL_BACKEND_URL;
    }

    return "";
  }

  async function processWithBackend(settings) {
    hideMessage();
    state.processing = true;
    els.progressShell.classList.remove("hidden");
    els.downloadZipButton.disabled = true;
    setProgress("Uploading batch...", 0, state.files.length);

    try {
      const formData = buildBackendFormData(settings);
      const createResponse = await fetchWithTimeout(`${state.backendUrl}/api/jobs`, {
        method: "POST",
        body: formData,
      }, 120000);

      if (!createResponse.ok) {
        throw new Error(await readErrorMessage(createResponse, "The backend could not accept this batch."));
      }

      const createdJob = await createResponse.json();
      setProgress("Batch accepted...", 0, state.files.length);

      const finalJob = await waitForBackendJob(createdJob.jobId);
      syncEntriesFromBackendJob(finalJob);

      if (!finalJob.archive?.downloadPath) {
        throw new Error("The backend finished, but no ZIP archive was available.");
      }

      setProgress("Downloading ZIP...", finalJob.progress.completed, finalJob.progress.total);
      await downloadBackendArchive(finalJob);

      const completedCount = finalJob.counts?.completed || 0;
      const failedCount = finalJob.counts?.failed || 0;
      const summary = `${completedCount} file${completedCount === 1 ? "" : "s"} exported${failedCount ? `, ${failedCount} failed` : ""}`;
      els.lastExport.textContent = `${summary}${finalJob.archive?.size ? ` | ${formatBytes(finalJob.archive.size)}` : ""}`;
      showMessage(`Finished through the local backend. ${summary}.`, failedCount > 0 ? "error" : "info");

      await cleanupBackendJob(finalJob.id);
    } catch (error) {
      console.error(error);
      showMessage(error.message || "The backend batch could not be completed.", "error");
    } finally {
      state.processing = false;
      els.downloadZipButton.disabled = state.files.length === 0;
      setProgress("Finished", state.files.length, state.files.length);
      refreshUi();
    }
  }

  function buildBackendFormData(settings) {
    const formData = new FormData();
    formData.append("resizeMode", settings.mode);
    formData.append("percentage", String(settings.percentage));
    formData.append("maxWidth", String(settings.maxWidth));
    formData.append("maxHeight", String(settings.maxHeight));
    formData.append("longestSide", String(settings.longestSide));
    formData.append("outputFormat", settings.outputFormat);
    formData.append("quality", String(settings.quality));
    formData.append("noUpscale", String(settings.noUpscale));
    formData.append("suffix", settings.suffix);
    formData.append("background", settings.jpegBackground);

    for (const entry of state.files) {
      formData.append("images", entry.file, entry.name);
    }

    return formData;
  }

  async function waitForBackendJob(jobId) {
    const startedAt = Date.now();
    const maxWaitMs = 30 * 60 * 1000;

    while (Date.now() - startedAt < maxWaitMs) {
      const response = await fetchWithTimeout(`${state.backendUrl}/api/jobs/${jobId}`, {
        method: "GET",
        cache: "no-store",
      }, 60000);

      if (!response.ok) {
        throw new Error(await readErrorMessage(response, "The backend job could not be loaded."));
      }

      const job = await response.json();
      syncEntriesFromBackendJob(job);
      setProgress(job.progress?.label || "Processing images...", job.progress?.completed || 0, job.progress?.total || state.files.length);

      if (job.status === "completed" || job.status === "completed_with_errors") {
        return job;
      }

      if (job.status === "failed") {
        throw new Error("The backend could not complete this batch.");
      }

      await wait(1200);
    }

    throw new Error("The backend job took too long to finish.");
  }

  function syncEntriesFromBackendJob(job) {
    const fileMap = new Map(job.files.map((file) => [file.originalName, file]));

    for (const entry of state.files) {
      const backendFile = fileMap.get(entry.name);
      if (!backendFile) {
        continue;
      }

      if (backendFile.outputWidth && backendFile.outputHeight) {
        entry.width = backendFile.outputWidth;
        entry.height = backendFile.outputHeight;
      }

      if (backendFile.status === "done") {
        entry.status = "Done";
      } else if (backendFile.status === "error") {
        entry.status = "Error";
      } else {
        entry.status = "Processing";
      }

      updateEntryRow(entry, getSettings());
    }
  }

  async function downloadBackendArchive(job) {
    const response = await fetchWithTimeout(`${state.backendUrl}${job.archive.downloadPath}`, {
      method: "GET",
    }, 120000);

    if (!response.ok) {
      throw new Error(await readErrorMessage(response, "The backend ZIP could not be downloaded."));
    }

    const blob = await response.blob();
    downloadBlob(blob, job.archive.fileName || makeZipName());
  }

  async function cleanupBackendJob(jobId) {
    try {
      await fetchWithTimeout(`${state.backendUrl}/api/jobs/${jobId}`, {
        method: "DELETE",
      }, 15000);
    } catch (error) {
      console.warn("Could not clean up backend job.", error);
    }
  }

  async function readErrorMessage(response, fallbackMessage) {
    try {
      const payload = await response.json();
      return payload.error || fallbackMessage;
    } catch (error) {
      return fallbackMessage;
    }
  }

  function fetchWithTimeout(resource, options, timeoutMs) {
    const timeout = timeoutMs || 4000;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeout);

    return fetch(resource, {
      ...options,
      signal: controller.signal,
    }).finally(() => {
      window.clearTimeout(timer);
    });
  }

  function wait(ms) {
    return new Promise((resolve) => {
      window.setTimeout(resolve, ms);
    });
  }

  function getSettings() {
    return {
      mode: els.resizeMode.value,
      percentage: Number(els.percentageInput.value),
      maxWidth: Number(els.maxWidthInput.value),
      maxHeight: Number(els.maxHeightInput.value),
      longestSide: Number(els.longestSideInput.value),
      outputFormat: els.formatSelect.value,
      quality: Number(els.qualityInput.value),
      suffix: sanitizeSuffix(els.suffixInput.value),
      noUpscale: els.noUpscaleInput.checked,
      jpegBackground: els.backgroundInput.value,
    };
  }

  function validateSettings(settings) {
    if (settings.mode === "percentage" && (!Number.isFinite(settings.percentage) || settings.percentage <= 0)) {
      return "Percentage must be greater than 0.";
    }

    if (
      settings.mode === "fit" &&
      (!Number.isFinite(settings.maxWidth) || settings.maxWidth <= 0 || !Number.isFinite(settings.maxHeight) || settings.maxHeight <= 0)
    ) {
      return "Fit mode needs both max width and max height.";
    }

    if (settings.mode === "longest" && (!Number.isFinite(settings.longestSide) || settings.longestSide <= 0)) {
      return "Longest side must be greater than 0.";
    }

    return "";
  }

  function calculateTargetDimensions(entry, settings) {
    const originalWidth = entry.width;
    const originalHeight = entry.height;

    let scale = 1;
    if (settings.mode === "percentage") {
      scale = settings.percentage / 100;
    } else if (settings.mode === "fit") {
      scale = Math.min(settings.maxWidth / originalWidth, settings.maxHeight / originalHeight);
    } else if (settings.mode === "longest") {
      scale = settings.longestSide / Math.max(originalWidth, originalHeight);
    }

    if (!Number.isFinite(scale) || scale <= 0) {
      scale = 1;
    }

    if (settings.noUpscale) {
      scale = Math.min(scale, 1);
    }

    return {
      width: Math.max(1, Math.round(originalWidth * scale)),
      height: Math.max(1, Math.round(originalHeight * scale)),
    };
  }

  async function renderOutput(entry, settings) {
    const target = calculateTargetDimensions(entry, settings);
    const outputMime = resolveOutputMime(entry.type, settings.outputFormat);
    if (canUseOriginalFile(entry, target, outputMime)) {
      const arrayBuffer = await entry.file.arrayBuffer();
      return {
        fileName: makeOutputName(entry.name, settings.suffix, outputMime),
        bytes: new Uint8Array(arrayBuffer),
      };
    }

    const imageBitmap = await decodeBitmapForOutput(entry.file, target);
    const canvas = createCanvas(target.width, target.height);
    const context = canvas.getContext("2d", { alpha: outputMime !== "image/jpeg" });

    if (!context) {
      imageBitmap.close();
      throw new Error(`Could not create a drawing context for ${entry.name}.`);
    }

    if (outputMime === "image/jpeg") {
      context.fillStyle = settings.jpegBackground;
      context.fillRect(0, 0, target.width, target.height);
    } else {
      context.clearRect(0, 0, target.width, target.height);
    }

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "medium";
    context.drawImage(imageBitmap, 0, 0, target.width, target.height);
    imageBitmap.close();

    const blob = await canvasToBlob(canvas, outputMime, settings.quality / 100);
    const arrayBuffer = await blob.arrayBuffer();

    return {
      fileName: makeOutputName(entry.name, settings.suffix, outputMime),
      bytes: new Uint8Array(arrayBuffer),
    };
  }

  function resolveOutputMime(originalMime, outputFormat) {
    if (outputFormat === "keep") {
      return imageTypes.has(originalMime) ? originalMime : "image/png";
    }
    if (outputFormat === "jpeg") {
      return "image/jpeg";
    }
    if (outputFormat === "png") {
      return "image/png";
    }
    return "image/webp";
  }

  function makeOutputName(originalName, suffix, mime) {
    const lastDot = originalName.lastIndexOf(".");
    const baseName = lastDot >= 0 ? originalName.slice(0, lastDot) : originalName;
    const ext = mime === "image/jpeg" ? "jpg" : mime === "image/png" ? "png" : "webp";
    return `${baseName}${suffix}.${ext}`;
  }

  function makeZipName() {
    const stamp = new Date();
    const year = stamp.getFullYear();
    const month = String(stamp.getMonth() + 1).padStart(2, "0");
    const day = String(stamp.getDate()).padStart(2, "0");
    const hour = String(stamp.getHours()).padStart(2, "0");
    const minute = String(stamp.getMinutes()).padStart(2, "0");
    return `bulk-resize-${year}${month}${day}-${hour}${minute}.zip`;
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
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error("Canvas export failed."));
          }
        },
        mime,
        quality,
      );
    });
  }

  async function readImageDimensions(file) {
    const bitmap = await createImageBitmap(file);
    const dimensions = {
      width: bitmap.width,
      height: bitmap.height,
    };
    bitmap.close();
    return dimensions;
  }

  function createQueuedEntry(file) {
    return {
      id: crypto.randomUUID(),
      key: `${file.name}-${file.size}-${file.lastModified}`,
      file,
      name: file.name,
      size: file.size,
      type: file.type || mimeFromPath(file.name),
      width: null,
      height: null,
      previewUrl: "",
      status: "Added",
    };
  }

  async function hydrateEntry(entry) {
    const dimensions = await readImageDimensions(entry.file);
    entry.width = dimensions.width;
    entry.height = dimensions.height;
    return entry;
  }

  function getHydrationConcurrency() {
    const hardwareLimit = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 4 : 4;
    return Math.max(3, Math.min(8, hardwareLimit * 2));
  }

  function getProcessingConcurrency() {
    const hardwareLimit = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 4 : 4;
    return Math.max(4, Math.min(state.largeBatchMode ? 8 : 6, hardwareLimit * 2));
  }

  async function mapWithConcurrency(items, concurrency, worker) {
    const results = new Array(items.length);
    let cursor = 0;

    async function runWorker() {
      while (cursor < items.length) {
        const index = cursor;
        cursor += 1;
        results[index] = await worker(items[index], index);
      }
    }

    const runners = Array.from({ length: Math.min(concurrency, items.length || 1) }, () => runWorker());
    await Promise.all(runners);
    return results;
  }

  function canUseOriginalFile(entry, target, outputMime) {
    return entry.width === target.width && entry.height === target.height && entry.type === outputMime;
  }

  function getTableSettingsSignature(settings) {
    return [
      settings.mode,
      settings.percentage,
      settings.maxWidth,
      settings.maxHeight,
      settings.longestSide,
      settings.noUpscale ? "1" : "0",
    ].join("|");
  }

  function isEntryReady(entry) {
    return Number.isFinite(entry.width) && Number.isFinite(entry.height);
  }

  function removeEntry(entryId) {
    const index = state.files.findIndex((entry) => entry.id === entryId);
    if (index < 0) {
      return;
    }

    const [removedEntry] = state.files.splice(index, 1);
    state.totalBytes = Math.max(0, state.totalBytes - removedEntry.size);
    revokePreviewUrl(removedEntry);
    syncBatchMode();
    state.tableIdsSignature = "";
  }

  function prettyType(mime) {
    if (mime === "image/jpeg") {
      return "JPEG";
    }
    if (mime === "image/png") {
      return "PNG";
    }
    if (mime === "image/webp") {
      return "WebP";
    }
    return mime;
  }

  function isSupportedImageFile(file) {
    if (imageTypes.has(file.type)) {
      return true;
    }

    const extension = getLowercaseExtension(file.name);
    return extension === "jpg" || extension === "jpeg" || extension === "png" || extension === "webp";
  }

  function isZipFile(file) {
    return file.type === "application/zip" || getLowercaseExtension(file.name) === "zip";
  }

  function getLowercaseExtension(fileName) {
    const lastDot = fileName.lastIndexOf(".");
    return lastDot >= 0 ? fileName.slice(lastDot + 1).toLowerCase() : "";
  }

  async function extractZipImages(zipFile) {
    const zipBytes = new Uint8Array(await zipFile.arrayBuffer());
    const zipEntries = await unzipEntries(zipBytes);
    const imageFiles = [];

    for (const entry of zipEntries) {
      if (!isSupportedImagePath(entry.name)) {
        continue;
      }

      const fileName = entry.name.split("/").pop() || entry.name;
      imageFiles.push(
        new File([entry.bytes], fileName, {
          type: mimeFromPath(fileName),
          lastModified: zipFile.lastModified,
        }),
      );
    }

    return imageFiles;
  }

  async function unzipEntries(zipBytes) {
    const endRecordOffset = findEndOfCentralDirectory(zipBytes);
    if (endRecordOffset < 0) {
      throw new Error("This ZIP archive could not be read.");
    }

    const archiveView = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
    const totalEntries = archiveView.getUint16(endRecordOffset + 10, true);
    const centralOffset = archiveView.getUint32(endRecordOffset + 16, true);
    let cursor = centralOffset;
    const entries = [];

    for (let index = 0; index < totalEntries; index += 1) {
      if (archiveView.getUint32(cursor, true) !== 0x02014b50) {
        throw new Error("The ZIP directory is corrupted.");
      }

      const flags = archiveView.getUint16(cursor + 8, true);
      const compressionMethod = archiveView.getUint16(cursor + 10, true);
      const compressedSize = archiveView.getUint32(cursor + 20, true);
      const fileNameLength = archiveView.getUint16(cursor + 28, true);
      const extraLength = archiveView.getUint16(cursor + 30, true);
      const commentLength = archiveView.getUint16(cursor + 32, true);
      const localHeaderOffset = archiveView.getUint32(cursor + 42, true);
      const nameBytes = zipBytes.subarray(cursor + 46, cursor + 46 + fileNameLength);
      const fileName = decodeZipText(nameBytes, flags);

      cursor += 46 + fileNameLength + extraLength + commentLength;

      if (fileName.endsWith("/")) {
        continue;
      }

      const localNameLength = archiveView.getUint16(localHeaderOffset + 26, true);
      const localExtraLength = archiveView.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + localNameLength + localExtraLength;
      const compressedBytes = zipBytes.subarray(dataStart, dataStart + compressedSize);
      const bytes = await decompressZipEntry(compressionMethod, compressedBytes);

      entries.push({
        name: fileName,
        bytes,
      });
    }

    return entries;
  }

  function findEndOfCentralDirectory(zipBytes) {
    const minOffset = Math.max(0, zipBytes.length - 65557);
    for (let index = zipBytes.length - 22; index >= minOffset; index -= 1) {
      if (
        zipBytes[index] === 0x50 &&
        zipBytes[index + 1] === 0x4b &&
        zipBytes[index + 2] === 0x05 &&
        zipBytes[index + 3] === 0x06
      ) {
        return index;
      }
    }
    return -1;
  }

  async function decompressZipEntry(compressionMethod, compressedBytes) {
    if (compressionMethod === 0) {
      return compressedBytes.slice();
    }

    if (compressionMethod === 8) {
      if (typeof DecompressionStream === "undefined") {
        throw new Error("Your browser cannot open compressed ZIP entries directly.");
      }

      const decompressedStream = new Blob([compressedBytes])
        .stream()
        .pipeThrough(new DecompressionStream("deflate-raw"));
      const arrayBuffer = await new Response(decompressedStream).arrayBuffer();
      return new Uint8Array(arrayBuffer);
    }

    throw new Error(`ZIP compression method ${compressionMethod} is not supported.`);
  }

  function decodeZipText(nameBytes, flags) {
    const utf8Flag = (flags & 0x0800) !== 0;
    const decoder = new TextDecoder(utf8Flag ? "utf-8" : "windows-1252");
    return decoder.decode(nameBytes);
  }

  function isSupportedImagePath(path) {
    const extension = getLowercaseExtension(path);
    return extension === "jpg" || extension === "jpeg" || extension === "png" || extension === "webp";
  }

  function mimeFromPath(path) {
    const extension = getLowercaseExtension(path);
    if (extension === "jpg" || extension === "jpeg") {
      return "image/jpeg";
    }
    if (extension === "png") {
      return "image/png";
    }
    return "image/webp";
  }

  function sanitizeSuffix(value) {
    return value.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "");
  }

  function escapeHtml(value) {
    return value
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function formatBytes(bytes) {
    if (bytes === 0) {
      return "0 B";
    }

    const units = ["B", "KB", "MB", "GB"];
    let value = bytes;
    let unitIndex = 0;
    while (value >= 1024 && unitIndex < units.length - 1) {
      value /= 1024;
      unitIndex += 1;
    }
    return `${value.toFixed(value >= 10 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
  }

  function showMessage(text, kind) {
    els.messageBar.textContent = text;
    els.messageBar.classList.remove("hidden", "error");
    if (kind === "error") {
      els.messageBar.classList.add("error");
    }
  }

  function hideMessage() {
    els.messageBar.textContent = "";
    els.messageBar.classList.add("hidden");
    els.messageBar.classList.remove("error");
  }

  function setProgress(label, current, total) {
    const ratio = total === 0 ? 0 : current / total;
    els.progressLabel.textContent = label;
    els.progressMeta.textContent = `${Math.min(current, total)} / ${total}`;
    els.progressFill.style.width = `${Math.min(100, Math.max(0, ratio * 100))}%`;
  }

  async function decodeBitmapForOutput(file, target) {
    try {
      return await createImageBitmap(file, {
        resizeWidth: target.width,
        resizeHeight: target.height,
        resizeQuality: "high",
      });
    } catch (error) {
      return createImageBitmap(file);
    }
  }

  function ensurePreviewUrl(entry) {
    if (!entry.previewUrl) {
      entry.previewUrl = URL.createObjectURL(entry.file);
    }
    return entry.previewUrl;
  }

  function revokePreviewUrl(entry) {
    if (!entry.previewUrl) {
      return;
    }
    URL.revokeObjectURL(entry.previewUrl);
    entry.previewUrl = "";
  }

  function syncBatchMode() {
    const nextLargeBatchMode = state.files.length >= LARGE_BATCH_THRESHOLD;
    if (nextLargeBatchMode === state.largeBatchMode) {
      return;
    }

    state.largeBatchMode = nextLargeBatchMode;
    if (nextLargeBatchMode) {
      state.files.forEach(revokePreviewUrl);
    }
    state.tableIdsSignature = "";
    state.tableSettingsSignature = "";
  }

  function scheduleUiRefresh() {
    if (refreshScheduled) {
      return;
    }

    refreshScheduled = true;
    requestAnimationFrame(() => {
      refreshScheduled = false;
      refreshUi();
    });
  }

  function nextPaint() {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }

  function downloadBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function createZip(entries) {
    let offset = 0;
    const fileParts = [];
    const centralParts = [];

    for (const entry of entries) {
      const nameBytes = new TextEncoder().encode(entry.name);
      const dateBits = toDosDateTime(entry.lastModified);
      const crc = crc32(entry.data);

      const localHeader = writeUint8Array(30);
      const localView = new DataView(localHeader.buffer);
      localView.setUint32(0, 0x04034b50, true);
      localView.setUint16(4, 20, true);
      localView.setUint16(6, 0x0800, true);
      localView.setUint16(8, 0, true);
      localView.setUint16(10, dateBits.time, true);
      localView.setUint16(12, dateBits.date, true);
      localView.setUint32(14, crc >>> 0, true);
      localView.setUint32(18, entry.data.length, true);
      localView.setUint32(22, entry.data.length, true);
      localView.setUint16(26, nameBytes.length, true);
      localView.setUint16(28, 0, true);

      fileParts.push(localHeader, nameBytes, entry.data);

      const centralHeader = writeUint8Array(46);
      const centralView = new DataView(centralHeader.buffer);
      centralView.setUint32(0, 0x02014b50, true);
      centralView.setUint16(4, 20, true);
      centralView.setUint16(6, 20, true);
      centralView.setUint16(8, 0x0800, true);
      centralView.setUint16(10, 0, true);
      centralView.setUint16(12, dateBits.time, true);
      centralView.setUint16(14, dateBits.date, true);
      centralView.setUint32(16, crc >>> 0, true);
      centralView.setUint32(20, entry.data.length, true);
      centralView.setUint32(24, entry.data.length, true);
      centralView.setUint16(28, nameBytes.length, true);
      centralView.setUint16(30, 0, true);
      centralView.setUint16(32, 0, true);
      centralView.setUint16(34, 0, true);
      centralView.setUint16(36, 0, true);
      centralView.setUint32(38, 0, true);
      centralView.setUint32(42, offset, true);

      centralParts.push(centralHeader, nameBytes);
      offset += localHeader.length + nameBytes.length + entry.data.length;
    }

    const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
    const endRecord = writeUint8Array(22);
    const endView = new DataView(endRecord.buffer);
    endView.setUint32(0, 0x06054b50, true);
    endView.setUint16(4, 0, true);
    endView.setUint16(6, 0, true);
    endView.setUint16(8, entries.length, true);
    endView.setUint16(10, entries.length, true);
    endView.setUint32(12, centralSize, true);
    endView.setUint32(16, offset, true);
    endView.setUint16(20, 0, true);

    return new Blob([...fileParts, ...centralParts, endRecord], {
      type: "application/zip",
    });
  }

  function buildCrcTable() {
    const table = new Uint32Array(256);
    for (let index = 0; index < 256; index += 1) {
      let current = index;
      for (let bit = 0; bit < 8; bit += 1) {
        current = (current & 1) !== 0 ? 0xedb88320 ^ (current >>> 1) : current >>> 1;
      }
      table[index] = current >>> 0;
    }
    return table;
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let index = 0; index < bytes.length; index += 1) {
      crc = crcTable[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function writeUint8Array(length) {
    return new Uint8Array(length);
  }

  function toDosDateTime(lastModified) {
    const date = new Date(lastModified || Date.now());
    const year = Math.max(1980, date.getFullYear());
    const month = date.getMonth() + 1;
    const day = date.getDate();
    const hours = date.getHours();
    const minutes = date.getMinutes();
    const seconds = Math.floor(date.getSeconds() / 2);

    return {
      date: ((year - 1980) << 9) | (month << 5) | day,
      time: (hours << 11) | (minutes << 5) | seconds,
    };
  }
})();
