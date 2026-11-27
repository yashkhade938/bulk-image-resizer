(function () {
  const TARGETS = [
    { value: "site-control", label: "Site control mirror", kind: "control" },
    { value: "hero-image", label: "Hero image", kind: "image" },
    { value: "hero-title-copy", label: "Hero title", kind: "copy" },
    { value: "hero-summary-copy", label: "Hero summary", kind: "copy" },
    { value: "site-tagline", label: "Site tagline", kind: "copy" },
    { value: "hero-kicker", label: "Hero kicker", kind: "copy" }
  ];

  function resolveAssetUrl(item) {
    return item.downloadURL || item.externalUrl || "";
  }

  function applySiteControl(doc, data) {
    const tagline = doc.getElementById("siteTagline");
    const heroTitle = doc.getElementById("heroTitle");
    const heroSummary = doc.getElementById("heroSummary");
    const heroKicker = doc.getElementById("heroKicker");
    const supportButton = doc.getElementById("supportChaiButton");
    const supportStatus = doc.getElementById("supportStatus");
    const dropZone = doc.getElementById("dropZone");
    const fileInput = doc.getElementById("fileInput");
    const zipInput = doc.getElementById("zipInput");
    const folderInput = doc.getElementById("folderInput");

    if (tagline) tagline.textContent = data.siteTagline || "Fast bulk image resizer";
    if (heroTitle) heroTitle.textContent = data.homepageHeadline || "Resize many photos in one clean, easy workspace.";
    if (heroSummary && data.heroSummary) heroSummary.textContent = data.heroSummary;
    if (heroKicker && data.heroKicker) heroKicker.textContent = data.heroKicker;

    const uploadsEnabled = data.uploadsEnabled !== false;
    if (fileInput) fileInput.disabled = !uploadsEnabled;
    if (zipInput) zipInput.disabled = !uploadsEnabled;
    if (folderInput) folderInput.disabled = !uploadsEnabled;
    if (dropZone) {
      dropZone.classList.toggle("drop-zone-disabled", !uploadsEnabled);
      dropZone.setAttribute("aria-disabled", String(!uploadsEnabled));
      dropZone.tabIndex = uploadsEnabled ? 0 : -1;
    }

    if (supportButton) {
      supportButton.style.display = data.supportEnabled === false ? "none" : "";
    }

    if (supportStatus && data.supportStatusText) {
      supportStatus.textContent = data.supportStatusText;
    }
  }

  function applyContentItem(doc, item) {
    if (!item || !item.targetPath) {
      return;
    }

    switch (item.targetPath) {
      case "site-control":
        applySiteControl(doc, item);
        break;
      case "hero-image": {
        const heroImage = doc.querySelector(".hero-art-image");
        const imageUrl = resolveAssetUrl(item);
        if (heroImage && imageUrl) {
          heroImage.src = imageUrl;
        }
        break;
      }
      case "hero-title-copy": {
        const heroTitle = doc.getElementById("heroTitle");
        if (heroTitle) heroTitle.textContent = item.textContent || item.title;
        break;
      }
      case "hero-summary-copy": {
        const heroSummary = doc.getElementById("heroSummary");
        if (heroSummary) heroSummary.textContent = item.textContent || item.title;
        break;
      }
      case "site-tagline": {
        const tagline = doc.getElementById("siteTagline");
        if (tagline) tagline.textContent = item.textContent || item.title;
        break;
      }
      case "hero-kicker": {
        const heroKicker = doc.getElementById("heroKicker");
        if (heroKicker) heroKicker.textContent = item.textContent || item.title;
        break;
      }
      default:
        break;
    }
  }

  window.ykContentPipeline = {
    targets: TARGETS,
    siteControlDocId: "site-control-live",
    resolveAssetUrl,
    applySiteControl,
    applyContentItem
  };
})();
