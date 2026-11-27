(function () {
  const state = {
    csvFile: null,
    photoFiles: [],
    results: [],
    reportCsv: "",
    processing: false,
  };

  const els = {
    form: document.getElementById("matcherForm"),
    csvInput: document.getElementById("csvInput"),
    photosInput: document.getElementById("photosInput"),
    matchColumnInput: document.getElementById("matchColumnInput"),
    outputNameColumnInput: document.getElementById("outputNameColumnInput"),
    extensionsInput: document.getElementById("extensionsInput"),
    outputNameInput: document.getElementById("outputNameInput"),
    hasHeaderInput: document.getElementById("hasHeaderInput"),
    fallbackContainsInput: document.getElementById("fallbackContainsInput"),
    keepOriginalNamesInput: document.getElementById("keepOriginalNamesInput"),
    examUploadInput: document.getElementById("examUploadInput"),
    matchButton: document.getElementById("matchButton"),
    resetButton: document.getElementById("matcherResetButton"),
    downloadReportButton: document.getElementById("downloadReportButton"),
    messageBar: document.getElementById("matcherMessageBar"),
    rowsCount: document.getElementById("matcherRowsCount"),
    photosCount: document.getElementById("matcherPhotosCount"),
    matchedCount: document.getElementById("matcherMatchedCount"),
    issuesCount: document.getElementById("matcherIssuesCount"),
    resultsBody: document.getElementById("matcherResultsBody"),
  };

  const crcTable = buildCrcTable();
  const isEmbedded =
    document.documentElement.dataset.embedMode === "true" ||
    window.location.search.includes("embed=1") ||
    window.self !== window.top;

  bindEvents();
  initializeEmbedBridge();
  refreshSummary();

  function bindEvents() {
    els.csvInput.addEventListener("change", () => {
      state.csvFile = els.csvInput.files[0] || null;
      refreshSummary();
    });

    els.photosInput.addEventListener("change", () => {
      state.photoFiles = Array.from(els.photosInput.files || []);
      refreshSummary();
    });

    els.form.addEventListener("submit", handleMatch);
    els.resetButton.addEventListener("click", resetForm);
    els.downloadReportButton.addEventListener("click", downloadReport);
  }

  function initializeEmbedBridge() {
    if (!isEmbedded) {
      return;
    }

    const notifyParentHeight = () => {
      const height = Math.max(document.body.scrollHeight, document.documentElement.scrollHeight);
      window.parent.postMessage(
        {
          type: "yk-photo-matcher-height",
          height,
        },
        "*"
      );
    };

    const scheduleHeightUpdate = () => {
      window.requestAnimationFrame(notifyParentHeight);
    };

    window.addEventListener("load", scheduleHeightUpdate);
    window.addEventListener("resize", scheduleHeightUpdate);

    const resizeObserver = new ResizeObserver(scheduleHeightUpdate);
    resizeObserver.observe(document.body);

    scheduleHeightUpdate();
  }

  async function handleMatch(event) {
    event.preventDefault();
    if (state.processing) {
      return;
    }

    if (!state.csvFile) {
      showMessage("Choose one CSV file first.", "error");
      return;
    }

    if (!state.photoFiles.length) {
      showMessage("Choose the full photo folder before matching.", "error");
      return;
    }

    state.processing = true;
    els.matchButton.disabled = true;
    els.matchButton.textContent = "Matching...";
    showMessage("Matching CSV rows with photo filenames in your browser...", "info");

    try {
      const settings = getSettings();
      const csvText = await state.csvFile.text();
      const rows = parseCsv(csvText);
      const dataRows = settings.hasHeader ? rows.slice(1) : rows.slice();
      const indexedPhotos = buildPhotoIndex(state.photoFiles, settings.extensions);
      const results = buildMatches(dataRows, indexedPhotos, settings);

      state.results = results;
      state.reportCsv = buildReportCsv(results);
      renderResults(results);
      refreshSummary(dataRows.length);

      const matchedResults = results.filter((result) => result.status === "Matched");
      if (!matchedResults.length) {
        showMessage("No matched files were found. Review the report and your CSV/photo names.", "error");
        return;
      }

      const zipEntries = await mapWithConcurrency(
        matchedResults,
        getExportConcurrency(),
        (result) => createPhotoZipEntry(result, settings),
      );

      const duplicateName = findDuplicateZipName(zipEntries);
      if (duplicateName) {
        throw new Error(`Duplicate matched filename "${duplicateName}". Each exam-upload image must have a unique filename.`);
      }

      const zipBlob = await createZip(zipEntries);
      downloadBlob(zipBlob, `${sanitizeBaseName(settings.outputName || "exam_photos")}.zip`);

      try {
        fetch("/api/telemetry/event", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "photo_matcher_sync",
            data: {
              userId: window.authClient?.user?.id || "anonymous_curator",
              email: window.authClient?.user?.email || "anonymous_curator",
              matchedCount: matchedResults.length,
              totalRows: dataRows.length
            }
          }),
          keepalive: true
        }).catch(() => {});
      } catch (_e) {}

      const ambiguousCount = results.filter((result) => result.status === "Ambiguous").length;
      const missingCount = results.filter((result) => result.status === "Missing").length;
      showMessage(
        `Created exam ZIP with ${matchedResults.length} JPG image file${matchedResults.length === 1 ? "" : "s"}. The CSV report is available as a separate download.${missingCount || ambiguousCount ? ` ${missingCount} missing, ${ambiguousCount} ambiguous.` : ""}`,
        "success"
      );
      els.downloadReportButton.disabled = false;
    } catch (error) {
      console.error(error);
      showMessage(error.message || "The matcher could not finish this batch.", "error");
    } finally {
      state.processing = false;
      els.matchButton.disabled = false;
      els.matchButton.textContent = "Create exam-ready ZIP";
    }
  }

  function getSettings() {
    return {
      matchColumn: Math.max(1, Number(els.matchColumnInput.value || 1)),
      outputNameColumn: Math.max(0, Number(els.outputNameColumnInput.value || 0)),
      extensions: parseExtensions(els.extensionsInput.value),
      outputName: els.outputNameInput.value.trim() || "matched_photos",
      hasHeader: els.hasHeaderInput.checked,
      fallbackContains: els.fallbackContainsInput.checked,
      keepOriginalNames: els.keepOriginalNamesInput.checked,
      examUpload: els.examUploadInput.checked,
    };
  }

  function parseExtensions(value) {
    const list = value
      .split(",")
      .map((item) => item.trim().toLowerCase().replace(/^\./, ""))
      .filter(Boolean);
    return new Set(list.length ? list : ["jpg", "jpeg", "png", "webp"]);
  }

  function buildPhotoIndex(files, extensions) {
    const photos = files
      .filter((file) => extensions.has(getExtension(file.name)) && isSupportedImageFile(file))
      .map((file) => {
        const relativePath = file.webkitRelativePath || file.name;
        const baseName = file.name.replace(/\.[^.]+$/, "");
        return {
          file,
          relativePath,
          fileName: file.name,
          baseName,
          normalizedName: normalizeMatchValue(baseName),
        };
      });

    const exactMap = new Map();
    photos.forEach((photo) => {
      const bucket = exactMap.get(photo.normalizedName) || [];
      bucket.push(photo);
      exactMap.set(photo.normalizedName, bucket);
    });

    return { photos, exactMap };
  }

  function buildMatches(rows, indexedPhotos, settings) {
    const usedOutputNames = new Map();

    return rows.map((row, index) => {
      const rowNumber = index + 1 + (settings.hasHeader ? 1 : 0);
      const matchValue = String(row[settings.matchColumn - 1] || "").trim();
      const normalizedValue = normalizeMatchValue(matchValue);
      const outputSource =
        settings.outputNameColumn > 0
          ? String(row[settings.outputNameColumn - 1] || "").trim()
          : matchValue;

      if (!matchValue) {
        return {
          rowNumber,
          matchValue: "",
          matchedFileName: "",
          outputName: "",
          status: "Missing",
          note: "Match column is empty.",
        };
      }

      let candidates = indexedPhotos.exactMap.get(normalizedValue) || [];
      let matchMode = "exact";

      if (!candidates.length && settings.fallbackContains) {
        candidates = indexedPhotos.photos.filter(
          (photo) =>
            photo.normalizedName.includes(normalizedValue) ||
            normalizedValue.includes(photo.normalizedName)
        );
        matchMode = "fallback";
      }

      if (!candidates.length) {
        return {
          rowNumber,
          matchValue,
          matchedFileName: "",
          outputName: "",
          status: "Missing",
          note: "No matching file found.",
        };
      }

      if (candidates.length > 1) {
        return {
          rowNumber,
          matchValue,
          matchedFileName: candidates.slice(0, 3).map((item) => item.fileName).join(", "),
          outputName: "",
          status: "Ambiguous",
          note: `${candidates.length} possible matches found (${matchMode}).`,
        };
      }

      const matched = candidates[0];
      const desiredName = settings.keepOriginalNames
        ? matched.fileName
        : makeUniqueOutputName(
            `${sanitizeBaseName(outputSource || matchValue || matched.baseName)}.${getExtension(matched.fileName)}`,
            usedOutputNames
          );

      return {
        rowNumber,
        matchValue,
        matchedFileName: matched.fileName,
        outputName: desiredName,
        status: "Matched",
        note: matchMode === "fallback" ? "Matched with partial-name fallback." : "Matched successfully.",
        file: matched.file,
      };
    });
  }

  function makeUniqueOutputName(fileName, usedOutputNames) {
    const dotIndex = fileName.lastIndexOf(".");
    const base = dotIndex >= 0 ? fileName.slice(0, dotIndex) : fileName;
    const extension = dotIndex >= 0 ? fileName.slice(dotIndex) : "";
    const key = `${base}${extension}`.toLowerCase();
    const current = usedOutputNames.get(key) || 0;
    usedOutputNames.set(key, current + 1);
    if (current === 0) {
      return `${base}${extension}`;
    }
    return `${base}-${current + 1}${extension}`;
  }

  function buildReportCsv(results) {
    const header = ["row_number", "match_value", "matched_file", "output_name", "status", "note"];
    const lines = [header.map(csvEscape).join(",")];

    results.forEach((result) => {
      lines.push(
        [
          result.rowNumber,
          result.matchValue,
          result.matchedFileName,
          result.outputName,
          result.status,
          result.note,
        ]
          .map(csvEscape)
          .join(",")
      );
    });

    return lines.join("\r\n");
  }

  function csvEscape(value) {
    const text = String(value == null ? "" : value);
    if (/[",\r\n]/.test(text)) {
      return `"${text.replace(/"/g, "\"\"")}"`;
    }
    return text;
  }

  function renderResults(results) {
    if (!results.length) {
      els.resultsBody.innerHTML = '<tr class="empty-row"><td colspan="5">No matching results yet.</td></tr>';
      return;
    }

    const MAX_VISIBLE = 50;
    const visibleResults = results.slice(0, MAX_VISIBLE);

    const rows = visibleResults
      .map((result) => {
        const statusClass =
          result.status === "Matched"
            ? "matcher-status-success"
            : result.status === "Ambiguous"
              ? "matcher-status-warning"
              : "matcher-status-error";

        return `
          <tr>
            <td>${result.rowNumber}</td>
            <td>${escapeHtml(result.matchValue || "—")}</td>
            <td>${escapeHtml(result.matchedFileName || "—")}</td>
            <td>${escapeHtml(result.outputName || "—")}</td>
            <td><span class="matcher-status ${statusClass}">${escapeHtml(result.status)}</span><br><small>${escapeHtml(result.note)}</small></td>
          </tr>
        `;
      })
      .join("");

    const overflowNote = results.length > MAX_VISIBLE
      ? `<tr><td colspan="5" style="text-align: center; font-style: italic; color: var(--color-on-surface-variant); padding: 12px;">Showing first ${MAX_VISIBLE} of ${results.length.toLocaleString()} matching records. Full dataset will export in ZIP and CSV report.</td></tr>`
      : "";

    els.resultsBody.innerHTML = `${rows}${overflowNote}`;
  }

  function refreshSummary(rowCount = null) {
    const currentRows = rowCount == null ? Number(els.rowsCount.textContent || 0) : rowCount;
    const matchedCount = state.results.filter((result) => result.status === "Matched").length;
    const issueCount = state.results.filter((result) => result.status !== "Matched").length;

    els.rowsCount.textContent = String(currentRows);
    els.photosCount.textContent = String(state.photoFiles.length);
    els.matchedCount.textContent = String(matchedCount);
    els.issuesCount.textContent = String(issueCount);
  }

  function downloadReport() {
    if (!state.reportCsv) {
      showMessage("Run one matching batch first so the report can be generated.", "error");
      return;
    }

    const blob = new Blob([state.reportCsv], { type: "text/csv;charset=utf-8" });
    downloadBlob(blob, "match_report.csv");
  }

  function isSupportedImageFile(file) {
    return ["jpg", "jpeg", "png", "webp"].includes(getExtension(file.name));
  }

  function getExportConcurrency() {
    const cores = navigator.hardwareConcurrency || 4;
    return Math.max(2, Math.min(4, cores));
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

    await Promise.all(Array.from({ length: Math.min(concurrency, items.length || 1) }, runWorker));
    return results;
  }

  async function createPhotoZipEntry(result, settings) {
    if (!settings.examUpload) {
      return {
        fileName: result.outputName,
        data: new Uint8Array(await result.file.arrayBuffer()),
      };
    }

    return {
      fileName: makeExamJpegName(result.outputName),
      data: await convertImageToJpeg(result.file),
    };
  }

  function makeExamJpegName(fileName) {
    const baseName = String(fileName || "photo").replace(/\.[^.]+$/, "");
    return `${baseName}.jpg`;
  }

  async function convertImageToJpeg(file) {
    const bitmap = await createImageBitmap(file);
    const canvas = typeof OffscreenCanvas !== "undefined"
      ? new OffscreenCanvas(bitmap.width, bitmap.height)
      : Object.assign(document.createElement("canvas"), { width: bitmap.width, height: bitmap.height });
    const context = canvas.getContext("2d", { alpha: false });

    if (!context) {
      bitmap.close();
      throw new Error(`Could not prepare ${file.name} for JPG export.`);
    }

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, bitmap.width, bitmap.height);
    context.drawImage(bitmap, 0, 0);
    bitmap.close();

    const blob = "convertToBlob" in canvas
      ? await canvas.convertToBlob({ type: "image/jpeg", quality: 0.82 })
      : await new Promise((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("JPG export failed.")), "image/jpeg", 0.82));

    return new Uint8Array(await blob.arrayBuffer());
  }

  function resetForm() {
    state.csvFile = null;
    state.photoFiles = [];
    state.results = [];
    state.reportCsv = "";
    state.processing = false;
    els.form.reset();
    els.resultsBody.innerHTML = '<tr class="empty-row"><td colspan="5">No matching results yet.</td></tr>';
    els.downloadReportButton.disabled = true;
    clearMessage();
    refreshSummary(0);
  }

  function showMessage(message, type) {
    els.messageBar.textContent = message;
    els.messageBar.className = "message-bar";
    if (type) {
      els.messageBar.classList.add(type);
    }
  }

  function clearMessage() {
    els.messageBar.className = "message-bar hidden";
    els.messageBar.textContent = "";
  }

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let value = "";
    let index = 0;
    let inQuotes = false;

    while (index < text.length) {
      const char = text[index];
      const next = text[index + 1];

      if (char === '"') {
        if (inQuotes && next === '"') {
          value += '"';
          index += 2;
          continue;
        }
        inQuotes = !inQuotes;
        index += 1;
        continue;
      }

      if (!inQuotes && char === ",") {
        row.push(value);
        value = "";
        index += 1;
        continue;
      }

      if (!inQuotes && (char === "\n" || char === "\r")) {
        if (char === "\r" && next === "\n") {
          index += 1;
        }
        row.push(value);
        rows.push(row);
        row = [];
        value = "";
        index += 1;
        continue;
      }

      value += char;
      index += 1;
    }

    if (value.length || row.length) {
      row.push(value);
      rows.push(row);
    }

    return rows.filter((rowItem) => rowItem.some((cell) => String(cell).trim() !== ""));
  }

  function normalizeMatchValue(value) {
    return String(value || "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\.[^.]+$/, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .replace(/\s+/g, " ");
  }

  function sanitizeBaseName(value) {
    const cleaned = String(value || "")
      .trim()
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
      .replace(/\s+/g, "_");
    return cleaned || "matched_photo";
  }

  function getExtension(fileName) {
    const lastDot = fileName.lastIndexOf(".");
    return lastDot >= 0 ? fileName.slice(lastDot + 1).toLowerCase() : "";
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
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
    if (typeof fflate !== "undefined" && typeof fflate.zip === "function") {
      const fileMap = {};
      for (const entry of entries) {
        const name = getZipEntryName(entry.fileName);
        const data = entry.data instanceof Uint8Array ? entry.data : new Uint8Array(entry.data);
        fileMap[name] = [data, { level: 6 }];
      }
      return new Promise((resolve, reject) => {
        fflate.zip(fileMap, { level: 6 }, (err, data) => {
          if (err) reject(err);
          else resolve(new Blob([data], { type: "application/zip" }));
        });
      });
    }

    const preparedEntries = await Promise.all(entries.map(prepareZipEntry));
    let offset = 0;
    const fileParts = [];
    const centralParts = [];

    preparedEntries.forEach((entry) => {
      const nameBytes = new TextEncoder().encode(entry.fileName);
      const dosDateTime = toDosDateTime(Date.now());
      const crc = crc32(entry.originalData);

      const localHeader = new Uint8Array(30);
      const localView = new DataView(localHeader.buffer);
      localView.setUint32(0, 0x04034b50, true);
      localView.setUint16(4, 20, true);
      localView.setUint16(6, entry.usesUtf8 ? 0x0800 : 0, true);
      localView.setUint16(8, entry.compressionMethod, true);
      localView.setUint16(10, dosDateTime.time, true);
      localView.setUint16(12, dosDateTime.date, true);
      localView.setUint32(14, crc >>> 0, true);
      localView.setUint32(18, entry.data.length, true);
      localView.setUint32(22, entry.originalData.length, true);
      localView.setUint16(26, nameBytes.length, true);
      localView.setUint16(28, 0, true);

      fileParts.push(localHeader, nameBytes, entry.data);

      const centralHeader = new Uint8Array(46);
      const centralView = new DataView(centralHeader.buffer);
      centralView.setUint32(0, 0x02014b50, true);
      centralView.setUint16(4, 20, true);
      centralView.setUint16(6, 20, true);
      centralView.setUint16(8, entry.usesUtf8 ? 0x0800 : 0, true);
      centralView.setUint16(10, entry.compressionMethod, true);
      centralView.setUint16(12, dosDateTime.time, true);
      centralView.setUint16(14, dosDateTime.date, true);
      centralView.setUint32(16, crc >>> 0, true);
      centralView.setUint32(20, entry.data.length, true);
      centralView.setUint32(24, entry.originalData.length, true);
      centralView.setUint16(28, nameBytes.length, true);
      centralView.setUint16(30, 0, true);
      centralView.setUint16(32, 0, true);
      centralView.setUint16(34, 0, true);
      centralView.setUint16(36, 0, true);
      centralView.setUint32(38, 0, true);
      centralView.setUint32(42, offset, true);

      centralParts.push(centralHeader, nameBytes);

      offset += localHeader.length + nameBytes.length + entry.data.length;
    });

    const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
    const endRecord = new Uint8Array(22);
    const endView = new DataView(endRecord.buffer);
    endView.setUint32(0, 0x06054b50, true);
    endView.setUint16(4, 0, true);
    endView.setUint16(6, 0, true);
    endView.setUint16(8, preparedEntries.length, true);
    endView.setUint16(10, preparedEntries.length, true);
    endView.setUint32(12, centralSize, true);
    endView.setUint32(16, offset, true);
    endView.setUint16(20, 0, true);

    return new Blob([...fileParts, ...centralParts, endRecord], { type: "application/zip" });
  }

  async function prepareZipEntry(entry) {
    const originalData = entry.data;
    const fileName = getZipEntryName(entry.fileName);
    let data = originalData;
    let compressionMethod = 0;

    if (typeof CompressionStream !== "undefined" && originalData.length > 64) {
      try {
        const stream = new CompressionStream("deflate-raw");
        const compressedBuffer = await new Response(
          new Blob([originalData]).stream().pipeThrough(stream),
        ).arrayBuffer();
        const compressedData = new Uint8Array(compressedBuffer);
        if (compressedData.length < originalData.length) {
          data = compressedData;
          compressionMethod = 8;
        }
      } catch (_error) {
        // Fall back to a standard stored ZIP entry if raw deflate is unavailable.
      }
    }

    return {
      fileName,
      data,
      originalData,
      compressionMethod,
      usesUtf8: /[^\x20-\x7e]/.test(fileName),
    };
  }

  function getZipEntryName(fileName) {
    const leafName = String(fileName || "image.jpg").split(/[\\/]/).pop() || "image.jpg";
    return leafName.replace(/[\u0000-\u001f<>:"|?*]/g, "-");
  }

  function findDuplicateZipName(entries) {
    const names = new Set();
    for (const entry of entries) {
      const fileName = getZipEntryName(entry.fileName).toLocaleLowerCase();
      if (names.has(fileName)) {
        return getZipEntryName(entry.fileName);
      }
      names.add(fileName);
    }
    return "";
  }

  function toDosDateTime(value) {
    const date = new Date(value);
    const year = Math.max(1980, date.getFullYear());
    return {
      date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
      time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    };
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
})();
