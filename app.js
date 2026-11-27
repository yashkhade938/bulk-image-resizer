(function () {
  const state = {
    files: [],
    processing: false,
    hydrating: 0,
    supportProcessing: false,
    totalBytes: 0,
    largeBatchMode: false,
    tableIdsSignature: "",
    tableSettingsSignature: "",
    backendUrl: "",
    backendAvailable: false,
    backendReady: false,
    theme: document.documentElement.dataset.theme === "dark" ? "dark" : "light",
    processingStartedAt: 0,
    activeTool: resolveInitialTool(),
  };

  const els = {
    uploadPanel: document.getElementById("uploadPanel"),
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
    examUploadInput: document.getElementById("examUploadInput"),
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
    uploadModal: document.getElementById("uploadModal"),
    uploadModalProgressState: document.getElementById("uploadModalProgressState"),
    uploadModalSuccessState: document.getElementById("uploadModalSuccessState"),
    uploadModalErrorState: document.getElementById("uploadModalErrorState"),
    uploadModalStatus: document.getElementById("uploadModalStatus"),
    uploadModalCount: document.getElementById("uploadModalCount"),
    uploadModalPercent: document.getElementById("uploadModalPercent"),
    uploadModalBar: document.getElementById("uploadModalBar"),
    uploadModalSuccessMsg: document.getElementById("uploadModalSuccessMsg"),
    uploadModalErrorMsg: document.getElementById("uploadModalErrorMsg"),
    uploadModalDoneBtn: document.getElementById("uploadModalDoneBtn"),
    uploadModalCloseBtn: document.getElementById("uploadModalCloseBtn"),
    supportChaiButton: document.getElementById("supportChaiButton"),
    supportStatus: document.getElementById("supportStatus"),
    themeToggle: document.getElementById("themeToggle"),
    themeToggleLabel: document.getElementById("themeToggleLabel"),
    themeColorMeta: document.querySelector('meta[name="theme-color"]'),
    toolSwitchResizer: document.getElementById("toolSwitchResizer"),
    toolSwitchMatcher: document.getElementById("toolSwitchMatcher"),
    toolSwitchSummary: document.getElementById("toolSwitchSummary"),
    resizerWorkspace: document.getElementById("resizerWorkspace"),
    matcherWorkspace: document.getElementById("matcherWorkspace"),
    photoMatcherFrame: document.getElementById("photoMatcherFrame"),
    topbarCtaLabel: document.getElementById("topbarCtaLabel"),
    heroPrimaryCtaLabel: document.getElementById("heroPrimaryCtaLabel"),
    heroSecondaryCtaLabel: document.getElementById("heroSecondaryCtaLabel"),
  };

  const imageTypes = new Set([
    "image/jpeg",
    "image/jpg",
    "image/pjpeg",
    "image/jfif",
    "image/pjp",
    "image/png",
    "image/webp",
    "image/bmp",
    "image/x-ms-bmp"
  ]);
  const crcTable = buildCrcTable();
  const LARGE_BATCH_THRESHOLD = 50;
  const LARGE_BATCH_TABLE_LIMIT = 30;
  const LOCAL_BACKEND_URL = "http://127.0.0.1:4000";
  const RAZORPAY_KEY_ID = "rzp_test_SafeaC34LAxKgz";
  let refreshScheduled = false;
  let siteClientId = "";
  let heartbeatInterval = null;
  const siteTelemetry = createSiteTelemetry();

  bindEvents();
  initializeTheme();
  initializeToolSwitcher();
  refreshUi();
  registerServiceWorker();
  void initializeBackendMode();
  initializeSiteTelemetry();

  function bindEvents() {
    els.fileInput?.addEventListener("change", (event) => {
      const files = Array.from(event.target.files || []);
      els.fileInput.value = "";
      if (files.length > 0) addFiles(files, false);
    });
    els.zipInput?.addEventListener("change", (event) => {
      const files = Array.from(event.target.files || []);
      els.zipInput.value = "";
      if (files.length > 0) addFiles(files, false);
    });
    els.folderInput?.addEventListener("change", (event) => {
      const files = Array.from(event.target.files || []);
      if (files.length > 0) {
        addFiles(files, true);
      }
      els.folderInput.value = "";
    });
    els.uploadModalDoneBtn?.addEventListener("click", hideUploadModal);
    els.uploadModalCloseBtn?.addEventListener("click", hideUploadModal);
    els.clearAllButton?.addEventListener("click", clearAllFiles);
    els.downloadZipButton?.addEventListener("click", processAndDownload);
    els.supportChaiButton?.addEventListener("click", startSupportCheckout);
    els.themeToggle?.addEventListener("click", toggleTheme);
    els.resizeMode?.addEventListener("change", refreshUi);
    els.formatSelect?.addEventListener("change", refreshUi);
    els.qualityInput?.addEventListener("input", refreshUi);
    els.examUploadInput?.addEventListener("change", () => {
      applyExamUploadPreset();
      refreshUi();
    });

    applyExamUploadPreset();

    [
      els.percentageInput,
      els.maxWidthInput,
      els.maxHeightInput,
      els.longestSideInput,
      els.suffixInput,
      els.noUpscaleInput,
    ].forEach((element) => {
      if (!element) return;
      element.addEventListener("input", refreshUi);
      element.addEventListener("change", refreshUi);
    });

    ["dragenter", "dragover"].forEach((eventName) => {
      els.dropZone?.addEventListener(eventName, (event) => {
        event.preventDefault();
        event.stopPropagation();
        els.dropZone.classList.add("dragover");
      });
    });

    ["dragleave", "drop"].forEach((eventName) => {
      els.dropZone?.addEventListener(eventName, async (event) => {
        event.preventDefault();
        event.stopPropagation();
        els.dropZone.classList.remove("dragover");
        if (eventName === "drop") {
          const droppedFiles = await extractFilesFromDataTransfer(event.dataTransfer);
          if (droppedFiles && droppedFiles.length > 0) {
            addFiles(droppedFiles, droppedFiles.length > 50);
          }
        }
      });
    });

    window.addEventListener("dragover", (e) => e.preventDefault());
    window.addEventListener("drop", (e) => e.preventDefault());

    els.dropZone?.addEventListener("click", (event) => {
      if (event.target.closest("label") || event.target.closest("input") || event.target.closest("button")) {
        return;
      }
      els.fileInput?.click();
    });

    els.dropZone?.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        els.fileInput?.click();
      }
    });

    els.toolSwitchResizer?.addEventListener("click", () => setActiveTool("resizer"));
    els.toolSwitchMatcher?.addEventListener("click", () => setActiveTool("matcher"));
    window.addEventListener("message", handleEmbeddedMatcherMessage);
    window.addEventListener("hashchange", syncToolFromHash);
  }

  async function extractFilesFromDataTransfer(dataTransfer) {
    if (!dataTransfer) return [];

    const items = dataTransfer.items;
    if (items && items.length > 0 && typeof items[0].webkitGetAsEntry === "function") {
      const entryList = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind === "file") {
          const entry = item.webkitGetAsEntry();
          if (entry) entryList.push(entry);
        }
      }
      if (entryList.length > 0) {
        return await scanEntries(entryList);
      }
    }

    return Array.from(dataTransfer.files || []);
  }

  async function scanEntries(entries) {
    const files = [];
    for (const entry of entries) {
      if (!entry) continue;
      if (entry.isFile) {
        const file = await getFileFromEntry(entry);
        if (file) files.push(file);
      } else if (entry.isDirectory) {
        const subFiles = await readDirectoryEntry(entry);
        files.push(...subFiles);
      }
    }
    return files;
  }

  function getFileFromEntry(entry) {
    return new Promise((resolve) => {
      entry.file((f) => resolve(f), () => resolve(null));
    });
  }

  async function readDirectoryEntry(dirEntry) {
    const dirReader = dirEntry.createReader();
    const subEntries = [];
    const readBatch = () => new Promise((resolve) => {
      dirReader.readEntries((results) => {
        if (!results || results.length === 0) {
          resolve(false);
        } else {
          subEntries.push(...results);
          resolve(true);
        }
      }, () => resolve(false));
    });

    let hasMore = true;
    while (hasMore) {
      hasMore = await readBatch();
    }
    return await scanEntries(subEntries);
  }

  function initializeToolSwitcher() {
    applyActiveTool(state.activeTool, { syncHash: false });
  }

  function resolveInitialTool() {
    return "resizer";
  }

  function syncToolFromHash() {
    const nextTool = resolveInitialTool();
    if (nextTool !== state.activeTool) {
      applyActiveTool(nextTool, { syncHash: false });
    }
  }

  function setActiveTool(tool) {
    if (tool !== "matcher" && tool !== "resizer") {
      return;
    }

    applyActiveTool(tool, { syncHash: true });
  }

  function applyActiveTool(tool, options = {}) {
    const syncHash = options.syncHash !== false;
    const isMatcher = tool === "matcher";
    state.activeTool = isMatcher ? "matcher" : "resizer";

    toggleToolButton(els.toolSwitchResizer, !isMatcher);
    toggleToolButton(els.toolSwitchMatcher, isMatcher);

    if (els.resizerWorkspace) {
      els.resizerWorkspace.classList.toggle("hidden", isMatcher);
      els.resizerWorkspace.hidden = isMatcher;
    }

    if (els.matcherWorkspace) {
      els.matcherWorkspace.classList.toggle("hidden", !isMatcher);
      els.matcherWorkspace.hidden = !isMatcher;
    }

    if (isMatcher && els.photoMatcherFrame && !els.photoMatcherFrame.getAttribute("src")) {
      els.photoMatcherFrame.setAttribute("src", els.photoMatcherFrame.dataset.src || "./photo-matcher.html?embed=1");
    }

    if (els.toolSwitchSummary) {
      els.toolSwitchSummary.textContent = isMatcher
        ? "Use one CSV and one folder to generate a matched ZIP without opening a separate page."
        : "Use the resize workspace for images, folders, and ZIP batches with the same workflow already on the website.";
    }

    updateToolCtas(isMatcher);

    if (syncHash) {
      const nextHash = isMatcher ? "#photo-matcher" : "#workspace";
      window.history.replaceState(null, "", nextHash);
    }
  }

  function toggleToolButton(element, isActive) {
    if (!element) {
      return;
    }

    element.classList.toggle("is-active", isActive);
    element.setAttribute("aria-selected", String(isActive));
    element.setAttribute("tabindex", isActive ? "0" : "-1");
  }

  function updateToolCtas(isMatcher) {
    if (els.topbarCtaLabel) {
      els.topbarCtaLabel.textContent = isMatcher ? "Open photo matcher" : "Open resize tool";
      els.topbarCtaLabel.setAttribute("href", isMatcher ? "#matcherWorkspace" : "#dropZone");
    }

    if (els.heroPrimaryCtaLabel) {
      els.heroPrimaryCtaLabel.textContent = isMatcher ? "Start photo matcher" : "Start resizing now";
      els.heroPrimaryCtaLabel.setAttribute("href", isMatcher ? "#matcherWorkspace" : "#dropZone");
    }

    if (els.heroSecondaryCtaLabel) {
      els.heroSecondaryCtaLabel.textContent = isMatcher ? "Go to matcher" : "Go to workspace";
      els.heroSecondaryCtaLabel.setAttribute("href", isMatcher ? "#matcherWorkspace" : "#workspace");
    }
  }

  function handleEmbeddedMatcherMessage(event) {
    if (!event.data || event.data.type !== "yk-photo-matcher-height" || !els.photoMatcherFrame) {
      return;
    }

    const nextHeight = Number(event.data.height);
    if (!Number.isFinite(nextHeight) || nextHeight < 320) {
      return;
    }

    els.photoMatcherFrame.style.height = `${Math.ceil(nextHeight)}px`;
  }

  function showUploadModalProgress(current, total, statusText = "Scanning folder and preparing files...") {
    if (!els.uploadModal) return;
    els.uploadModal.style.display = "flex";
    if (els.uploadModalProgressState) els.uploadModalProgressState.style.display = "block";
    if (els.uploadModalSuccessState) els.uploadModalSuccessState.style.display = "none";
    if (els.uploadModalErrorState) els.uploadModalErrorState.style.display = "none";

    const percent = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;
    if (els.uploadModalStatus) els.uploadModalStatus.textContent = statusText;
    if (els.uploadModalCount) els.uploadModalCount.textContent = `${current.toLocaleString()} / ${total.toLocaleString()} files`;
    if (els.uploadModalPercent) els.uploadModalPercent.textContent = `${percent}%`;
    if (els.uploadModalBar) els.uploadModalBar.style.width = `${percent}%`;
  }

  function showUploadModalSuccess(totalUploaded) {
    if (!els.uploadModal) return;
    els.uploadModal.style.display = "flex";
    if (els.uploadModalProgressState) els.uploadModalProgressState.style.display = "none";
    if (els.uploadModalErrorState) els.uploadModalErrorState.style.display = "none";
    if (els.uploadModalSuccessState) els.uploadModalSuccessState.style.display = "block";
    if (els.uploadModalSuccessMsg) {
      els.uploadModalSuccessMsg.textContent = `${totalUploaded.toLocaleString()} files uploaded successfully.`;
    }
  }

  function showUploadModalError(errorMessage) {
    if (!els.uploadModal) return;
    els.uploadModal.style.display = "flex";
    if (els.uploadModalProgressState) els.uploadModalProgressState.style.display = "none";
    if (els.uploadModalSuccessState) els.uploadModalSuccessState.style.display = "none";
    if (els.uploadModalErrorState) els.uploadModalErrorState.style.display = "block";
    if (els.uploadModalErrorMsg) {
      els.uploadModalErrorMsg.textContent = errorMessage || "An error occurred while uploading files.";
    }
  }

  function hideUploadModal() {
    if (!els.uploadModal) return;
    els.uploadModal.style.display = "none";
  }

  async function addFiles(fileList, isFolder = false) {
    if (!fileList || state.processing) {
      return;
    }

    const incoming = Array.from(fileList);
    if (incoming.length === 0) {
      return;
    }

    const showModal = isFolder || incoming.length >= 15;
    if (showModal) {
      showUploadModalProgress(0, incoming.length, "Uploading Files...");
      await nextPaint();
    }

    try {
      const collectedFiles = [];
      let zipArchiveCount = 0;
      let zipImageCount = 0;
      let zipErrorCount = 0;
      let unsupportedCount = 0;

      const totalIncoming = incoming.length;
      let lastYieldTime = Date.now();

      for (let i = 0; i < totalIncoming; i++) {
        const file = incoming[i];
        if (isZipFile(file)) {
          zipArchiveCount += 1;
          if (showModal) {
            showUploadModalProgress(i, totalIncoming, `Extracting ${file.name}...`);
          }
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

        if (showModal && (i % 20 === 0 || i === totalIncoming - 1 || Date.now() - lastYieldTime > 40)) {
          showUploadModalProgress(i + 1, totalIncoming, "Uploading Files...");
          lastYieldTime = Date.now();
          await nextPaint();
        }
      }

      // Preserve all files: candidate applications for multiple posts are processed independently
      const queuedEntries = collectedFiles.map(createQueuedEntry);
      const wasLargeBatchMode = state.largeBatchMode;
      if (queuedEntries.length > 0) {
        state.files = [...state.files, ...queuedEntries];
        state.totalBytes += queuedEntries.reduce((sum, entry) => sum + entry.size, 0);
        syncBatchMode();
        refreshUi();
        await nextPaint();
      }

      const nextEntries = queuedEntries;

      if (showModal) {
        if (nextEntries.length > 0) {
          showUploadModalSuccess(nextEntries.length);
        } else {
          showUploadModalError(
            unsupportedCount > 0
              ? `No supported image files found. Skipped ${unsupportedCount} non-image files.`
              : "No valid files were uploaded."
          );
        }
      }

      if (zipErrorCount > 0 && nextEntries.length === 0) {
        showMessage(`Could not open ${zipErrorCount} ZIP archive${zipErrorCount === 1 ? "" : "s"}. Try extracting it manually.`, "error");
      } else if (unsupportedCount > 0 && nextEntries.length === 0) {
        showMessage(`Skipped ${unsupportedCount} unsupported file${unsupportedCount === 1 ? "" : "s"}.`, "error");
      } else {
        hideMessage();
      }

      syncTelemetryState({
        lastAction: nextEntries.length > 0 ? "Files added" : "Upload skipped",
      });

      if (nextEntries.length > 0) {
        recordSiteEvent("batch_loaded", {
          filesAdded: nextEntries.length,
          totalFiles: state.files.length,
          totalBytes: state.totalBytes,
          largeBatchMode: state.largeBatchMode,
          zipArchives: zipArchiveCount,
          zipImages: zipImageCount,
        });
      }
    } catch (err) {
      console.error(err);
      if (showModal && els.uploadModal) {
        els.uploadModalProgressState?.classList.add("hidden");
        els.uploadModalSuccessState?.classList.add("hidden");
        els.uploadModalErrorState?.classList.remove("hidden");
        if (els.uploadModalErrorMsg) {
          els.uploadModalErrorMsg.textContent = err.message || "Failed to upload folder files.";
        }
      }
    } finally {
      els.fileInput.value = "";
      els.zipInput.value = "";
      els.folderInput.value = "";
      refreshUi();
    }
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
    syncTelemetryState({
      lastAction: "Queue cleared",
    });
    recordSiteEvent("queue_cleared", {
      filesLoaded: 0,
      totalBytes: 0,
    });
    refreshUi();
  }

  function refreshUi() {
    const settings = getSettings();
    const isQualityVisible = settings.outputFormat !== "png";
    const isBackgroundVisible = settings.outputFormat === "jpeg";
    const hasFiles = state.files.length > 0;

    els.qualityValue.textContent = String(settings.quality);
    els.qualityField.classList.toggle("hidden", !isQualityVisible);
    els.backgroundField.classList.toggle("hidden", !isBackgroundVisible);
    els.percentageFields.classList.toggle("hidden", settings.mode !== "percentage");
    els.fitFields.classList.toggle("hidden", settings.mode !== "fit");
    els.longestFields.classList.toggle("hidden", settings.mode !== "longest");
    els.formatSelect.disabled = settings.examUpload;
    els.suffixInput.disabled = settings.examUpload;

    const totalBytes = state.totalBytes;
    const pendingCount = state.files.filter((entry) => !isEntryReady(entry)).length;
    els.filesCount.textContent = String(state.files.length);
    els.originalSize.textContent = formatBytes(totalBytes);
    els.downloadZipButton.disabled = state.processing || state.files.length === 0 || (!state.backendAvailable && !state.largeBatchMode && pendingCount > 0);
    els.clearAllButton.disabled = state.processing || state.files.length === 0;

    if (state.files.length === 0) {
      els.outputHint.textContent = "Add images to see details";
    } else if (settings.examUpload) {
      els.outputHint.textContent = "Exam ZIP mode: JPG files at the ZIP root with original base filenames.";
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

    if (els.uploadPanel) {
      els.uploadPanel.classList.toggle("upload-panel-active", hasFiles);
    }

    if (els.supportChaiButton) {
      els.supportChaiButton.disabled = state.supportProcessing;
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
        <div class="empty-row p-12 text-center text-on-surface-variant italic border-2 border-dashed border-surface-variant rounded-2xl flex flex-col items-center justify-center my-auto">
          <span class="material-symbols-outlined text-[48px] text-primary mb-2">cloud_upload</span>
          <h3 class="font-headline-md text-on-surface mb-1">Drop images here or click 'Add Images'</h3>
          <p class="font-body-sm text-on-surface-variant">Files are processed 100% locally in your browser.</p>
        </div>
      `;
      return;
    }

    const visibleEntries = state.largeBatchMode ? state.files.slice(0, LARGE_BATCH_TABLE_LIMIT) : state.files;
    const rows = visibleEntries
      .map((entry, index) => {
        const target = isEntryReady(entry) ? calculateTargetDimensions(entry, settings) : null;
        const previewMarkup = state.largeBatchMode
          ? `<div class="w-full h-full bg-surface-container flex items-center justify-center font-mono text-xs text-on-surface-variant">${String(index + 1).padStart(2, "0")}</div>`
          : `<img class="w-full h-full object-cover" src="${ensurePreviewUrl(entry)}" alt="${escapeHtml(entry.name)} preview" />`;
        return `
          <div class="grid grid-cols-[48px_1fr_100px_130px_90px] gap-4 items-center px-4 py-3 bg-surface-container-lowest hover:bg-surface-container-low rounded-xl shadow-xs hover:shadow-md transition-all group border border-outline-variant/30" data-entry-id="${entry.id}">
            <div class="w-12 h-12 rounded-lg bg-surface-container-highest overflow-hidden shrink-0 relative border border-outline-variant/20">
              ${previewMarkup}
            </div>
            <div class="min-w-0 flex flex-col justify-center">
              <span class="font-body text-sm font-semibold text-on-surface truncate">${escapeHtml(entry.name)}</span>
              <span class="font-mono text-on-surface-variant truncate text-[11px] mt-0.5" data-original-for="${entry.id}">${isEntryReady(entry) ? `${entry.width} × ${entry.height} px` : "Loading..."}</span>
            </div>
            <div class="text-right font-mono text-on-surface-variant text-xs">${formatBytes(entry.size)}</div>
            <div class="text-right flex flex-col items-end justify-center font-mono text-xs font-bold text-primary" data-output-for="${entry.id}">${target ? `${target.width} × ${target.height} px` : "-"}</div>
            <div class="flex justify-end">
              <span class="px-2.5 py-1 bg-secondary-container text-on-secondary-container rounded-full font-label text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 border border-outline-variant/30" data-status-for="${entry.id}">
                <span class="w-1.5 h-1.5 rounded-full bg-primary inline-block"></span> ${escapeHtml(entry.status)}
              </span>
            </div>
          </div>
        `;
      })
      .join("");

    const overflowRow =
      state.largeBatchMode && state.files.length > visibleEntries.length
        ? `
        <div class="p-3 bg-primary/10 text-primary rounded-xl text-center text-xs font-mono">Showing first ${visibleEntries.length} of ${state.files.length} files. Full batch will export cleanly.</div>
      `
        : "";

    els.fileTableBody.innerHTML = `${rows}${overflowRow}`;
  }

  function updateEntryStatus(entry) {
    const statusElement = els.fileTableBody.querySelector(`[data-status-for="${entry.id}"]`);
    if (!statusElement) {
      return;
    }

    statusElement.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-primary inline-block"></span> ${escapeHtml(entry.status)}`;
  }

  function updateEntryRow(entry, settings) {
    updateEntryStatus(entry);

    const originalCell = els.fileTableBody.querySelector(`[data-original-for="${entry.id}"]`);
    const outputCell = els.fileTableBody.querySelector(`[data-output-for="${entry.id}"]`);
    if (originalCell) {
      originalCell.textContent = isEntryReady(entry) ? `${entry.width} × ${entry.height} px` : "-";
    }
    if (outputCell) {
      const target = isEntryReady(entry) ? calculateTargetDimensions(entry, settings) : null;
      outputCell.textContent = target ? `${target.width} × ${target.height} px` : "-";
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

    const batchValidationError = validateExportBatch(settings);
    if (batchValidationError) {
      showMessage(batchValidationError, "error");
      return;
    }

    hideMessage();
    state.processing = true;
    state.processingStartedAt = Date.now();
    els.progressShell.classList.remove("hidden");
    setProgress(state.largeBatchMode ? "Starting Chrome batch processing..." : "Preparing photos...", 0, state.files.length);
    els.downloadZipButton.disabled = true;
    syncTelemetryState({
      processing: true,
      lastAction: "Processing started",
    });
    recordSiteEvent("processing_started", {
      mode: "browser",
      filesLoaded: state.files.length,
      totalBytes: state.totalBytes,
      largeBatchMode: state.largeBatchMode,
      outputFormat: settings.outputFormat,
    });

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
            setProgress("Processing photos...", processedCount, state.files.length);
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
      const zipBlob = await createZip(zipEntries);
      const zipName = makeZipName();
      downloadBlob(zipBlob, zipName);

      const summary = `${succeededCount} file${succeededCount === 1 ? "" : "s"} exported${failedCount ? `, ${failedCount} failed` : ""}`;
      els.lastExport.textContent = `${summary} | ${formatBytes(processedTotalBytes)}`;
      showMessage(`Finished. ${summary}.`, failedCount > 0 ? "error" : "info");
      syncTelemetryState({
        processing: false,
        lastAction: "Export finished",
        lastExportSummary: summary,
      });
      recordSiteEvent("processing_completed", {
        mode: "browser",
        succeededCount,
        failedCount,
        totalBytes: processedTotalBytes,
        summary,
      });
    } catch (error) {
      console.error(error);
      showMessage(error.message || "The batch could not be exported.", "error");
      syncTelemetryState({
        processing: false,
        lastAction: "Export failed",
      });
      recordSiteEvent("processing_failed", {
        mode: "browser",
        message: error.message || "The batch could not be exported.",
        filesLoaded: state.files.length,
      });
    } finally {
      state.processing = false;
      state.processingStartedAt = 0;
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

    if (typeof window !== "undefined" && window.location) {
      const protocol = window.location.protocol;
      const hostname = window.location.hostname;
      const isLocalHost = hostname === "127.0.0.1" || hostname === "localhost";
      const isLocalFile = protocol === "file:";

      if (isLocalFile) {
        return LOCAL_BACKEND_URL;
      }

      if (isLocalHost && window.location.port !== "4000") {
        return window.location.origin || LOCAL_BACKEND_URL;
      }

      return window.location.origin;
    }

    return LOCAL_BACKEND_URL;
  }

  async function processWithBackend(settings) {
    hideMessage();
    state.processing = true;
    state.processingStartedAt = Date.now();
    els.progressShell.classList.remove("hidden");
    els.downloadZipButton.disabled = true;
    const totalFiles = state.files.length;
    setProgress("Initializing batch on server...", 0, totalFiles);
    syncTelemetryState({
      processing: true,
      lastAction: "Server upload initialized",
    });
    recordSiteEvent("processing_started", {
      mode: "backend",
      filesLoaded: totalFiles,
      totalBytes: state.totalBytes,
      largeBatchMode: state.largeBatchMode,
      outputFormat: settings.outputFormat,
    });

    try {
      // Step 1: Initialize Job on Server
      const initRes = await fetchWithTimeout(`${state.backendUrl}/api/jobs/init`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          totalFiles,
          settings: {
            resizeMode: settings.mode,
            percentage: settings.percentage,
            maxWidth: settings.maxWidth,
            maxHeight: settings.maxHeight,
            longestSide: settings.longestSide,
            outputFormat: settings.outputFormat,
            quality: settings.quality,
            noUpscale: settings.noUpscale,
            suffix: settings.suffix,
            background: settings.jpegBackground,
            examUpload: settings.examUpload,
          },
        }),
      }, 30000);

      if (!initRes.ok) {
        throw new Error(await readErrorMessage(initRes, "The server could not initialize this batch."));
      }

      const { jobId } = await initRes.json();

      // Step 2: Upload Files in Byte-Size-Aware Controlled Chunks (Safe 3.5MB Payload Budget)
      const MAX_CHUNK_BYTES = 3.5 * 1024 * 1024; // 3.5 MB safe payload ceiling
      const MAX_CHUNK_FILES = 50;

      const chunks = [];
      let currentChunk = [];
      let currentBytes = 0;

      for (const entry of state.files) {
        const fileSize = Number(entry.file?.size || entry.size || 0);
        if (currentChunk.length > 0 && (currentBytes + fileSize > MAX_CHUNK_BYTES || currentChunk.length >= MAX_CHUNK_FILES)) {
          chunks.push(currentChunk);
          currentChunk = [];
          currentBytes = 0;
        }
        currentChunk.push(entry);
        currentBytes += fileSize;
      }
      if (currentChunk.length > 0) {
        chunks.push(currentChunk);
      }

      async function uploadChunkWithRetry(chunk, chunkIdx, maxRetries = 3) {
        let attempt = 0;
        while (attempt < maxRetries) {
          try {
            attempt++;
            const formData = new FormData();
            for (const entry of chunk) {
              formData.append("images", entry.file, entry.name);
            }

            const chunkRes = await fetchWithTimeout(`${state.backendUrl}/api/jobs/${jobId}/chunk`, {
              method: "POST",
              headers: { "Accept": "application/json" },
              body: formData,
            }, 120000);

            if (!chunkRes.ok) {
              const errMsg = await readErrorMessage(chunkRes, `Server returned HTTP ${chunkRes.status}`);
              throw new Error(errMsg);
            }

            return await chunkRes.json();
          } catch (err) {
            console.warn(`Chunk ${chunkIdx + 1} attempt ${attempt} failed:`, err.message);
            if (attempt >= maxRetries) {
              throw new Error(`Failed to upload chunk ${chunkIdx + 1} (${chunk.length} photos): ${err.message}`);
            }
            await wait(1000 * attempt);
          }
        }
      }

      // Controlled parallel chunk upload streams (2 concurrent streams for maximum stability)
      const UPLOAD_CONCURRENCY = Math.min(2, chunks.length);
      let uploadedCount = 0;
      let chunkPointer = 0;

      async function runUploadWorker() {
        while (chunkPointer < chunks.length) {
          const currentIdx = chunkPointer++;
          const chunk = chunks[currentIdx];
          await uploadChunkWithRetry(chunk, currentIdx);
          uploadedCount += chunk.length;
          setProgress(
            `Uploading: ${uploadedCount.toLocaleString()} / ${totalFiles.toLocaleString()} uploaded`,
            uploadedCount,
            totalFiles
          );
          await nextPaint();
        }
      }

      const uploadWorkers = [];
      for (let w = 0; w < UPLOAD_CONCURRENCY; w++) {
        uploadWorkers.push(runUploadWorker());
      }
      await Promise.all(uploadWorkers);

      // Step 3: Trigger Server Processing Queue
      setProgress("Starting server processing queue...", 0, totalFiles);
      const startRes = await fetchWithTimeout(`${state.backendUrl}/api/jobs/${jobId}/start`, {
        method: "POST",
      }, 30000);

      if (!startRes.ok) {
        throw new Error(await readErrorMessage(startRes, "The server could not start the processing queue."));
      }

      // Step 4: Poll Server Job Status
      const finalJob = await waitForBackendJob(jobId);
      syncEntriesFromBackendJob(finalJob);

      if (!finalJob.archive?.downloadPath) {
        throw new Error("The server finished processing, but no ZIP archive was available.");
      }

      setProgress("Downloading ZIP archive...", finalJob.progress.completed, finalJob.progress.total);
      await downloadBackendArchive(finalJob);

      const completedCount = finalJob.counts?.completed || 0;
      const failedCount = finalJob.counts?.failed || 0;
      const summary = `${completedCount.toLocaleString()} photo${completedCount === 1 ? "" : "s"} processed${failedCount ? `, ${failedCount} failed` : ""}`;
      els.lastExport.textContent = `${summary}${finalJob.archive?.size ? ` | ${formatBytes(finalJob.archive.size)}` : ""}`;
      showMessage(`Finished server processing. ${summary}.`, failedCount > 0 ? "error" : "info");
      syncTelemetryState({
        processing: false,
        lastAction: "Server export finished",
        lastExportSummary: summary,
      });
      recordSiteEvent("processing_completed", {
        mode: "backend",
        succeededCount: completedCount,
        failedCount,
        totalBytes: finalJob.archive?.size || 0,
        summary,
      });

      await cleanupBackendJob(finalJob.id);
    } catch (error) {
      console.error(error);
      showMessage(error.message || "The server batch could not be completed.", "error");
      syncTelemetryState({
        processing: false,
        lastAction: "Server batch failed",
      });
      recordSiteEvent("processing_failed", {
        mode: "backend",
        message: error.message || "The server batch could not be completed.",
        filesLoaded: state.files.length,
      });
    } finally {
      state.processing = false;
      state.processingStartedAt = 0;
      els.downloadZipButton.disabled = state.files.length === 0;
      setProgress("Finished", state.files.length, state.files.length);
      refreshUi();
    }
  }

  async function waitForBackendJob(jobId) {
    const startedAt = Date.now();
    const maxWaitMs = 60 * 60 * 1000;

    while (Date.now() - startedAt < maxWaitMs) {
      const response = await fetchWithTimeout(`${state.backendUrl}/api/jobs/${jobId}`, {
        method: "GET",
        cache: "no-store",
      }, 60000);

      if (!response.ok) {
        throw new Error(await readErrorMessage(response, "The server job status could not be loaded."));
      }

      const job = await response.json();
      syncEntriesFromBackendJob(job);

      const completed = job.progress?.completed || 0;
      const total = job.progress?.total || state.files.length;
      const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
      const label = job.progress?.label || `Processing: ${completed.toLocaleString()} / ${total.toLocaleString()} (${pct}%)`;

      setProgress(label, completed, total);

      if (job.status === "completed" || job.status === "completed_with_errors") {
        return job;
      }

      if (job.status === "failed") {
        throw new Error("The server could not complete this batch.");
      }

      await wait(1000);
    }

    throw new Error("The server job took too long to finish.");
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
    const examUpload = Boolean(els.examUploadInput?.checked);
    return {
      mode: els.resizeMode.value,
      percentage: Number(els.percentageInput.value),
      maxWidth: Number(els.maxWidthInput.value),
      maxHeight: Number(els.maxHeightInput.value),
      longestSide: Number(els.longestSideInput.value),
      outputFormat: examUpload ? "jpeg" : els.formatSelect.value,
      quality: Number(els.qualityInput.value),
      suffix: examUpload ? "" : sanitizeSuffix(els.suffixInput.value),
      examUpload,
      noUpscale: els.noUpscaleInput.checked,
      jpegBackground: els.backgroundInput.value,
    };
  }

  function applyExamUploadPreset() {
    if (!els.examUploadInput?.checked) {
      return;
    }

    els.formatSelect.value = "jpeg";
    els.qualityInput.value = "82";
    els.suffixInput.value = "";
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

  function validateExportBatch(_settings) {
    return "";
  }

  function calculateTargetDimensions(entry, settings) {
    const originalWidth = Number(entry.width) || 800;
    const originalHeight = Number(entry.height) || 600;

    let scale = 1;
    if (settings.mode === "percentage") {
      scale = (Number(settings.percentage) || 100) / 100;
    } else if (settings.mode === "fit") {
      const maxW = Number(settings.maxWidth) || 1920;
      const maxH = Number(settings.maxHeight) || 1080;
      scale = Math.min(maxW / originalWidth, maxH / originalHeight);
    } else if (settings.mode === "longest") {
      const longest = Number(settings.longestSide) || 1200;
      scale = longest / Math.max(originalWidth, originalHeight);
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
    if (!Number.isFinite(entry.width) || !Number.isFinite(entry.height)) {
      await hydrateEntry(entry);
    }

    const target = calculateTargetDimensions(entry, settings);
    const outputMime = resolveOutputMime(entry.type, settings.outputFormat);
    const qualityVal = Math.max(0.01, Math.min(1.0, (Number(settings.quality) || 85) / 100));

    const imageBitmap = await decodeBitmapForOutput(entry.file, target);
    const canvas = createCanvas(target.width, target.height);
    const context = canvas.getContext("2d", { alpha: outputMime !== "image/jpeg" });

    if (!context) {
      imageBitmap.close();
      throw new Error(`Could not create a drawing context for ${entry.name}.`);
    }

    if (outputMime === "image/jpeg") {
      context.fillStyle = settings.jpegBackground || "#ffffff";
      context.fillRect(0, 0, target.width, target.height);
    } else {
      context.clearRect(0, 0, target.width, target.height);
    }

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(imageBitmap, 0, 0, target.width, target.height);
    imageBitmap.close();

    const blob = await canvasToBlob(canvas, outputMime, qualityVal);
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
    return `exam-photos-${year}${month}${day}-${hour}${minute}.zip`;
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
    if (typeof createImageBitmap === "function") {
      try {
        const bitmap = await createImageBitmap(file);
        const dimensions = {
          width: bitmap.width || 800,
          height: bitmap.height || 600,
        };
        bitmap.close();
        return dimensions;
      } catch (_e) {}
    }

    return new Promise((resolve) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve({
          width: img.naturalWidth || img.width || 800,
          height: img.naturalHeight || img.height || 600,
        });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({ width: 800, height: 600 });
      };
      img.src = url;
    });
  }

  let fileIdCounter = 0;

  function createQueuedEntry(file) {
    return {
      id: `f_${++fileIdCounter}_${file.size}`,
      key: `${file.name}-${file.size}-${file.lastModified}`,
      file,
      name: file.name,
      size: file.size,
      type: file.type || mimeFromPath(file.name),
      width: null,
      height: null,
      previewUrl: "",
      status: "Ready",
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
    if (!file) return false;
    if (imageTypes.has(file.type)) {
      return true;
    }
    const extension = getLowercaseExtension(file.name);
    return extension === "jpg" || extension === "jpeg" || extension === "png" || extension === "webp" || extension === "jfif" || extension === "bmp";
  }

  function isZipFile(file) {
    if (!file) return false;
    const type = (file.type || "").toLowerCase();
    const extension = getLowercaseExtension(file.name);
    return type.includes("zip") || extension === "zip";
  }

  function getLowercaseExtension(fileName) {
    const lastDot = fileName.lastIndexOf(".");
    return lastDot >= 0 ? fileName.slice(lastDot + 1).toLowerCase() : "";
  }

  async function extractZipImages(zipFile) {
    const zipBytes = new Uint8Array(await zipFile.arrayBuffer());

    if (typeof fflate !== "undefined" && typeof fflate.unzip === "function") {
      return new Promise((resolve) => {
        fflate.unzip(zipBytes, (err, unzipped) => {
          if (!err && unzipped) {
            const imageFiles = [];
            for (const [rawPath, bytes] of Object.entries(unzipped)) {
              if (rawPath.endsWith("/") || rawPath.includes("__MACOSX") || rawPath.startsWith(".")) {
                continue;
              }
              if (!isSupportedImagePath(rawPath)) {
                continue;
              }
              const leafName = rawPath.split(/[\\/]/).pop() || rawPath;
              imageFiles.push(
                new File([bytes], leafName, {
                  type: mimeFromPath(leafName),
                  lastModified: zipFile.lastModified || Date.now(),
                })
              );
            }
            resolve(imageFiles);
            return;
          }
          // Fallback parser
          unzipEntries(zipBytes).then((entries) => {
            const fallbackFiles = [];
            for (const entry of entries) {
              if (!isSupportedImagePath(entry.name) || entry.name.includes("__MACOSX")) continue;
              const leafName = entry.name.split(/[\\/]/).pop() || entry.name;
              fallbackFiles.push(
                new File([entry.bytes], leafName, {
                  type: mimeFromPath(leafName),
                  lastModified: zipFile.lastModified || Date.now(),
                })
              );
            }
            resolve(fallbackFiles);
          }).catch(() => resolve([]));
        });
      });
    }

    const zipEntries = await unzipEntries(zipBytes);
    const imageFiles = [];
    for (const entry of zipEntries) {
      if (!isSupportedImagePath(entry.name) || entry.name.includes("__MACOSX")) {
        continue;
      }
      const leafName = entry.name.split(/[\\/]/).pop() || entry.name;
      imageFiles.push(
        new File([entry.bytes], leafName, {
          type: mimeFromPath(leafName),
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
    return extension === "jpg" || extension === "jpeg" || extension === "png" || extension === "webp" || extension === "jfif" || extension === "bmp";
  }

  function mimeFromPath(path) {
    const extension = getLowercaseExtension(path);
    if (extension === "jpg" || extension === "jpeg" || extension === "jfif") {
      return "image/jpeg";
    }
    if (extension === "png") {
      return "image/png";
    }
    if (extension === "bmp") {
      return "image/bmp";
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
    els.messageBar.classList.remove("hidden", "error", "success");
    if (kind === "error") {
      els.messageBar.classList.add("error");
    } else if (kind === "success") {
      els.messageBar.classList.add("success");
    }
  }

  function hideMessage() {
    els.messageBar.textContent = "";
    els.messageBar.classList.add("hidden");
    els.messageBar.classList.remove("error", "success");
  }

  function setProgress(label, current, total) {
    const ratio = total === 0 ? 0 : current / total;
    els.progressLabel.textContent = label;
    els.progressMeta.textContent = `${Math.min(current, total)} / ${total}`;
    els.progressFill.style.width = `${Math.min(100, Math.max(0, ratio * 100))}%`;
    syncTelemetryState({
      processing: state.processing,
      progressLabel: label,
      progressCompleted: Math.min(current, total),
      progressTotal: total,
    });
  }

  async function startSupportCheckout() {
    if (state.supportProcessing) {
      return;
    }

    state.supportProcessing = true;
    refreshUi();
    setSupportStatus("Opening Razorpay checkout...");

    try {
      await loadRazorpayCheckout();

      const orderResponse = await fetch("/api/razorpay-order", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: CHAI_SUPPORT_AMOUNT,
          currency: "INR",
          receipt: `chai_${Date.now()}`,
        }),
      });

      if (!orderResponse.ok) {
        throw new Error(await readErrorMessage(orderResponse, "Could not create a Razorpay order."));
      }

      const order = await orderResponse.json();
      const checkout = new window.Razorpay({
        key: RAZORPAY_KEY_ID,
        amount: order.amount,
        currency: order.currency,
        name: "YK Photo Resize",
        description: "Buy the developer a chai",
        order_id: order.id,
        theme: {
          color: "#dd5d36",
        },
        handler: async function (response) {
          try {
            const verifyResponse = await fetch("/api/razorpay-verify", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify(response),
            });

            if (!verifyResponse.ok) {
              throw new Error(await readErrorMessage(verifyResponse, "Payment verification failed."));
            }

            setSupportStatus("Payment completed in Razorpay test mode.");
            showMessage("Thank you. Razorpay test checkout completed successfully.", "success");
          } catch (error) {
            console.error(error);
            setSupportStatus("Payment was received, but verification failed.");
            showMessage(error.message || "Payment verification failed.", "error");
          } finally {
            state.supportProcessing = false;
            refreshUi();
          }
        },
        modal: {
          ondismiss: function () {
            state.supportProcessing = false;
            setSupportStatus("Checkout closed. You can try again anytime.");
            refreshUi();
          },
        },
        prefill: {
          name: "YK Photo Resize Supporter",
        },
        notes: {
          purpose: "Developer support",
        },
      });

      checkout.open();
    } catch (error) {
      console.error(error);
      setSupportStatus("Razorpay checkout could not start.");
      showMessage(error.message || "Razorpay checkout could not start.", "error");
      state.supportProcessing = false;
      refreshUi();
    }
  }

  function setSupportStatus(text) {
    if (!els.supportStatus) {
      return;
    }
    els.supportStatus.textContent = text;
  }

  function loadRazorpayCheckout() {
    if (window.Razorpay) {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const existingScript = document.querySelector('script[data-razorpay-checkout="true"]');
      if (existingScript) {
        existingScript.addEventListener("load", () => resolve(), { once: true });
        existingScript.addEventListener("error", () => reject(new Error("Razorpay checkout failed to load.")), { once: true });
        return;
      }

      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      script.dataset.razorpayCheckout = "true";
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Razorpay checkout failed to load."));
      document.head.append(script);
    });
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

  async function createZip(entries) {
    if (typeof fflate !== "undefined") {
      return createZipWithFflate(entries);
    }
    return createZipFallback(entries);
  }

  async function createZipWithFflate(entries) {
    const fileMap = {};
    const seenCount = new Map();
    for (const entry of entries) {
      const rawName = getZipEntryName(entry.name);
      let finalName = rawName;
      if (fileMap[finalName]) {
        const count = (seenCount.get(rawName) || 1) + 1;
        seenCount.set(rawName, count);
        const lastDot = rawName.lastIndexOf(".");
        if (lastDot > 0) {
          finalName = `${rawName.slice(0, lastDot)}_${count}${rawName.slice(lastDot)}`;
        } else {
          finalName = `${rawName}_${count}`;
        }
      } else {
        seenCount.set(rawName, 1);
      }
      const data = entry.data instanceof Uint8Array ? entry.data : new Uint8Array(entry.data);
      fileMap[finalName] = [data, { level: 6, mtime: new Date(entry.lastModified || Date.now()) }];
    }
    return new Promise((resolve, reject) => {
      fflate.zip(fileMap, { level: 6 }, (err, data) => {
        if (err) {
          reject(err);
        } else {
          resolve(new Blob([data], { type: "application/zip" }));
        }
      });
    });
  }

  async function createZipFallback(entries) {
    let offset = 0;
    const fileParts = [];
    const centralParts = [];
    const seenCount = new Map();

    for (const entry of entries) {
      const rawName = getZipEntryName(entry.name);
      let finalName = rawName;
      if (seenCount.has(rawName)) {
        const count = seenCount.get(rawName) + 1;
        seenCount.set(rawName, count);
        const lastDot = rawName.lastIndexOf(".");
        if (lastDot > 0) {
          finalName = `${rawName.slice(0, lastDot)}_${count}${rawName.slice(lastDot)}`;
        } else {
          finalName = `${rawName}_${count}`;
        }
      } else {
        seenCount.set(rawName, 1);
      }

      const nameBytes = new TextEncoder().encode(finalName);
      const data = entry.data instanceof Uint8Array ? entry.data : new Uint8Array(entry.data);
      const dateBits = toDosDateTime(entry.lastModified);
      const crc = crc32(data);
      const usesUtf8 = /[^\x20-\x7e]/.test(new TextDecoder().decode(nameBytes));
      const flags = usesUtf8 ? 0x0800 : 0;

      // Local file header — store uncompressed (method 0) for maximum compatibility
      const localHeader = new Uint8Array(30);
      const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 0x04034b50, true); // signature
      lv.setUint16(4, 20, true);          // version needed: 2.0
      lv.setUint16(6, flags, true);       // general purpose bit flag
      lv.setUint16(8, 0, true);           // compression: stored
      lv.setUint16(10, dateBits.time, true);
      lv.setUint16(12, dateBits.date, true);
      lv.setUint32(14, crc >>> 0, true);  // CRC-32
      lv.setUint32(18, data.length, true); // compressed size = uncompressed (stored)
      lv.setUint32(22, data.length, true); // uncompressed size
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);           // extra field length

      fileParts.push(localHeader, nameBytes, data);

      // Central directory entry
      const centralHeader = new Uint8Array(46);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014b50, true);  // signature
      cv.setUint16(4, 0x0014, true);      // version made by: 2.0, OS=0 (Windows/DOS)
      cv.setUint16(6, 20, true);          // version needed: 2.0
      cv.setUint16(8, flags, true);
      cv.setUint16(10, 0, true);          // compression: stored
      cv.setUint16(12, dateBits.time, true);
      cv.setUint16(14, dateBits.date, true);
      cv.setUint32(16, crc >>> 0, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);  // extra field length
      cv.setUint16(32, 0, true);  // file comment length
      cv.setUint16(34, 0, true);  // disk number start
      cv.setUint16(36, 0, true);  // internal file attributes
      cv.setUint32(38, 0x20, true); // external file attributes: FILE_ATTRIBUTE_ARCHIVE
      cv.setUint32(42, offset, true); // relative offset of local header

      centralParts.push(centralHeader, nameBytes);
      offset += localHeader.length + nameBytes.length + data.length;
    }

    const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);
    const endRecord = new Uint8Array(22);
    const ev = new DataView(endRecord.buffer);
    ev.setUint32(0, 0x06054b50, true); // end of central directory signature
    ev.setUint16(4, 0, true);  // disk number
    ev.setUint16(6, 0, true);  // disk with central dir
    ev.setUint16(8, entries.length, true);  // entries on this disk
    ev.setUint16(10, entries.length, true); // total entries
    ev.setUint32(12, centralSize, true);    // size of central directory
    ev.setUint32(16, offset, true);         // offset of central directory
    ev.setUint16(20, 0, true); // comment length

    return new Blob([...fileParts, ...centralParts, endRecord], { type: "application/zip" });
  }

  function getZipEntryName(fileName) {
    // Extract leaf name only — files go at ZIP root (no subdirectory).
    // Strip characters forbidden in ZIP filenames on Windows.
    const leafName = String(fileName || "image.jpg").split(/[\\/]/).pop() || "image.jpg";
    return leafName.replace(/[\u0000-\u001f<>:"|?*\\]/g, "-");
  }

  function getOrCreateSiteSessionId() {
    if (!siteClientId) {
      try {
        siteClientId = sessionStorage.getItem("yk_workstation_client_id") || "";
        if (!siteClientId) {
          siteClientId = `ws_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
          sessionStorage.setItem("yk_workstation_client_id", siteClientId);
        }
      } catch (_e) {
        siteClientId = `ws_${Date.now()}`;
      }
    }
    return siteClientId;
  }

  function createSiteTelemetry() {
    return {
      clientId: getOrCreateSiteSessionId(),
      lastHeartbeat: 0
    };
  }

  function initializeSiteTelemetry() {
    getOrCreateSiteSessionId();
    sendHeartbeat();
    if (!heartbeatInterval) {
      heartbeatInterval = setInterval(sendHeartbeat, 15000);
    }
  }

  function sendHeartbeat() {
    try {
      const speed = getCurrentProcessingSpeed();
      const payload = {
        clientId: getOrCreateSiteSessionId(),
        isProcessing: Boolean(state.processing),
        queuedCount: state.files.length,
        currentSpeed: speed,
        activeTool: state.activeTool || "workspace"
      };

      fetch("/api/telemetry/heartbeat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        keepalive: true
      }).catch(() => {});
    } catch (_e) {}
  }

  function getTelemetrySnapshot() {
    return {
      clientId: getOrCreateSiteSessionId(),
      queued: state.files.length,
      processing: state.processing,
      speed: getCurrentProcessingSpeed()
    };
  }

  function getCurrentProcessingSpeed() {
    if (!state.processing || !state.processingStartedAt) {
      return 0;
    }

    const elapsedMinutes = Math.max((Date.now() - state.processingStartedAt) / 60000, 1 / 60);
    const completed = Number(els.progressMeta.textContent.split("/")[0] || 0);
    return Math.round(completed / elapsedMinutes);
  }

  function syncTelemetryState(extraState, force) {
    sendHeartbeat();
  }

  function recordSiteEvent(type, data = {}) {
    try {
      const user = window.authClient?.user || null;
      let eventPayload = null;

      if (type === "processing_completed") {
        eventPayload = {
          type: "batch_completed",
          data: {
            userId: user?.id || "anonymous_curator",
            email: user?.email || "anonymous_curator",
            count: data.succeededCount || state.files.length || 0,
            fileCount: data.succeededCount || state.files.length || 0,
            originalSize: formatBytes(state.totalBytes || 0),
            compressedSize: formatBytes(data.totalBytes || 0),
            savingsPercent: state.totalBytes > 0 && data.totalBytes > 0 
              ? `${Math.max(0, Math.round(((state.totalBytes - data.totalBytes) / state.totalBytes) * 100))}%`
              : "Optimized",
            fileName: data.fileName || makeZipName(),
            durationMs: state.processingStartedAt ? (Date.now() - state.processingStartedAt) : 0
          }
        };
      } else if (type === "photo_matcher_sync") {
        eventPayload = {
          type: "photo_matcher_sync",
          data: {
            userId: user?.id || "anonymous_curator",
            email: user?.email || "anonymous_curator",
            matchedCount: data.matchedCount || 0
          }
        };
      }

      if (eventPayload) {
        fetch("/api/telemetry/event", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(eventPayload),
          keepalive: true
        }).catch(() => {});
      }
    } catch (_e) {}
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
