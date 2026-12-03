(() => {
  // State
  let indexItems = [];
  const siteCache = new Map();
  let currentSite = null;
  let currentBuilding = null;
  let sitePolygonLayer = null;

  const browserLang = (navigator.language || "nl").toLowerCase();
  let currentLang = browserLang.startsWith("nl") ? "nl" : browserLang.startsWith("de") ? "de" : "en";

  const UI_I18N = {
    nl: {
      subtitle: "OpenStreetMap Scouting Navigator",
      searchPlaceholder: "Zoek scoutinggroep, plaats of kampterrein...",
      back: "← Terug naar resultaten",
      gmaps: "Open in Google Maps",
      pdf: "Download PDF (locatiekaart)",
      noResults: "Geen locaties gevonden.",
      results: "resultaten",
      resultsMore: "150+ resultaten (verfijn zoekopdracht)",
      updated: "OSM-data bijgewerkt",
      sites: "locaties",
      buildings: "locaties",
      buildingPrefix: "Locatie",
    },
    de: {
      subtitle: "OpenStreetMap Pfadfinder-Navigator",
      searchPlaceholder: "Pfadfindergruppe, Ort oder Zeltplatz suchen...",
      back: "← Zurück zu den Ergebnissen",
      gmaps: "In Google Maps öffnen",
      pdf: "PDF herunterladen (Standortkarte)",
      noResults: "Keine Orte gefunden.",
      results: "Ergebnisse",
      resultsMore: "150+ Ergebnisse (Suche verfeinern)",
      updated: "OSM-Daten aktualisiert",
      sites: "Standorte",
      buildings: "Standorte",
      buildingPrefix: "Standort",
    },
    en: {
      subtitle: "OpenStreetMap Scouting Navigator",
      searchPlaceholder: "Search scout group, city or campsite...",
      back: "← Back to results",
      gmaps: "Open in Google Maps",
      pdf: "Download PDF (location map)",
      noResults: "No locations found.",
      results: "results",
      resultsMore: "150+ results (refine search)",
      updated: "OSM data updated",
      sites: "locations",
      buildings: "locations",
      buildingPrefix: "Location",
    },
  };

  function applyLanguage(lang) {
    currentLang = UI_I18N[lang] ? lang : "en";
    const t = UI_I18N[currentLang];
    document.documentElement.lang = currentLang;
    const sub = document.getElementById("uiSubtitle");
    if (sub) sub.textContent = t.subtitle;
    searchInput.placeholder = t.searchPlaceholder;
    backToResultsBtn.textContent = t.back;
    const gmSpan = btnGmapsBuilding.querySelector("span");
    if (gmSpan) gmSpan.textContent = t.gmaps;
    const pdfSpan = btnPrint.querySelector("span");
    if (pdfSpan) pdfSpan.textContent = t.pdf;
    if (indexItems.length > 0) filterResults();
  }

  // Map & Layers
  const map = L.map("map", { zoomControl: true }).setView([52.1326, 5.2913], 7);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);

  const siteLayer = L.layerGroup().addTo(map);

  // DOM Elements
  const dataStatusEl = document.getElementById("dataStatus");
  const searchInput = document.getElementById("searchInput");
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  const kazerneSelect = document.getElementById("kazerneSelect");
  const resultsSection = document.getElementById("resultsSection");
  const resultsCount = document.getElementById("resultsCount");
  const resultsList = document.getElementById("resultsList");
  const detailPanel = document.getElementById("detailPanel");
  const backToResultsBtn = document.getElementById("backToResultsBtn");
  const detailKazerne = document.getElementById("detailKazerne");
  const detailTitle = document.getElementById("detailTitle");
  const detailMeta = document.getElementById("detailMeta");
  const coordsBox = document.getElementById("coordsBox");
  const btnGmapsBuilding = document.getElementById("btnGmapsBuilding");
  const btnTomTom = document.getElementById("btnTomTom");
  const btnPrint = document.getElementById("btnPrint");
  const btnInvite = document.getElementById("btnInvite");
  const inviteModal = document.getElementById("inviteModal");
  const invLang = document.getElementById("invLang");
  const invDateTime = document.getElementById("invDateTime");
  const invWhere = document.getElementById("invWhere");
  const invNotes = document.getElementById("invNotes");
  const invEditFullBtn = document.getElementById("invEditFullBtn");
  const invCustomWrap = document.getElementById("invCustomWrap");
  const invCustomText = document.getElementById("invCustomText");
  const invLogo = document.getElementById("invLogo");
  const invCancelBtn = document.getElementById("invCancelBtn");
  const invDownloadBtn = document.getElementById("invDownloadBtn");
  const printTitle = document.getElementById("printTitle");
  const printInfo = document.getElementById("printInfo");
  const sidebar = document.getElementById("sidebar");
  const mobileToggleBtn = document.getElementById("mobileToggleBtn");

  // Init
  async function init() {
    try {
      const resp = await fetch("./data/index.json");
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      indexItems = data.items || [];

      const updatedDate = data.updated_at
        ? new Date(data.updated_at).toLocaleDateString("nl-NL", {
            day: "numeric",
            month: "short",
            year: "numeric",
          })
        : "onbekend";
      dataStatusEl.textContent = `OSM-data bijgewerkt: ${updatedDate} (${data.total_sites || 0} locaties, ${indexItems.length} gebouwen)`;

      populateKazerneSelect();
      renderResults(indexItems.slice(0, 100));
      if (window.innerWidth <= 768) {
        resultsSection.classList.add("hidden");
      }
    } catch (err) {
      console.error("Fout bij laden index.json:", err);
      dataStatusEl.textContent = "Kon OSM-data niet laden.";
    }
  }

  function populateKazerneSelect() {
    const kazernes = new Map();
    for (const item of indexItems) {
      if (!kazernes.has(item.slug)) {
        kazernes.set(item.slug, item.kazerne);
      }
    }
    const sorted = [...kazernes.entries()].sort((a, b) => a[1].localeCompare(b[1], "nl"));
    for (const [slug, name] of sorted) {
      const opt = document.createElement("option");
      opt.value = slug;
      opt.textContent = name;
      if (kazerneSelect) kazerneSelect.appendChild(opt);
    }
  }

  function formatBuildingTitle(item) {
    const parts = [];
    if (item.ref) parts.push(`Gebouw ${item.ref}`);
    if (item.gebouw_naam) parts.push(item.gebouw_naam);
    if (parts.length === 0 && item.huisnummer) {
      const shortHnr = item.huisnummer.includes("-")
        ? item.huisnummer.split("-").slice(1).join("-")
        : item.huisnummer;
      parts.push(`Gebouw ${shortHnr}`);
    }
    if (parts.length === 0) parts.push(`Gebouw (${item.id})`);
    return parts.join(" — ");
  }

  const STOP_WORDS = new Set(["gebouw", "in", "op", "bij", "te", "de", "het", "van", "naar"]);
  const LABELTERREIN_KEYWORDS = [
    "ada's hoeve", "buitenzorg", "naaldenveld", "walrick", "zeewolde",
    "kijkuit", "dwingeloo", "beekbergen", "biesbosch", "spelderholt",
    "schoteroog", "roggenbot", "eerde", "labelterrein", "camp_site"
  ];

  function filterResults() {
    const q = searchInput.value.trim().toLowerCase();
    const selectedSlug = kazerneSelect ? kazerneSelect.value : "";

    clearSearchBtn.classList.toggle("hidden", q.length === 0);

    const rawTerms = q.split(/\s+/).filter(Boolean);
    const terms = rawTerms.filter((t) => !STOP_WORDS.has(t));
    const activeTerms = terms.length > 0 ? terms : rawTerms;
    const matches = [];

    for (const item of indexItems) {
      if (selectedSlug && item.slug !== selectedSlug) continue;
      let score = (item.ref || item.gebouw_naam || item.huisnummer) ? 10 : 0;

      if (activeTerms.length > 0) {
        const refLow = (item.ref || "").toLowerCase();
        const hnrLow = (item.huisnummer || "").toLowerCase();
        const noDashHnr = hnrLow.replace(/-/g, "");
        const shortHnrLow = hnrLow.includes("-") ? hnrLow.split("-").slice(1).join("-") : hnrLow;
        const nameLow = (item.gebouw_naam || "").toLowerCase();
        const kazLow = `${item.kazerne || ""} ${item.plaats || ""}`.toLowerCase();
        const isLabel = LABELTERREIN_KEYWORDS.some((kw) => kazLow.includes(kw)) ? "labelterrein labelterreinen" : "";
        const isShop = kazLow.includes("scoutshop") || (kazLow.includes("zeewolde") && kazLow.includes("scouting nederland")) ? "scoutshop schoutshop" : "";
        const haystack = `${kazLow} ${refLow} ${nameLow} ${hnrLow} ${noDashHnr} ${isLabel} ${isShop}`;

        const allMatch = activeTerms.every((t) => haystack.includes(t));
        if (!allMatch) continue;

        for (const t of activeTerms) {
          if (refLow === t || shortHnrLow === t || hnrLow === t || noDashHnr === t) score += 100;
          else if (noDashHnr.endsWith(t) && t.length >= 2) score += 80;
          else if (refLow.startsWith(t) || shortHnrLow.startsWith(t)) score += 40;
          else if (kazLow.includes(t)) score += 20;
          else score += 10;
        }
      }

      matches.push({ item, score });
    }

    matches.sort((a, b) => b.score - a.score);
    renderResults(matches.slice(0, 150).map((m) => m.item));
  }

  function renderResults(items) {
    resultsCount.textContent =
      items.length === 150 ? "150+ resultaten (verfijn zoekopdracht)" : `${items.length} resultaten`;
    resultsList.innerHTML = "";

    if (items.length === 0) {
      const li = document.createElement("li");
      li.className = "result-item";
      li.textContent = "Geen gebouwen gevonden.";
      resultsList.appendChild(li);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const item of items) {
      const li = document.createElement("li");
      li.className = "result-item";
      li.innerHTML = `
        <div class="result-title">${escapeHtml(formatBuildingTitle(item))}</div>
        ${item.plaats ? `<div class="result-sub">${escapeHtml(item.plaats)}</div>` : ""}
      `;
      li.addEventListener("click", () => selectBuilding(item));
      frag.appendChild(li);
    }
    resultsList.appendChild(frag);
  }

  async function loadSite(slug) {
    if (siteCache.has(slug)) return siteCache.get(slug);
    const resp = await fetch(`./data/locaties/${encodeURIComponent(slug)}.json`);
    if (!resp.ok) throw new Error(`Kon locatie ${slug} niet laden`);
    const data = await resp.json();
    siteCache.set(slug, data);
    return data;
  }

  async function selectBuilding(indexItem) {
    try {
      const site = await loadSite(indexItem.slug);
      currentSite = site;
      currentBuilding = site.buildings.find((b) => b.id === indexItem.id) || {
        id: indexItem.id,
        name: indexItem.gebouw_naam,
        ref: indexItem.ref,
        housenumber: indexItem.huisnummer,
        lat: indexItem.lat,
        lon: indexItem.lon,
        poly: [],
      };

      resultsSection.classList.add("hidden");
      detailPanel.classList.remove("hidden");

      detailKazerne.textContent = site.name;
      detailTitle.textContent = formatBuildingTitle(indexItem);
      const metaParts = [];
      if (currentBuilding.street || currentBuilding.housenumber) {
        metaParts.push(`${currentBuilding.street || ""} ${currentBuilding.housenumber || ""}`.trim());
      }
      if (currentBuilding.description) metaParts.push(currentBuilding.description);
      if (currentBuilding.opening_hours && currentBuilding.opening_hours !== currentBuilding.description) {
        metaParts.push(`Openingstijden: ${currentBuilding.opening_hours}`);
      }
      detailMeta.style.whiteSpace = "pre-line";
      detailMeta.textContent = metaParts.join("\n") || "OpenStreetMap-locatie";

      const contactDetails = document.getElementById("contactDetails");
      const btnPhone = document.getElementById("btnPhone");
      const btnEmail = document.getElementById("btnEmail");
      const btnWebsite = document.getElementById("btnWebsite");
      const contactHours = document.getElementById("contactHours");

      const phone = currentBuilding.phone || site.phone || "";
      const email = currentBuilding.email || site.email || "";
      const siteWebsite = currentBuilding.website || site.website || "";
      const hours = currentBuilding.opening_hours || site.opening_hours || "";

      if (btnPhone) {
        btnPhone.classList.toggle("hidden", !phone);
        if (phone) btnPhone.href = `tel:${phone.replace(/\s+/g, "")}`;
      }
      if (btnEmail) {
        btnEmail.classList.toggle("hidden", !email);
        if (email) btnEmail.href = `mailto:${email}`;
      }
      if (btnWebsite) {
        btnWebsite.classList.toggle("hidden", !siteWebsite);
        if (siteWebsite) btnWebsite.href = siteWebsite;
      }
      if (contactHours) {
        contactHours.classList.toggle("hidden", !hours);
        contactHours.textContent = hours;
      }

      if (contactDetails) {
        const hasContact = !!(phone || email || siteWebsite || hours);
        contactDetails.classList.toggle("hidden", !hasContact);
        contactDetails.open = window.innerWidth > 768;
      }

      drawBuildingOnSite();
    } catch (err) {
      console.error(err);
      alert("Kon locatiegegevens niet laden.");
    }
  }

  async function showSiteOnMap(slug) {
    if (!slug) {
      siteLayer.clearLayers();
      sitePolygonLayer = null;
      return;
    }
    try {
      const site = await loadSite(slug);
      currentSite = site;
      currentBuilding = null;
      drawSiteBuildings(null);
      if (sitePolygonLayer) {
        map.fitBounds(sitePolygonLayer.getBounds().pad(0.08));
      }
    } catch (err) {
      console.error(err);
    }
  }

  function drawSiteBuildings(selectedBuildingId) {
    if (!currentSite) return;
    siteLayer.clearLayers();
    sitePolygonLayer = null;

    // 1. Site contour (hele kazerne)
    if (currentSite.poly && currentSite.poly.length >= 3) {
      sitePolygonLayer = L.polygon(currentSite.poly, {
        color: "#1e3a2f",
        weight: 2,
        opacity: 0.75,
        fillColor: "#1e3a2f",
        fillOpacity: 0.05,
      }).addTo(siteLayer);
    }

    // 2. Alle gebouwen klikbaar op de kaart
    if (currentSite.buildings) {
      for (const b of currentSite.buildings) {
        if (!b.poly || b.poly.length < 3) continue;
        const isSel = b.id === selectedBuildingId;
        const poly = L.polygon(b.poly, {
          color: isSel ? "#ea580c" : "#64748b",
          weight: isSel ? 3 : 1,
          fillColor: isSel ? "#facc15" : "#94a3b8",
          fillOpacity: isSel ? 0.65 : 0.35,
        }).addTo(siteLayer);

        poly.on("click", () => {
          selectBuilding({
            id: b.id,
            kazerne: currentSite.name,
            slug: currentSite.slug,
            gebouw_naam: b.name || "",
            ref: b.ref || "",
            huisnummer: b.housenumber || "",
            lat: b.lat,
            lon: b.lon,
          });
        });
      }
    }
  }

  function drawBuildingOnSite() {
    if (!currentSite || !currentBuilding) return;

    drawSiteBuildings(currentBuilding.id);

    // 3. Building marker
    const bLabel = formatBuildingTitle({
      id: currentBuilding.id,
      ref: currentBuilding.ref,
      gebouw_naam: currentBuilding.name,
      huisnummer: currentBuilding.housenumber,
    });
    L.circleMarker([currentBuilding.lat, currentBuilding.lon], {
      radius: 9,
      color: "#9a3412",
      weight: 2,
      fillColor: "#f97316",
      fillOpacity: 1,
    })
      .bindTooltip(bLabel, { permanent: true, direction: "top", offset: [0, -10] })
      .addTo(siteLayer);

    coordsBox.innerHTML = `
      <strong>Gebouw GPS:</strong> ${currentBuilding.lat.toFixed(5)}, ${currentBuilding.lon.toFixed(5)}
    `;

    btnGmapsBuilding.href = `https://www.google.com/maps/search/?api=1&query=${currentBuilding.lat},${currentBuilding.lon}`;
    const lat = currentBuilding.lat;
    const lon = currentBuilding.lon;
    const setHref = (id, url) => {
      const el = document.getElementById(id);
      if (el) el.href = url;
    };
    setHref("btnTomTom", `tomtomgo://x-callback-url/navigate?destination=${lat},${lon}`);
    setHref("btnWaze", `https://waze.com/ul?ll=${lat},${lon}&navigate=yes`);
    setHref("btnFlitsmeister", `flitsmeister://navigate?lat=${lat}&lon=${lon}`);
    setHref("btnAppleMaps", `https://maps.apple.com/?daddr=${lat},${lon}&dirflg=d`);
    setHref("btnHere", `https://share.here.com/r/${lat},${lon}`);
    setHref("btnOsmAnd", `osmandmaps://navigate?lat=${lat}&lon=${lon}`);

    // Update Print Header
    printTitle.textContent = `${currentSite.name} — ${bLabel}`;
    printInfo.innerHTML = `
      <strong>Locatie:</strong> ${escapeHtml(currentSite.name)} &nbsp;|&nbsp;
      <strong>Gebouw:</strong> ${escapeHtml(bLabel)} &nbsp;|&nbsp;
      <strong>GPS:</strong> ${currentBuilding.lat.toFixed(5)}, ${currentBuilding.lon.toFixed(5)}
    `;

    // Zoom to building on screen (shifted up on mobile so it sits between search bar and bottom sheet)
    map.setView([currentBuilding.lat, currentBuilding.lon], 17, { animate: false });
    if (window.innerWidth <= 768) {
      map.panBy([0, 95], { animate: false });
    }
  }

  function fitWholeSiteForPrint() {
    map.invalidateSize({ animate: false });
    if (sitePolygonLayer) {
      map.fitBounds(sitePolygonLayer.getBounds().pad(0.08), { animate: false });
    } else if (currentBuilding) {
      map.setView([currentBuilding.lat, currentBuilding.lon], 16, { animate: false });
    }
    setTimeout(() => {
      map.invalidateSize({ animate: false });
      if (sitePolygonLayer) {
        map.fitBounds(sitePolygonLayer.getBounds().pad(0.08), { animate: false });
      }
    }, 50);
  }

  // Event Listeners
  searchInput.addEventListener("focus", () => {
    detailPanel.classList.add("hidden");
    resultsSection.classList.remove("hidden");
  });

  searchInput.addEventListener("input", () => {
    detailPanel.classList.add("hidden");
    resultsSection.classList.remove("hidden");
    filterResults();
  });

  if (kazerneSelect) kazerneSelect.addEventListener("change", () => {
    filterResults();
    showSiteOnMap(kazerneSelect.value);
    if (window.innerWidth <= 768) {
      detailPanel.classList.add("hidden");
      resultsSection.classList.add("hidden");
    }
  });

  map.on("click", () => {
    if (window.innerWidth <= 768) {
      resultsSection.classList.add("hidden");
    }
  });

  clearSearchBtn.addEventListener("click", () => {
    searchInput.value = "";
    filterResults();
    searchInput.focus();
  });

  backToResultsBtn.addEventListener("click", () => {
    detailPanel.classList.add("hidden");
    resultsSection.classList.remove("hidden");
  });

  btnPrint.addEventListener("click", () => {
    if (!currentSite || !currentBuilding) return;
    const bLabel = formatBuildingTitle({
      id: currentBuilding.id,
      ref: currentBuilding.ref,
      gebouw_naam: currentBuilding.name,
      huisnummer: currentBuilding.housenumber,
    });
    window.downloadKazNavPdf(currentSite, currentBuilding, bLabel);
  });

  if (btnInvite) btnInvite.addEventListener("click", () => {
    if (!currentSite || !currentBuilding) return;
    invCustomWrap.classList.add("hidden");
    invCustomText.value = "";
    inviteModal.classList.remove("hidden");
  });

  if (invEditFullBtn) invEditFullBtn.addEventListener("click", () => {
    const lang = invLang.value || "nl";
    const labels = {
      nl: ["Datum & tijd", "Locatie in gebouw", "Instructie: Geldig legitimatiebewijs meenemen, melden bij de wacht."],
      en: ["Date & time", "Location in building", "Instruction: Bring a valid ID, report to the guardhouse."],
      de: ["Datum & Uhrzeit", "Ort im Gebäude", "Anweisung: Gültigen Ausweis mitbringen, bei der Wache melden."],
    }[lang];
    const lines = [];
    if (invDateTime.value.trim()) lines.push(`${labels[0]}: ${invDateTime.value.trim()}`);
    if (invWhere.value.trim()) lines.push(`${labels[1]}: ${invWhere.value.trim()}`);
    lines.push(labels[2]);
    if (invNotes.value.trim()) lines.push(invNotes.value.trim());
    invCustomText.value = lines.join("\n");
    invCustomWrap.classList.remove("hidden");
  });

  if (invCancelBtn) invCancelBtn.addEventListener("click", () => {
    inviteModal.classList.add("hidden");
  });

  if (inviteModal) inviteModal.addEventListener("click", (e) => {
    if (e.target === inviteModal) inviteModal.classList.add("hidden");
  });

  if (invDownloadBtn) invDownloadBtn.addEventListener("click", async () => {
    if (!currentSite || !currentBuilding) return;
    const bLabel = formatBuildingTitle({
      id: currentBuilding.id,
      ref: currentBuilding.ref,
      gebouw_naam: currentBuilding.name,
      huisnummer: currentBuilding.housenumber,
    });

    let logoDataUrl = null;
    if (invLogo.files && invLogo.files[0]) {
      logoDataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(invLogo.files[0]);
      });
    }

    await window.downloadKazNavPdf(currentSite, currentBuilding, bLabel, {
      lang: invLang.value || "nl",
      dateTime: invDateTime.value.trim(),
      where: invWhere.value.trim(),
      notes: invNotes.value.trim(),
      customText: invCustomWrap.classList.contains("hidden") ? "" : invCustomText.value,
      logoDataUrl,
    });
    inviteModal.classList.add("hidden");
  });

  mobileToggleBtn.addEventListener("click", () => {
    sidebar.classList.toggle("collapsed");
    setTimeout(() => map.invalidateSize(), 150);
  });

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.addEventListener("click", () => applyLanguage(btn.dataset.lang));
  });

  // Verborgen instellingen-popup (5x tikken op pill of logo)
  const DEFAULT_PREFS = {
    gmaps: true,
    pdf: true,
    tomtom: false,
    waze: false,
    flitsmeister: false,
    applemaps: false,
    here: false,
    osmand: false,
  };
  let navPrefs = { ...DEFAULT_PREFS };
  try {
    const saved = JSON.parse(localStorage.getItem("nav_prefs") || "{}");
    navPrefs = { ...DEFAULT_PREFS, ...saved };
  } catch (e) {}
  if (new URLSearchParams(window.location.search).get("tomtom") === "1") {
    navPrefs.tomtom = true;
    localStorage.setItem("nav_prefs", JSON.stringify(navPrefs));
  }

  const PREF_MAP = [
    ["gmaps", "setGmaps", "btnGmapsBuilding"],
    ["pdf", "setPdf", "btnPrint"],
    ["tomtom", "setTomTom", "btnTomTom"],
    ["waze", "setWaze", "btnWaze"],
    ["flitsmeister", "setFlitsmeister", "btnFlitsmeister"],
    ["applemaps", "setAppleMaps", "btnAppleMaps"],
    ["here", "setHere", "btnHere"],
    ["osmand", "setOsmAnd", "btnOsmAnd"],
  ];

  function syncActionButtons() {
    for (const [key, chkId, btnId] of PREF_MAP) {
      const btn = document.getElementById(btnId);
      const chk = document.getElementById(chkId);
      if (btn) btn.classList.toggle("hidden", !navPrefs[key]);
      if (chk) chk.checked = !!navPrefs[key];
    }
  }
  syncActionButtons();

  for (const [key, chkId] of PREF_MAP) {
    const chk = document.getElementById(chkId);
    if (chk) {
      chk.addEventListener("change", () => {
        navPrefs[key] = chk.checked;
        localStorage.setItem("nav_prefs", JSON.stringify(navPrefs));
        syncActionButtons();
      });
    }
  }

  const settingsModal = document.getElementById("settingsModal");
  const settingsCloseBtn = document.getElementById("settingsCloseBtn");
  if (settingsCloseBtn && settingsModal) {
    settingsCloseBtn.addEventListener("click", () => settingsModal.classList.add("hidden"));
    settingsModal.addEventListener("click", (e) => {
      if (e.target === settingsModal) settingsModal.classList.add("hidden");
    });
  }

  let logoTaps = 0;
  let logoTapTimer = null;
  const brandLogo = document.querySelector(".brand-logo");
  const secretTargets = [brandLogo, detailKazerne].filter(Boolean);
  secretTargets.forEach((el) => {
    el.style.touchAction = "manipulation";
    el.addEventListener("click", () => {
      logoTaps++;
      clearTimeout(logoTapTimer);
      logoTapTimer = setTimeout(() => { logoTaps = 0; }, 2500);
      if (logoTaps >= 5) {
        logoTaps = 0;
        if (settingsModal) settingsModal.classList.remove("hidden");
      }
    });
  });

  applyLanguage(currentLang);
  init();
})();
