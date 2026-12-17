import { GOOGLE_ICON_SVG, TMDB_IMG_W342 } from "../config.js";
import { getGoogleShowtimesUrl } from "../share.js";
import {
  escapeHtml,
  filterShowingsList,
  isPastShowtime,
  isSpecialFormat,
  isTodayISO,
  isVoseFormat
} from "../timeUtils.js";

function renderCinemaStrip(el, state, favoriteCinemas, helpers, onSelectCinema) {
  if (!el.cinemaStrip) return;

  if (state.selectedCinema !== "all" && !favoriteCinemas.some((c) => c.id === state.selectedCinema)) {
    state.selectedCinema = "all";
  }

  const totalUnique = helpers.buildUnifiedCinemaCatalog().length;
  const pills = [
    `<button type="button" class="cinema-pill ${state.selectedCinema === "all" ? "active" : ""}" data-cinema="all">
      <span>Todos</span>
      <span class="cinema-count-badge">${totalUnique}</span>
    </button>`
  ];

  favoriteCinemas.forEach((c) => {
    const rec = helpers.getCinemaRecord(c.id);
    const count = rec && Array.isArray(rec.movies) ? rec.movies.length : 0;
    const isLoading = helpers.isCinemaLoading(c.id);
    const hasErr = Boolean(helpers.getCinemaError(c.id)) || (rec && count === 0);

    pills.push(`
      <button type="button" class="cinema-pill ${state.selectedCinema === c.id ? "active" : ""}" data-cinema="${c.id}">
        ${isLoading ? '<span class="mini-spinner"></span>' : ""}
        ${!isLoading && hasErr ? '<span class="cinema-warn-dot"></span>' : ""}
        <span>${escapeHtml(c.name)}</span>
        <span class="cinema-count-badge">${count}</span>
      </button>
    `);
  });

  el.cinemaStrip.innerHTML = pills.join("");
  el.cinemaStrip.querySelectorAll(".cinema-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      onSelectCinema(btn.getAttribute("data-cinema") || "all");
    });
  });
}

