(function () {
  "use strict";

  const STORAGE_KEY = "songlist_suggested_edits_v1";
  const THEME_KEY = "songlist_theme_v1";
  const CONTACT_EMAIL = ["mcmpercussion", "gmail.com"].join("@");

  const state = {
    search: "",
    status: "all",
    entity: "all",
    tag: "all",
    sort: "direct_desc",
    minPct: 0,
    includeHeritage: false,
    includeUnlisted: true,
    view: window.matchMedia && window.matchMedia("(max-width: 768px)").matches ? "cards" : "table",
    userPickedView: false,
    expandedIds: new Set(),
    // flagged: { [songId]: "suggest_non_bethel" | "suggest_bethel" }
    flagged: loadFlagged()
  };

  function loadFlagged() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function saveFlagged() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.flagged));
    } catch {
      // ignore storage errors
    }
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtPct(val, pctStatus) {
    if (val === null || val === undefined) {
      if (pctStatus === "medley_only") return "Medley*";
      return "Unlisted";
    }
    return Number(val).toFixed(val % 1 === 0 ? 0 : 2).replace(/\.00$/, "") + "%";
  }

  function getFlagActionForSong(song) {
    return song.category === "confirmed" ? "suggest_non_bethel" : "suggest_bethel";
  }

  function isFlagged(song) {
    return Boolean(state.flagged[song.id]);
  }

  function matchesStatus(song) {
    if (state.status === "all") return true;
    if (state.status === "flagged") return isFlagged(song);
    return song.category === state.status;
  }

  function matchesEntity(song) {
    if (state.entity === "all") return true;
    if (song.category !== "confirmed") return false;
    switch (state.entity) {
      case "direct_bethel":
        return true;
      case "bwp_only":
        return (song.bwpPct !== null && song.bwpPct > 0) || (song.tags && song.tags.includes("bwp"));
      case "bmp_only":
        return (song.bmpPct !== null && song.bmpPct > 0) || (song.tags && song.tags.includes("bmp"));
      case "heritage_admin":
        return (song.heritagePct !== null && song.heritagePct > 0) || (song.tags && song.tags.includes("heritage"));
      default:
        return true;
    }
  }

  function matchesTag(song) {
    if (state.tag === "all") return true;
    if (state.tag === "user_flagged") return isFlagged(song);
    return Array.isArray(song.tags) && song.tags.includes(state.tag);
  }

  function matchesMinPct(song) {
    if (state.minPct <= 0) return true;
    if (song.category !== "confirmed") return false;
    const val = state.includeHeritage ? song.combinedPct : song.directPct;
    if (val === null || val === undefined) {
      return state.includeUnlisted;
    }
    return val >= state.minPct;
  }

  function matchesSearch(song) {
    const q = state.search.trim().toLowerCase();
    if (!q) return true;
    const haystack = [
      song.title,
      song.artist,
      song.ccli,
      song.bethelWriters,
      song.otherPublishers,
      song.notes
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  }

  function getFilteredSongs() {
    const list = window.AUDIT_SONGS.filter(
      (s) => matchesStatus(s) && matchesEntity(s) && matchesTag(s) && matchesMinPct(s) && matchesSearch(s)
    );

    const numScore = (v, cat) => {
      if (cat !== "confirmed") return -10;
      if (v === null || v === undefined) return -1;
      return v;
    };

    list.sort((a, b) => {
      switch (state.sort) {
        case "direct_desc": {
          const d = numScore(b.directPct, b.category) - numScore(a.directPct, a.category);
          return d !== 0 ? d : a.title.localeCompare(b.title);
        }
        case "combined_desc": {
          const d = numScore(b.combinedPct, b.category) - numScore(a.combinedPct, a.category);
          return d !== 0 ? d : a.title.localeCompare(b.title);
        }
        case "bwp_desc": {
          const d = numScore(b.bwpPct, b.category) - numScore(a.bwpPct, a.category);
          return d !== 0 ? d : numScore(b.directPct, b.category) - numScore(a.directPct, a.category) || a.title.localeCompare(b.title);
        }
        case "title_asc":
          return a.title.localeCompare(b.title);
        case "artist_asc":
          return a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title);
        default:
          return 0;
      }
    });

    return list;
  }

  function renderCountsAndDist() {
    let confirmed = 0, clear = 0;
    const confirmedSongs = [];

    for (const s of window.AUDIT_SONGS) {
      if (s.category === "confirmed") {
        confirmed++;
        confirmedSongs.push(s);
      } else {
        clear++;
      }
    }

    const total = window.AUDIT_SONGS.length;
    const flagCount = Object.keys(state.flagged).length;

    document.getElementById("kpiTotal").textContent = total;
    document.getElementById("kpiConfirmed").textContent = confirmed;
    document.getElementById("kpiClear").textContent = clear;
    document.getElementById("kpiEdits").textContent = flagCount;
    document.getElementById("kpiEditsMeta").textContent =
      flagCount > 0 ? "Click here to review & email edits" : "Check any song to flag an edit";

    document.getElementById("cntAll").textContent = total;
    document.getElementById("cntConfirmed").textContent = confirmed;
    document.getElementById("cntClear").textContent = clear;
    document.getElementById("cntFlagged").textContent = flagCount;

    const badge = document.getElementById("headerEditBadge");
    badge.textContent = flagCount;
    badge.style.display = flagCount > 0 ? "inline-block" : "none";

    const btnClearFlags = document.getElementById("btnClearFlags");
    document.getElementById("flagCount").textContent = flagCount;
    btnClearFlags.style.display = flagCount > 0 ? "inline-flex" : "none";

    const buckets = [
      { key: "100", label: "100% Bethel", count: 0, color: "var(--bmp)" },
      { key: "50-99", label: "50% – 99%", count: 0, color: "var(--bmp)" },
      { key: "25-49", label: "25% – 49%", count: 0, color: "var(--bwp)" },
      { key: "1-24", label: "1% – 24%", count: 0, color: "var(--bwp)" },
      { key: "unlisted", label: "Unlisted %", count: 0, color: "var(--heritage)" }
    ];

    for (const s of confirmedSongs) {
      if (s.directPct === null || s.directPct === undefined) {
        buckets[4].count++;
      } else if (s.directPct >= 100) {
        buckets[0].count++;
      } else if (s.directPct >= 50) {
        buckets[1].count++;
      } else if (s.directPct >= 25) {
        buckets[2].count++;
      } else {
        buckets[3].count++;
      }
    }

    const maxCount = Math.max(1, ...buckets.map((b) => b.count));
    document.getElementById("distBars").innerHTML = buckets
      .map((b) => {
        const w = Math.round((b.count / maxCount) * 100);
        return `
          <div class="dist-bucket" data-bucket="${b.key}" title="Click to filter Bethel songs in this tier">
            <div class="dist-bucket-top">
              <span class="dist-bucket-label">${b.label}</span>
              <span class="dist-bucket-count">${b.count}</span>
            </div>
            <div class="dist-bar-track">
              <div class="dist-bar-fill" style="width:${w}%; background:${b.color}"></div>
            </div>
          </div>`;
      })
      .join("");
  }

  function renderStatusBadge(song) {
    const flag = state.flagged[song.id];
    if (flag === "suggest_non_bethel") {
      return `<span class="badge badge-edit">Suggested: Non-Bethel</span>`;
    }
    if (flag === "suggest_bethel") {
      return `<span class="badge badge-edit">Suggested: Bethel</span>`;
    }
    if (song.category === "confirmed") {
      return `<span class="badge badge-confirmed">Bethel Publishing</span>`;
    }
    return `<span class="badge badge-clear">Non-Bethel</span>`;
  }

  function renderMiniTags(song) {
    const out = [];
    if (song.pctStatus === "medley_only") out.push("Catalog Medley Only");
    if (song.tags && song.tags.includes("admin_or_transition")) out.push("0% Direct Bethel");
    if (song.tags && song.tags.includes("brandon_lake_post")) out.push("Brandon Lake (Essential)");
    if (song.tags && song.tags.includes("bethel_cover")) out.push("Bethel Cover (0% Pub)");
    if (song.tags && song.tags.includes("jesus_culture")) out.push("Jesus Culture");
    if (song.tags && song.tags.includes("former_bethel_writer")) out.push("Former Bethel Writer");
    return out.map((t) => `<span class="mini-tag">${escapeHtml(t)}</span>`).join("");
  }

  function renderSplitBar(song) {
    if (song.category !== "confirmed") {
      return `
        <div class="split-bar-wrap">
          <div class="split-bar" title="100% Other / Non-Bethel Publishers"></div>
          <div class="split-caption"><span>0% Bethel</span><span>100% Other / PD</span></div>
        </div>`;
    }

    if (song.directPct === null && song.heritagePct === null) {
      const label = song.pctStatus === "medley_only" ? "Standalone unlisted (medley: 26.25%)" : "Exact % not publicly listed";
      return `
        <div class="split-bar-wrap">
          <div class="split-bar" style="opacity:0.45" title="${escapeHtml(label)}"></div>
          <div class="split-caption"><span class="pct-muted">${escapeHtml(label)}</span></div>
        </div>`;
    }

    const bmp = song.bmpPct || 0;
    const bwp = song.bwpPct || 0;
    const her = song.heritagePct || 0;
    const other = Math.max(0, +(100 - bmp - bwp - her).toFixed(2));

    const parts = [];
    if (bmp > 0) parts.push(`BMP ${fmtPct(bmp)}`);
    if (bwp > 0) parts.push(`BWP ${fmtPct(bwp)}`);
    if (her > 0) parts.push(`Heritage ${fmtPct(her)}`);

    const tip = `${parts.join(" + ")} | Other ${fmtPct(other)}`;

    return `
      <div class="split-bar-wrap">
        <div class="split-bar" title="${escapeHtml(tip)}">
          ${bmp > 0 ? `<div class="seg-bmp" style="width:${bmp}%"></div>` : ""}
          ${bwp > 0 ? `<div class="seg-bwp" style="width:${bwp}%"></div>` : ""}
          ${her > 0 ? `<div class="seg-heritage" style="width:${her}%"></div>` : ""}
        </div>
        <div class="split-caption">
          <span>${escapeHtml(parts.join(" · "))}</span>
          ${her > 0 ? `<span class="pct-heritage">Comb. ${fmtPct(song.combinedPct)}</span>` : ""}
        </div>
      </div>`;
  }

  function getExternalUrlsForQuery(query) {
    const q = query.trim();
    return {
      bethel: `https://catalog.bethelmusic.com/`,
      ccli: `https://songselect.ccli.com/search/results?Search=${encodeURIComponent(q)}`,
      praise: `https://www.praisecharts.com/songs/search?q=${encodeURIComponent(q)}`,
      lyrics: `https://genius.com/search?q=${encodeURIComponent(q)}`
    };
  }

  function getSongLookupUrls(song) {
    const cleanArtist = (song.artist || "").split("(")[0].split("OR")[0].trim();
    const geniusQuery = `${song.title} ${cleanArtist}`.trim();
    return {
      lyrics: song.lyricsUrl || `https://genius.com/search?q=${encodeURIComponent(geniusQuery)}`,
      isDirectLyrics: Boolean(song.lyricsUrl),
      ccli: song.ccli
        ? `https://songselect.ccli.com/Songs/${encodeURIComponent(song.ccli)}`
        : `https://songselect.ccli.com/search/results?Search=${encodeURIComponent(song.title)}`,
      bethel: `https://catalog.bethelmusic.com/`
    };
  }

  function renderDetailPanel(song) {
    const flagged = isFlagged(song);
    const labelText = song.category === "confirmed"
      ? (flagged ? "Flagged: Suggest changing to Non-Bethel" : "Suggest edit: Mark as Not Bethel")
      : (flagged ? "Flagged: Suggest changing to Bethel" : "Suggest edit: Mark as Bethel");
    const urls = getSongLookupUrls(song);

    return `
      <div class="detail-grid">
        <div class="detail-box">
          <h4>Writers &amp; Publishers</h4>
          <p><strong>Bethel-affiliated writer(s):</strong> ${escapeHtml(song.bethelWriters || "None")}</p>
          <p style="margin-top:6px"><strong>Other publishers / breakdown:</strong> ${escapeHtml(song.otherPublishers || "—")}</p>
        </div>
        <div class="detail-box">
          <h4>Notes &amp; Official Lookups</h4>
          <p>${escapeHtml(song.notes || "—")}</p>
          ${song.ccli ? `<p style="margin-top:6px"><strong>CCLI #:</strong> <code>${escapeHtml(song.ccli)}</code></p>` : ""}
          <div class="lyrics-links-row">
            <a class="btn btn-sm btn-secondary" href="${urls.lyrics}" target="_blank" rel="noopener noreferrer">${urls.isDirectLyrics ? "View Official Lyrics" : "Search Lyrics (Genius)"}</a>
            <a class="btn btn-sm btn-secondary" href="${urls.ccli}" target="_blank" rel="noopener noreferrer">${song.ccli ? `CCLI #${escapeHtml(song.ccli)}` : "CCLI SongSelect"}</a>
            ${song.category === "confirmed" ? `<a class="btn btn-sm btn-secondary" href="${urls.bethel}" target="_blank" rel="noopener noreferrer">Bethel Catalog</a>` : ""}
          </div>
        </div>
      </div>
      <div class="decision-bar">
        <label class="flag-pill-check">
          <input type="checkbox" data-flag-id="${song.id}" ${flagged ? "checked" : ""} />
          <span>${labelText}</span>
        </label>
        ${flagged ? `<button class="btn btn-sm btn-primary" data-open-edits="1">Send Suggested Edits</button>` : ""}
      </div>`;
  }

  function updateExternalLookupUI(filteredCount) {
    const q = state.search.trim();
    const bar = document.getElementById("externalLookupBar");
    const emptyExt = document.getElementById("emptyExternalActions");

    if (!q) {
      bar.style.display = "none";
      emptyExt.style.display = "none";
      return;
    }

    const urls = getExternalUrlsForQuery(q);

    if (filteredCount > 0) {
      bar.style.display = "flex";
      emptyExt.style.display = "none";
      document.getElementById("extQueryText").textContent = q;
      document.getElementById("extBethelLink").href = urls.bethel;
      document.getElementById("extCcliLink").href = urls.ccli;
      document.getElementById("extPraiseLink").href = urls.praise;
      document.getElementById("extLyricsLink").href = urls.lyrics;
    } else {
      bar.style.display = "none";
      emptyExt.style.display = "block";
      document.getElementById("emptyQueryText").textContent = q;
      document.getElementById("emptyBethelLink").href = urls.bethel;
      document.getElementById("emptyCcliLink").href = urls.ccli;
      document.getElementById("emptyPraiseLink").href = urls.praise;
    }
  }

  function renderResults() {
    const filtered = getFilteredSongs();
    const total = window.AUDIT_SONGS.length;
    document.getElementById("resultsInfo").textContent = `Showing ${filtered.length} of ${total} songs`;
    updateExternalLookupUI(filtered.length);

    const tableWrap = document.getElementById("tableWrap");
    const cardsWrap = document.getElementById("cardsWrap");
    const emptyState = document.getElementById("emptyState");

    if (filtered.length === 0) {
      tableWrap.style.display = "none";
      cardsWrap.style.display = "none";
      emptyState.style.display = "block";
      return;
    }

    emptyState.style.display = "none";

    if (state.view === "table") {
      tableWrap.style.display = "block";
      cardsWrap.style.display = "none";

      const tbody = document.getElementById("tableBody");
      const rows = [];
      for (const song of filtered) {
        const isExpanded = state.expandedIds.has(song.id);
        const flagged = isFlagged(song);
        const flagType = state.flagged[song.id];
        const urls = getSongLookupUrls(song);
        const ccliHtml = song.ccli ? `<span class="ccli-tag">#${escapeHtml(song.ccli)}</span>` : "";
        const checkTip = song.category === "confirmed"
          ? (flagged ? "Flagged as Not Bethel — click to undo" : "Check to suggest marking as NOT Bethel")
          : (flagged ? "Flagged as Bethel — click to undo" : "Check to suggest marking as Bethel");

        const rowClasses = [
          "song-row",
          isExpanded ? "expanded" : "",
          flagged ? "flagged-edit" : "",
          flagType === "suggest_non_bethel" ? "flagged-not-bethel" : ""
        ].filter(Boolean).join(" ");

        rows.push(`
          <tr class="${rowClasses}" data-row-id="${song.id}">
            <td class="check-cell">
              <input type="checkbox" class="flag-check" data-flag-id="${song.id}" ${flagged ? "checked" : ""} aria-label="${escapeHtml(checkTip)} for ${escapeHtml(song.title)}" title="${escapeHtml(checkTip)}" />
            </td>
            <td>
              <div class="song-title-main">${escapeHtml(song.title)}${ccliHtml}</div>
              <div class="song-artist-sub">${escapeHtml(song.artist)}</div>
            </td>
            <td>
              ${renderStatusBadge(song)}
              <div>${renderMiniTags(song)}</div>
            </td>
            <td>${renderSplitBar(song)}</td>
            <td class="num">${song.bmpPct > 0 ? `<span class="pct-bmp">${fmtPct(song.bmpPct, song.pctStatus)}</span>` : `<span class="pct-muted">${fmtPct(song.bmpPct, song.pctStatus)}</span>`}</td>
            <td class="num">${song.bwpPct > 0 ? `<span class="pct-bwp">${fmtPct(song.bwpPct, song.pctStatus)}</span>` : `<span class="pct-muted">${fmtPct(song.bwpPct, song.pctStatus)}</span>`}</td>
            <td class="num">${song.directPct > 0 ? `<span class="pct-strong">${fmtPct(song.directPct, song.pctStatus)}</span>` : `<span class="pct-muted">${fmtPct(song.directPct, song.pctStatus)}</span>`}</td>
            <td>
              <div class="row-actions">
                <a class="btn btn-sm btn-ghost" href="${urls.lyrics}" target="_blank" rel="noopener noreferrer" title="Look up chorus lyrics for ${escapeHtml(song.title)}">Lyrics</a>
                <button class="btn btn-sm btn-ghost" data-toggle-id="${song.id}">
                  ${isExpanded ? "Hide" : "Info"}
                </button>
              </div>
            </td>
          </tr>`);

        if (isExpanded) {
          rows.push(`<tr class="detail-row"><td colspan="8">${renderDetailPanel(song)}</td></tr>`);
        }
      }
      tbody.innerHTML = rows.join("");
    } else {
      tableWrap.style.display = "none";
      cardsWrap.style.display = "grid";

      cardsWrap.innerHTML = filtered
        .map((song) => {
          const flagged = isFlagged(song);
          const urls = getSongLookupUrls(song);
          const checkLabel = song.category === "confirmed"
            ? (flagged ? "Flagged: Not Bethel" : "Suggest: Not Bethel")
            : (flagged ? "Flagged: Is Bethel" : "Suggest: Is Bethel");
          const ccliHtml = song.ccli ? `<span class="ccli-tag">#${escapeHtml(song.ccli)}</span>` : "";

          return `
            <article class="song-card ${flagged ? "flagged-edit" : ""}">
              <div class="song-card-head">
                <div>
                  <div class="song-title-main">${escapeHtml(song.title)}${ccliHtml}</div>
                  <div class="song-artist-sub">${escapeHtml(song.artist)}</div>
                </div>
                ${renderStatusBadge(song)}
              </div>
              ${renderSplitBar(song)}
              <div class="song-card-nums">
                <div><span>BMP (ASCAP)</span><strong class="${song.bmpPct > 0 ? "pct-bmp" : "pct-muted"}">${fmtPct(song.bmpPct, song.pctStatus)}</strong></div>
                <div><span>BWP (BMI)</span><strong class="${song.bwpPct > 0 ? "pct-bwp" : "pct-muted"}">${fmtPct(song.bwpPct, song.pctStatus)}</strong></div>
                <div><span>Direct Total</span><strong>${fmtPct(song.directPct, song.pctStatus)}</strong></div>
              </div>
              <p class="song-card-notes">${escapeHtml(song.notes)}</p>
              <div class="decision-bar" style="margin-top:0; padding-top:8px;">
                <label class="flag-pill-check">
                  <input type="checkbox" data-flag-id="${song.id}" ${flagged ? "checked" : ""} />
                  <span>${checkLabel}</span>
                </label>
                <a class="btn btn-sm btn-secondary" href="${urls.lyrics}" target="_blank" rel="noopener noreferrer">View Lyrics</a>
                <a class="btn btn-sm btn-ghost" href="${urls.ccli}" target="_blank" rel="noopener noreferrer">${song.ccli ? `CCLI #${escapeHtml(song.ccli)}` : "CCLI"}</a>
              </div>
            </article>`;
        })
        .join("");
    }
  }

  function renderAll() {
    renderCountsAndDist();
    renderResults();
  }

  function setStatus(status) {
    state.status = status;
    document.querySelectorAll(".pill[data-status]").forEach((el) => {
      el.classList.toggle("active", el.dataset.status === status);
    });
    renderResults();
  }

  function resetFilters() {
    state.search = "";
    state.status = "all";
    state.entity = "all";
    state.tag = "all";
    state.sort = "direct_desc";
    state.minPct = 0;
    state.includeHeritage = false;
    state.includeUnlisted = true;

    document.getElementById("searchInput").value = "";
    document.getElementById("entityFilter").value = "all";
    document.getElementById("tagFilter").value = "all";
    document.getElementById("sortSelect").value = "direct_desc";
    document.getElementById("minPctSlider").value = "0";
    document.getElementById("minPctVal").textContent = "0%";
    document.getElementById("chkIncludeHeritage").checked = false;
    document.getElementById("chkIncludeUnlisted").checked = true;

    setStatus("all");
  }

  // Build Suggested Edits Email Body
  function buildEmailPayload() {
    const songMap = new Map(window.AUDIT_SONGS.map((s) => [s.id, s]));
    const toNonBethel = [];
    const toBethel = [];

    for (const [id, action] of Object.entries(state.flagged)) {
      const s = songMap.get(id);
      if (!s) continue;
      const line = `- ${s.title} (${s.artist})${s.ccli ? ` [CCLI #${s.ccli}]` : ""}`;
      if (action === "suggest_non_bethel") toNonBethel.push(line);
      else toBethel.push(line);
    }

    const name = document.getElementById("senderName").value.trim();
    const note = document.getElementById("senderNote").value.trim();
    const totalFlagged = toNonBethel.length + toBethel.length;

    const lines = ["Hi,", "", "Here are suggested edits for the Worship Song Publishing & Royalty Lookup:", ""];

    if (toNonBethel.length > 0) {
      lines.push(`SUGGESTED CHANGE TO NON-BETHEL (${toNonBethel.length}):`);
      lines.push(...toNonBethel, "");
    }
    if (toBethel.length > 0) {
      lines.push(`SUGGESTED CHANGE TO BETHEL PUBLISHING (${toBethel.length}):`);
      lines.push(...toBethel, "");
    }
    if (totalFlagged === 0) {
      lines.push("(No specific songs checked — general note / new song suggestion below)", "");
    }
    if (note) {
      lines.push("ADDITIONAL NOTES:", note, "");
    }
    if (name) {
      lines.push(`Sent by: ${name}`);
    }

    const subject = totalFlagged > 0
      ? `Worship Songlist — ${totalFlagged} Suggested Edit${totalFlagged === 1 ? "" : "s"}`
      : "Worship Songlist — Suggested Edit / Note";

    const body = lines.join("\n").trim();
    return { subject, body, totalFlagged };
  }

  function updateEditsModal() {
    const { subject, body, totalFlagged } = buildEmailPayload();
    document.getElementById("emailPreview").textContent = `To: ${CONTACT_EMAIL}\nSubject: ${subject}\n\n${body}`;
    document.getElementById("editsSummaryCount").textContent =
      totalFlagged > 0 ? `(${totalFlagged} song${totalFlagged === 1 ? "" : "s"} checked)` : "(0 songs checked)";

    const mailtoHref = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    const gmailHref = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(CONTACT_EMAIL)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

    document.getElementById("btnOpenMailto").setAttribute("href", mailtoHref);
    document.getElementById("btnOpenGmail").setAttribute("href", gmailHref);
    document.getElementById("btnModalClear").style.display = totalFlagged > 0 ? "inline-flex" : "none";
  }

  function openEditsModal() {
    updateEditsModal();
    document.getElementById("editsModal").style.display = "grid";
  }

  // Export CSV
  function exportCsv() {
    const rows = getFilteredSongs();
    const headers = [
      "Song Title",
      "Artist",
      "CCLI",
      "Status",
      "Bethel Music Pub % (ASCAP)",
      "Bethel Worship Pub % (BMI)",
      "Direct Bethel Total %",
      "Heritage Worship % (Admin)",
      "Combined Bethel + Heritage %",
      "Bethel Writers",
      "Other Publishers",
      "Notes"
    ];

    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [headers.map(esc).join(",")];

    for (const s of rows) {
      lines.push(
        [
          s.title,
          s.artist,
          s.ccli,
          s.category === "confirmed" ? "Bethel Publishing" : "Non-Bethel",
          s.bmpPct === null ? "Not Listed" : s.bmpPct,
          s.bwpPct === null ? "Not Listed" : s.bwpPct,
          s.directPct === null ? "Not Listed" : s.directPct,
          s.heritagePct === null ? "Not Listed" : s.heritagePct,
          s.combinedPct === null ? "Not Listed" : s.combinedPct,
          s.bethelWriters,
          s.otherPublishers,
          s.notes
        ]
          .map(esc)
          .join(",")
      );
    }

    const blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "worship_song_publishing_lookup.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Theme Toggle
  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    applyTheme(saved || (prefersDark ? "dark" : "light"));
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    document.getElementById("iconSun").style.display = theme === "dark" ? "block" : "none";
    document.getElementById("iconMoon").style.display = theme === "dark" ? "none" : "block";
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }

  function initEvents() {
    document.getElementById("searchInput").addEventListener("input", (e) => {
      state.search = e.target.value;
      renderResults();
    });

    document.getElementById("entityFilter").addEventListener("change", (e) => {
      state.entity = e.target.value;
      renderResults();
    });

    document.getElementById("tagFilter").addEventListener("change", (e) => {
      state.tag = e.target.value;
      renderResults();
    });

    document.getElementById("sortSelect").addEventListener("change", (e) => {
      state.sort = e.target.value;
      renderResults();
    });

    document.getElementById("minPctSlider").addEventListener("input", (e) => {
      state.minPct = Number(e.target.value);
      document.getElementById("minPctVal").textContent = state.minPct + "%";
      renderResults();
    });

    document.getElementById("chkIncludeHeritage").addEventListener("change", (e) => {
      state.includeHeritage = e.target.checked;
      renderResults();
    });

    document.getElementById("chkIncludeUnlisted").addEventListener("change", (e) => {
      state.includeUnlisted = e.target.checked;
      renderResults();
    });

    document.querySelectorAll(".pill[data-status]").forEach((btn) => {
      btn.addEventListener("click", () => setStatus(btn.dataset.status));
    });

    document.querySelectorAll(".kpi-card[data-quick-status]").forEach((card) => {
      card.addEventListener("click", () => setStatus(card.dataset.quickStatus));
    });

    document.getElementById("kpiEditsCard").addEventListener("click", openEditsModal);

    document.getElementById("distBars").addEventListener("click", (e) => {
      const bucketEl = e.target.closest(".dist-bucket");
      if (!bucketEl) return;
      const key = bucketEl.dataset.bucket;
      resetFilters();
      setStatus("confirmed");
      if (key === "100") {
        state.minPct = 100;
        state.includeUnlisted = false;
      } else if (key === "50-99") {
        state.minPct = 50;
        state.includeUnlisted = false;
      } else if (key === "25-49") {
        state.minPct = 25;
        state.includeUnlisted = false;
      } else if (key === "1-24") {
        state.minPct = 1;
        state.includeUnlisted = false;
      }
      document.getElementById("minPctSlider").value = String(state.minPct);
      document.getElementById("minPctVal").textContent = state.minPct + "%";
      document.getElementById("chkIncludeUnlisted").checked = state.includeUnlisted;
      renderResults();
    });

    document.getElementById("btnResetFilters").addEventListener("click", resetFilters);
    document.getElementById("btnEmptyReset").addEventListener("click", resetFilters);

    document.querySelectorAll(".view-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.view = btn.dataset.view;
        state.userPickedView = true;
        syncViewToggleUI();
        renderResults();
      });
    });

    if (window.matchMedia) {
      const mobileMq = window.matchMedia("(max-width: 768px)");
      const handleMediaChange = (e) => {
        if (state.userPickedView) return;
        state.view = e.matches ? "cards" : "table";
        syncViewToggleUI();
        renderResults();
      };
      if (mobileMq.addEventListener) mobileMq.addEventListener("change", handleMediaChange);
      else if (mobileMq.addListener) mobileMq.addListener(handleMediaChange);
    }

    // Flag checkbox toggle
    document.getElementById("mainContent").addEventListener("change", (e) => {
      const cb = e.target.closest("input[data-flag-id]");
      if (!cb) return;
      const id = cb.dataset.flagId;
      const song = window.AUDIT_SONGS.find((s) => s.id === id);
      if (!song) return;
      if (cb.checked) {
        state.flagged[id] = getFlagActionForSong(song);
      } else {
        delete state.flagged[id];
      }
      saveFlagged();
      renderAll();
    });

    // Expand / open edits modal
    document.getElementById("mainContent").addEventListener("click", (e) => {
      if (e.target.closest("[data-open-edits]")) {
        openEditsModal();
        return;
      }
      if (e.target.closest("input[data-flag-id]") || e.target.closest(".flag-pill-check") || e.target.closest(".check-cell")) {
        return;
      }
      const togBtn = e.target.closest("[data-toggle-id]");
      if (togBtn) {
        const id = togBtn.dataset.toggleId;
        if (state.expandedIds.has(id)) state.expandedIds.delete(id);
        else state.expandedIds.add(id);
        renderResults();
        return;
      }
      const row = e.target.closest("tr.song-row");
      if (row && !e.target.closest("button") && !e.target.closest("a")) {
        const id = row.dataset.rowId;
        if (state.expandedIds.has(id)) state.expandedIds.delete(id);
        else state.expandedIds.add(id);
        renderResults();
      }
    });

    function requestAddCurrentSearch() {
      const q = state.search.trim();
      const noteEl = document.getElementById("senderNote");
      if (q) {
        const line = `Please check and add song: "${q}"`;
        if (!noteEl.value.includes(q)) {
          noteEl.value = noteEl.value.trim() ? `${noteEl.value.trim()}\n${line}` : line;
        }
      }
      openEditsModal();
    }

    document.getElementById("btnRequestAddSong").addEventListener("click", requestAddCurrentSearch);
    document.getElementById("btnEmptyRequestAdd").addEventListener("click", requestAddCurrentSearch);

    document.getElementById("btnClearFlags").addEventListener("click", () => {
      state.flagged = {};
      saveFlagged();
      renderAll();
    });

    document.getElementById("btnExportCsv").addEventListener("click", exportCsv);

    // Send Suggested Edits Modal
    const modal = document.getElementById("editsModal");
    document.getElementById("btnSendEdits").addEventListener("click", openEditsModal);
    document.getElementById("btnCloseModal").addEventListener("click", () => (modal.style.display = "none"));
    modal.addEventListener("click", (e) => {
      if (e.target === modal) modal.style.display = "none";
    });
    document.getElementById("senderName").addEventListener("input", updateEditsModal);
    document.getElementById("senderNote").addEventListener("input", updateEditsModal);

    document.getElementById("btnModalClear").addEventListener("click", () => {
      state.flagged = {};
      saveFlagged();
      renderAll();
      updateEditsModal();
    });

    document.getElementById("btnCopySummary").addEventListener("click", async () => {
      const { subject, body } = buildEmailPayload();
      const text = `Subject: ${subject}\n\n${body}`;
      try {
        await navigator.clipboard.writeText(text);
        const btn = document.getElementById("btnCopySummary");
        btn.textContent = "Copied!";
        setTimeout(() => (btn.textContent = "Copy Summary"), 1600);
      } catch {
        alert("Could not auto-copy; please select the text in the preview box and press Ctrl+C / Cmd+C.");
      }
    });

    document.getElementById("btnTheme").addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme") || "light";
      applyTheme(cur === "dark" ? "light" : "dark");
    });
  }

  function syncViewToggleUI() {
    document.querySelectorAll(".view-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.view === state.view);
    });
  }

  initTheme();
  syncViewToggleUI();
  initEvents();
  renderAll();
})();
