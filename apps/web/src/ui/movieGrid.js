import { TMDB_IMG_W342 } from "../config.js";
import { escapeHtml, filterShowingsList, isTodayISO } from "../timeUtils.js";

function renderSkeletons(container) {
  if (!container) return;
  let html = "";
  for (let i = 0; i < 10; i++) {
    html += `
      <div>
        <div class="skeleton-poster"></div>
        <div class="skeleton-line"></div>
        <div class="skeleton-line short"></div>
      </div>
    `;
  }
  container.innerHTML = html;
}

function renderGenreStrip(el, state, sourceItems, onGenreChange) {
  if (!el.genreStrip) return;
  const genreCounts = new Map();

  sourceItems.forEach((item) => {
    const gIds = item.tmdb ? item.tmdb.genre_ids || [] : item.genre_ids || [];
    gIds.forEach((gid) => {
      if (state.genresMap[gid]) {
        genreCounts.set(gid, (genreCounts.get(gid) || 0) + 1);
      }
    });
  });

  const sortedGenres = Array.from(genreCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12);

  if (state.moviesGenre !== "all" && !genreCounts.has(Number(state.moviesGenre))) {
    state.moviesGenre = "all";
  }

  const html = [
    `<button type="button" class="genre-pill ${state.moviesGenre === "all" ? "active" : ""}" data-genre="all">Todos los géneros</button>`,
    ...sortedGenres.map(
      ([gid]) => `
        <button type="button" class="genre-pill ${String(state.moviesGenre) === String(gid) ? "active" : ""}" data-genre="${gid}">
          ${escapeHtml(state.genresMap[gid])}
        </button>
      `
    )
  ];

  el.genreStrip.innerHTML = html.join("");
  el.genreStrip.querySelectorAll(".genre-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      onGenreChange(btn.getAttribute("data-genre") || "all");
    });
  });
}

function renderMoviesCinemaStrip(el, state, favoriteCinemas, catalog, helpers, callbacks) {
  if (!el.moviesCinemaStrip) return;
  if (state.moviesMode !== "my_cinemas") {
    el.moviesCinemaStrip.classList.add("hidden");
    return;
  }
  el.moviesCinemaStrip.classList.remove("hidden");

  if (state.moviesCinemaFilter !== "all" && !favoriteCinemas.some((c) => c.id === state.moviesCinemaFilter)) {
    state.moviesCinemaFilter = "all";
  }

  const pills = [
    `<button type="button" class="cinema-pill ${state.moviesCinemaFilter === "all" ? "active" : ""}" data-mc="all">
      <span>Todos</span>
      <span class="cinema-count-badge">${catalog.length}</span>
    </button>`
  ];

  favoriteCinemas.forEach((c) => {
    const count = catalog.filter((item) => item.cinemaIds.includes(c.id)).length;
    const isLoading = helpers.isCinemaLoading(c.id);
    const hasErr = Boolean(helpers.getCinemaError(c.id));
    pills.push(`
      <button type="button" class="cinema-pill ${state.moviesCinemaFilter === c.id ? "active" : ""}" data-mc="${c.id}">
        ${isLoading ? '<span class="mini-spinner"></span>' : ""}
        ${hasErr ? '<span class="cinema-warn-dot"></span>' : ""}
        <span>${escapeHtml(c.short)}</span>
        <span class="cinema-count-badge">${count}</span>
      </button>
    `);
  });

  pills.push(
    `<button type="button" class="cinema-pill edit-pill" data-open-picker="1">
      <span>+ Cambiar cines</span>
    </button>`
  );

  el.moviesCinemaStrip.innerHTML = pills.join("");
  el.moviesCinemaStrip.querySelectorAll("[data-mc]").forEach((btn) => {
    btn.addEventListener("click", () => {
      callbacks.onCinemaFilterChange(btn.getAttribute("data-mc") || "all");
    });
  });
  const editBtn = el.moviesCinemaStrip.querySelector("[data-open-picker]");
  if (editBtn) {
    editBtn.addEventListener("click", callbacks.onOpenPicker);
  }
}

function getFilteredSessionCount(item, cinemaFilter, filterOpts) {
  const targetIds = cinemaFilter === "all"
    ? item.cinemaIds
    : item.cinemaIds.filter((cid) => cid === cinemaFilter);
  let total = 0;
  targetIds.forEach((cid) => {
    const filtered = filterShowingsList(item.cinemasMap[cid] || [], filterOpts);
    filtered.forEach((sh) => {
      total += sh.times.length;
    });
  });
  return total;
}