export function renderCinemasView({ el, state, favoriteCinemas, helpers, callbacks }) {
  helpers.updateSyncIndicators();
  renderCinemaStrip(el, state, favoriteCinemas, helpers, callbacks.onSelectCinema);

  const selectedObj = favoriteCinemas.find((c) => c.id === state.selectedCinema);
  const dayObj = helpers.getSelectedDayObj();
  const todaySelected = isTodayISO(state.selectedDate);

  if (el.cinemasTimeStrip) {
    el.cinemasTimeStrip.querySelectorAll("[data-timeslot]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-timeslot") === state.timeSlot);
    });
  }
  if (el.btnHidePastCinemas) {
    el.btnHidePastCinemas.classList.toggle("hidden", !todaySelected);
    el.btnHidePastCinemas.classList.toggle("active", state.hidePastShowtimes);
  }

  if (el.cinemaActionRight) {
    if (selectedObj) {
      el.cinemaActionRight.innerHTML = `
        <a href="${escapeHtml(selectedObj.webUrl)}" target="_blank" rel="noopener noreferrer" class="btn-text">Web oficial ↗</a>
        <a href="${escapeHtml(getGoogleShowtimesUrl(selectedObj.googleQuery))}" target="_blank" rel="noopener noreferrer" class="btn-text">${GOOGLE_ICON_SVG}<span>Google ↗</span></a>
      `;
    } else {
      el.cinemaActionRight.innerHTML = "";
    }
  }

  if (el.cinemaQuickLinks) {
    if (!selectedObj) {
      el.cinemaQuickLinks.innerHTML =
        `<span>Webs oficiales:</span>` +
        favoriteCinemas
          .map((c) => `<a href="${escapeHtml(c.webUrl)}" target="_blank" rel="noopener noreferrer" class="btn-text">${escapeHtml(c.short)} ↗</a>`)
          .join("");
    } else {
      el.cinemaQuickLinks.innerHTML = `<span>${escapeHtml(selectedObj.name)} · ${escapeHtml(selectedObj.city)} (${escapeHtml(selectedObj.zone)})</span>`;
    }
  }

  if (el.cinemaErrorSlot) {
    if (selectedObj) {
      const errMsg = helpers.getCinemaError(selectedObj.id);
      const rec = helpers.getCinemaRecord(selectedObj.id);
      if (errMsg) {
        el.cinemaErrorSlot.innerHTML = `
          <div class="cinema-error-banner">
            <span>${escapeHtml(selectedObj.name)}: ${escapeHtml(errMsg)}</span>
            <div style="display:flex; gap:10px; align-items:center;">
              <button id="btn-retry-selected-cinema" type="button" class="btn-ghost">Reintentar</button>
              <a href="${escapeHtml(selectedObj.webUrl)}" target="_blank" rel="noopener noreferrer" class="subtle-link">Web oficial ↗</a>
            </div>
          </div>
        `;
        const retryBtn = document.getElementById("btn-retry-selected-cinema");
        if (retryBtn) retryBtn.addEventListener("click", () => callbacks.onRetryCinema(selectedObj.id));
      } else if (rec && rec.movies.length === 0 && !helpers.isCinemaLoading(selectedObj.id)) {
        el.cinemaErrorSlot.innerHTML = `
          <div class="cinema-error-banner">
            <span>Sin horarios publicados para <strong>${escapeHtml(selectedObj.name)}</strong> (${escapeHtml(dayObj.phrase)}).</span>
            <a href="${escapeHtml(selectedObj.webUrl)}" target="_blank" rel="noopener noreferrer" class="subtle-link">Ver web oficial ↗</a>
          </div>
        `;
      } else {
        el.cinemaErrorSlot.innerHTML = "";
      }
    } else {
      const failed = favoriteCinemas.filter((c) => {
        const rec = helpers.getCinemaRecord(c.id);
        return Boolean(helpers.getCinemaError(c.id)) || (rec && rec.movies.length === 0);
      });
      if (failed.length > 0 && !favoriteCinemas.some((c) => helpers.isCinemaLoading(c.id))) {
        el.cinemaErrorSlot.innerHTML = `
          <div class="cinema-error-banner">
            <span>Sin sesiones publicadas para ${escapeHtml(dayObj.phrase)} en: <strong>${failed.map((c) => escapeHtml(c.short)).join(", ")}</strong>.</span>
          </div>
        `;
      } else {
        el.cinemaErrorSlot.innerHTML = "";
      }
    }
  }

  const catalog = helpers.buildUnifiedCinemaCatalog();
  const q = state.cinemasSearch.trim().toLowerCase();
  const timeOpts = {
    timeSlot: state.timeSlot,
    hidePast: todaySelected && state.hidePastShowtimes,
    dateIso: state.selectedDate
  };

  const rows = [];
  catalog.forEach((item) => {
    if (q) {
      const hay = `${item.title} ${item.rawTitle}`.toLowerCase();
      if (!hay.includes(q)) return;
    }

    const cinemaIds = state.selectedCinema === "all"
      ? item.cinemaIds
      : (item.cinemaIds.includes(state.selectedCinema) ? [state.selectedCinema] : []);
    if (!cinemaIds.length) return;

    const filteredBlocks = [];
    cinemaIds.forEach((cid) => {
      const byFmt = (item.cinemasMap[cid] || []).filter((s) => {
        if (state.cinemasFormat === "vose") return isVoseFormat(s.format, item.rawTitle);
        if (state.cinemasFormat === "special") return isSpecialFormat(s.format);
        return true;
      });
      const showings = filterShowingsList(byFmt, timeOpts);
      if (showings.length > 0) {
        filteredBlocks.push({ cinemaId: cid, showings });
      }
    });

    if (filteredBlocks.length > 0) {
      rows.push({ item, blocks: filteredBlocks });
    }
  });

  rows.sort((a, b) => {
    const countA = a.blocks.reduce((acc, bl) => acc + bl.showings.reduce((s, sh) => s + sh.times.length, 0), 0);
    const countB = b.blocks.reduce((acc, bl) => acc + bl.showings.reduce((s, sh) => s + sh.times.length, 0), 0);
    if (countB !== countA) return countB - countA;
    return a.item.title.localeCompare(b.item.title, "es");
  });

  if (!rows.length) {
    const anyLoading = favoriteCinemas.some((c) => helpers.isCinemaLoading(c.id));
    el.scheduleList.innerHTML = `
      <div class="empty-state">
        <h3>${anyLoading ? `Cargando horarios para ${escapeHtml(dayObj.phrase)}...` : `No hay sesiones para ${escapeHtml(dayObj.phrase)}`}</h3>
        <p>${
          anyLoading
            ? "Consultando tus cines favoritos. En unos segundos aparecerán las sesiones."
            : "Prueba con otra franja horaria, desactiva filtros o cambia de día."
        }</p>
        <div class="empty-cinema-links">
          ${favoriteCinemas.map((c) => `<a href="${escapeHtml(c.webUrl)}" target="_blank" rel="noopener noreferrer" class="btn-text">${escapeHtml(c.name)} ↗</a>`).join("")}
        </div>
      </div>
    `;
    return;
  }

  el.scheduleList.innerHTML = rows
    .map((row, idx) => {
      const m = row.item.tmdb;
      const posterUrl = m && m.poster_path ? TMDB_IMG_W342 + m.poster_path : "";
      const rating = m && m.vote_average > 0 ? `★ ${m.vote_average.toFixed(1)}` : "";
      const genre = m && Array.isArray(m.genre_ids)
        ? m.genre_ids.map((id) => state.genresMap[id]).filter(Boolean).slice(0, 2).join(" · ")
        : "";

      const blocksHtml = row.blocks
        .map((bl) => {
          const cObj = favoriteCinemas.find((c) => c.id === bl.cinemaId);
          const cName = cObj ? cObj.name : bl.cinemaId;
          const formatsHtml = bl.showings
            .map(
              (sh) => `
              <div class="format-line">
                <span class="format-tag">${escapeHtml(sh.format)}</span>
                <div class="times-row">
                  ${sh.times
                    .map((t) => {
                      const pastCls = todaySelected && isPastShowtime(t, state.selectedDate) ? " is-past" : "";
                      return `<span class="time-pill${pastCls}">${escapeHtml(t)}</span>`;
                    })
                    .join("")}
                </div>
              </div>
            `
            )
            .join("");

          return `
            <div class="schedule-cinema-block">
              ${state.selectedCinema === "all" ? `<div class="schedule-cinema-label">${escapeHtml(cName)}</div>` : ""}
              ${formatsHtml}
            </div>
          `;
        })
        .join("");

      return `
        <article class="schedule-row" data-row-idx="${idx}">
          <div class="schedule-thumb" data-open-detail="1">
            ${
              posterUrl
                ? `<img src="${escapeHtml(posterUrl)}" alt="${escapeHtml(row.item.title)}" loading="lazy" onerror="this.style.display='none'">`
                : escapeHtml((row.item.title || "C").slice(0, 2).toUpperCase())
            }
          </div>
          <div class="schedule-body">
            <div class="schedule-head">
              <div class="schedule-title-wrap">
                <h3 class="schedule-title" data-open-detail="1">${escapeHtml(row.item.title)}</h3>
                ${rating ? `<span class="schedule-rating">${rating}</span>` : ""}
                ${genre ? `<span class="schedule-genre">${escapeHtml(genre)}</span>` : ""}
              </div>
              <button type="button" class="btn-text" data-open-trailer="1">▶ Tráiler</button>
            </div>
            <div class="schedule-groups">${blocksHtml}</div>
          </div>
        </article>
      `;
    })
    .join("");

  el.scheduleList.querySelectorAll(".schedule-row").forEach((rowEl) => {
    const idx = Number(rowEl.getAttribute("data-row-idx"));
    const row = rows[idx];
    if (!row) return;
    rowEl.querySelectorAll("[data-open-detail]").forEach((target) => {
      target.addEventListener("click", () => callbacks.onOpenDetail(row.item, false));
    });
    const trBtn = rowEl.querySelector("[data-open-trailer]");
    if (trBtn) {
      trBtn.addEventListener("click", () => callbacks.onOpenDetail(row.item, true));
    }
  });
}