export function renderMoviesView({ el, state, favoriteCinemas, catalog, tmdbShowtimesMap, helpers, callbacks }) {
  const isMy = state.moviesMode === "my_cinemas";
  const todaySelected = isTodayISO(state.selectedDate);

  if (el.modeCountMy) el.modeCountMy.textContent = String(catalog.length);
  if (el.modeCountSpain) el.modeCountSpain.textContent = String(state.movies.length);

  if (el.modeMyCinemas) {
    el.modeMyCinemas.classList.toggle("active", isMy);
    el.modeMyCinemas.setAttribute("aria-selected", String(isMy));
  }
  if (el.modeSpain) {
    el.modeSpain.classList.toggle("active", !isMy);
    el.modeSpain.setAttribute("aria-selected", String(!isMy));
  }

  if (el.btnVoseOnly) {
    el.btnVoseOnly.classList.toggle("hidden", !isMy);
    el.btnVoseOnly.classList.toggle("active", state.moviesVoseOnly);
  }
  if (el.btnRating7) {
    el.btnRating7.classList.toggle("active", state.moviesRating7);
  }
  if (el.moviesTimeStrip) {
    el.moviesTimeStrip.classList.toggle("hidden", !isMy);
    el.moviesTimeStrip.querySelectorAll("[data-timeslot]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-timeslot") === state.timeSlot);
    });
  }
  if (el.btnHidePastMovies) {
    el.btnHidePastMovies.classList.toggle("hidden", !todaySelected);
    el.btnHidePastMovies.classList.toggle("active", state.hidePastShowtimes);
  }

  renderMoviesCinemaStrip(el, state, favoriteCinemas, catalog, helpers, callbacks);

  const anyCinemaLoading = favoriteCinemas.some((c) => helpers.isCinemaLoading(c.id));
  const showSkeleton =
    (!isMy && state.moviesLoading && state.movies.length === 0) ||
    (isMy && anyCinemaLoading && catalog.length === 0);

  if (showSkeleton) {
    renderSkeletons(el.moviesSkeleton);
    el.moviesSkeleton.classList.remove("hidden");
    el.moviesGrid.classList.add("hidden");
    el.moviesEmpty.classList.add("hidden");
    return;
  }

  el.moviesSkeleton.classList.add("hidden");
  const q = state.moviesSearch.trim().toLowerCase();

  if (isMy) {
    renderGenreStrip(el, state, catalog, callbacks.onGenreChange);

    const timeOpts = {
      timeSlot: state.timeSlot,
      hidePast: todaySelected && state.hidePastShowtimes,
      dateIso: state.selectedDate
    };

    const list = catalog
      .map((item) => ({
        item,
        matchingSessions: getFilteredSessionCount(item, state.moviesCinemaFilter, timeOpts)
      }))
      .filter(({ item, matchingSessions }) => {
        if (state.moviesCinemaFilter !== "all" && !item.cinemaIds.includes(state.moviesCinemaFilter)) {
          return false;
        }
        if ((state.timeSlot !== "all" || (todaySelected && state.hidePastShowtimes)) && matchingSessions === 0) {
          return false;
        }
        if (state.moviesVoseOnly && !item.hasVose) return false;
        const vote = item.tmdb && typeof item.tmdb.vote_average === "number" ? item.tmdb.vote_average : 0;
        if (state.moviesRating7 && vote < 7) return false;
        if (state.moviesGenre !== "all") {
          const gIds = item.tmdb ? item.tmdb.genre_ids || [] : [];
          if (!gIds.includes(Number(state.moviesGenre))) return false;
        }
        if (q) {
          const hay = `${item.title} ${item.rawTitle} ${item.tmdb ? item.tmdb.original_title || "" : ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

    list.sort((a, b) => {
      if (state.moviesSort === "rating") {
        return ((b.item.tmdb && b.item.tmdb.vote_average) || 0) - ((a.item.tmdb && a.item.tmdb.vote_average) || 0);
      }
      if (state.moviesSort === "title") {
        return a.item.title.localeCompare(b.item.title, "es");
      }
      if (state.moviesSort === "popularity") {
        return ((b.item.tmdb && b.item.tmdb.popularity) || 0) - ((a.item.tmdb && a.item.tmdb.popularity) || 0);
      }
      if (state.moviesSort === "date") {
        const da = (a.item.tmdb && a.item.tmdb.release_date) || "";
        const db = (b.item.tmdb && b.item.tmdb.release_date) || "";
        return db.localeCompare(da);
      }
      if (b.matchingSessions !== a.matchingSessions) return b.matchingSessions - a.matchingSessions;
      return ((b.item.tmdb && b.item.tmdb.vote_average) || 0) - ((a.item.tmdb && a.item.tmdb.vote_average) || 0);
    });

    if (!list.length) {
      const dayObj = helpers.getSelectedDayObj();
      el.moviesGrid.classList.add("hidden");
      el.moviesEmpty.classList.remove("hidden");
      if (catalog.length === 0) {
        el.moviesEmptyTitle.textContent = `Sin horarios publicados para ${dayObj.phrase}`;
        el.moviesEmptyText.textContent = todaySelected
          ? "No se han encontrado sesiones en tus cines favoritos ahora mismo. Puedes cambiar tus salas o explorar «Estrenos España»."
          : "Los cines suelen publicar la programación de la semana los miércoles o jueves. Prueba con otro día o consulta «Estrenos España».";
      } else {
        el.moviesEmptyTitle.textContent = "Sin resultados";
        el.moviesEmptyText.textContent = "No hay películas en tus cines que coincidan con los filtros o la franja horaria elegida.";
      }
      return;
    }

    el.moviesEmpty.classList.add("hidden");
    el.moviesGrid.classList.remove("hidden");

    el.moviesGrid.innerHTML = list
      .map(({ item, matchingSessions }, idx) => {
        const m = item.tmdb;
        const posterUrl = m && m.poster_path ? TMDB_IMG_W342 + m.poster_path : "";
        const rating = m && m.vote_average > 0 ? m.vote_average.toFixed(1) : "—";
        const genreNames = m && Array.isArray(m.genre_ids)
          ? m.genre_ids.map((id) => state.genresMap[id]).filter(Boolean).slice(0, 2).join(" · ")
          : "";
        const cinemasShort = item.cinemaIds
          .map((id) => {
            const found = favoriteCinemas.find((c) => c.id === id);
            return found ? found.short : id;
          })
          .join(", ");

        return `
          <article class="movie-card" tabindex="0" data-card-idx="${idx}" data-card-mode="my">
            <div class="poster-frame">
              ${
                posterUrl
                  ? `<img class="poster-img" src="${escapeHtml(posterUrl)}" alt="${escapeHtml(item.title)}" loading="lazy" onerror="this.style.display='none'">`
                  : `<div class="poster-fallback">
                      <div class="poster-fallback-top"></div>
                      <div class="poster-fallback-title">${escapeHtml(item.title)}</div>
                      <div class="poster-fallback-cinema">${escapeHtml(cinemasShort)}</div>
                    </div>`
              }
              <span class="poster-rating ${rating === "—" ? "muted" : ""}">★ ${rating}</span>
              ${item.hasVose ? '<span class="poster-vose-badge">VOSE</span>' : ""}
              <div class="poster-hover-overlay">
                <div class="overlay-actions">
                  <button type="button" class="overlay-btn overlay-btn-play" data-action="trailer">▶ Tráiler</button>
                  <button type="button" class="overlay-btn overlay-btn-info" data-action="detail">Horarios</button>
                </div>
              </div>
            </div>
            <div class="movie-meta">
              <h3 class="movie-title">${escapeHtml(item.title)}</h3>
              <div class="movie-sub">${matchingSessions} pase${matchingSessions === 1 ? "" : "s"} · ${escapeHtml(cinemasShort)}</div>
              ${genreNames ? `<div class="movie-genres">${escapeHtml(genreNames)}</div>` : ""}
            </div>
          </article>
        `;
      })
      .join("");

    el.moviesGrid.querySelectorAll(".movie-card").forEach((card) => {
      const idx = Number(card.getAttribute("data-card-idx"));
      const row = list[idx];
      if (!row) return;
      card.addEventListener("click", (ev) => {
        const btn = ev.target.closest("[data-action]");
        if (btn && btn.getAttribute("data-action") === "trailer") {
          ev.stopPropagation();
          callbacks.onOpenDetail(row.item, true);
        } else {
          callbacks.onOpenDetail(row.item, false);
        }
      });
      card.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          callbacks.onOpenDetail(row.item, false);
        }
      });
    });
    return;
  }

  // Modo secundario: Estrenos España (TMDB)
  renderGenreStrip(el, state, state.movies, callbacks.onGenreChange);

  const list = state.movies.filter((m) => {
    const vote = typeof m.vote_average === "number" ? m.vote_average : 0;
    if (state.moviesRating7 && vote < 7) return false;
    if (state.moviesGenre !== "all" && !(m.genre_ids || []).includes(Number(state.moviesGenre))) return false;
    if (q) {
      const hay = `${m.title || ""} ${m.original_title || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  list.sort((a, b) => {
    if (state.moviesSort === "rating") return (b.vote_average || 0) - (a.vote_average || 0);
    if (state.moviesSort === "title") return (a.title || "").localeCompare(b.title || "", "es");
    if (state.moviesSort === "date") return (b.release_date || "").localeCompare(a.release_date || "");
    if (state.moviesSort === "showtimes") {
      const sa = tmdbShowtimesMap.has(a.id) ? tmdbShowtimesMap.get(a.id).totalSessions : 0;
      const sb = tmdbShowtimesMap.has(b.id) ? tmdbShowtimesMap.get(b.id).totalSessions : 0;
      if (sb !== sa) return sb - sa;
    }
    return (b.popularity || 0) - (a.popularity || 0);
  });

  if (!list.length) {
    el.moviesGrid.classList.add("hidden");
    el.moviesEmpty.classList.remove("hidden");
    el.moviesEmptyTitle.textContent = state.moviesError ? "Error de conexión" : "Sin resultados";
    el.moviesEmptyText.textContent = state.moviesError || "No hay estrenos que coincidan con los filtros actuales.";
    return;
  }

  el.moviesEmpty.classList.add("hidden");
  el.moviesGrid.classList.remove("hidden");

  el.moviesGrid.innerHTML = list
    .map((m, idx) => {
      const posterUrl = m.poster_path ? TMDB_IMG_W342 + m.poster_path : "";
      const rating = m.vote_average > 0 ? m.vote_average.toFixed(1) : "—";
      const year = m.release_date ? m.release_date.slice(0, 4) : "";
      const genreNames = (m.genre_ids || []).map((id) => state.genresMap[id]).filter(Boolean).slice(0, 2).join(" · ");
      const inMy = tmdbShowtimesMap.get(m.id);

      return `
        <article class="movie-card" tabindex="0" data-card-idx="${idx}" data-card-mode="spain">
          <div class="poster-frame">
            ${
              posterUrl
                ? `<img class="poster-img" src="${escapeHtml(posterUrl)}" alt="${escapeHtml(m.title)}" loading="lazy" onerror="this.style.display='none'">`
                : `<div class="poster-fallback">
                    <div class="poster-fallback-top"></div>
                    <div class="poster-fallback-title">${escapeHtml(m.title)}</div>
                    <div class="poster-fallback-cinema">${escapeHtml(year)}</div>
                  </div>`
            }
            <span class="poster-rating ${rating === "—" ? "muted" : ""}">★ ${rating}</span>
            ${inMy ? '<span class="poster-in-cinemas">En tus cines</span>' : ""}
            <div class="poster-hover-overlay">
              <div class="overlay-actions">
                <button type="button" class="overlay-btn overlay-btn-play" data-action="trailer">▶ Tráiler</button>
                <button type="button" class="overlay-btn overlay-btn-info" data-action="detail">Ficha</button>
              </div>
            </div>
          </div>
          <div class="movie-meta">
            <h3 class="movie-title">${escapeHtml(m.title)}</h3>
            ${genreNames ? `<div class="movie-genres">${escapeHtml(genreNames)}</div>` : ""}
          </div>
        </article>
      `;
    })
    .join("");

  el.moviesGrid.querySelectorAll(".movie-card").forEach((card) => {
    const idx = Number(card.getAttribute("data-card-idx"));
    const m = list[idx];
    if (!m) return;
    const matched = tmdbShowtimesMap.get(m.id);
    const detailItem = matched || {
      title: m.title,
      rawTitle: m.title,
      tmdb: m,
      cinemasMap: {},
      cinemaIds: [],
      totalSessions: 0,
      hasVose: false
    };

    card.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-action]");
      if (btn && btn.getAttribute("data-action") === "trailer") {
        ev.stopPropagation();
        callbacks.onOpenDetail(detailItem, true);
      } else {
        callbacks.onOpenDetail(detailItem, false);
      }
    });
    card.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        callbacks.onOpenDetail(detailItem, false);
      }
    });
  });
}
