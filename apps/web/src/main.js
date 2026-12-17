import {
  fetchCinemaShowtimes,
  fetchCinemasCatalog,
  fetchMovies,
  searchMovieMetadata
} from "./api.js";
import {
  INITIAL_CINEMAS_CATALOG,
  LOOKUP_PREFIX,
  ONBOARDED_KEY,
  loadLocalNationalCatalog
} from "./config.js";
import { isStandaloneMode, registerServiceWorker, renderPwaInstallCard } from "./pwa.js";
import {
  clearAppCaches,
  hasSavedFavoriteCinemas,
  hydrateLookupsFromStorage,
  loadFavoriteCinemaIds,
  loadHidePastPreference,
  safeGet,
  safeRemove,
  safeSet,
  saveFavoriteCinemaIds,
  saveHidePastPreference
} from "./storage.js";
import {
  cleanTitleForSearch,
  isInstallmentCompatible,
  parseTitleSignature,
  pickBestTmdbMovie
} from "./titleMatch.js";
import {
  buildUpcomingDays,
  escapeHtml,
  formatShortHeaderDate,
  getTodayISO,
  isVoseFormat
} from "./timeUtils.js";
import { createCinemaPickerController } from "./ui/cinemaPicker.js";
import { renderDateStrip } from "./ui/dateStrip.js";
import { closeDetailModal, loadDetailTrailer, openDetailModal } from "./ui/detailModal.js";
import { renderMoviesView } from "./ui/movieGrid.js";
import { renderCinemasView } from "./ui/schedule.js";

const state = {
  activeTab: "movies",
  selectedDate: "",
  upcomingDays: [],

  allCinemas: [...INITIAL_CINEMAS_CATALOG],
  favoriteCinemaIds: [],

  moviesMode: "my_cinemas",
  moviesCinemaFilter: "all",
  moviesSearch: "",
  moviesVoseOnly: false,
  moviesRating7: false,
  moviesSort: "showtimes",
  moviesGenre: "all",

  selectedCinema: "all",
  cinemasSearch: "",
  cinemasFormat: "all",

  timeSlot: "all",
  hidePastShowtimes: false,

  genresMap: {},
  movies: [],
  moviesLoading: false,
  moviesError: null,

  cinemaData: {},
  cinemaLoading: {},
  cinemaErrors: {},

  lookupCache: {},
  lookupInFlight: new Set(),

  activeDetailItem: null,
  deferredInstallPrompt: null
};

const el = {};
let toastTimer = null;
let pickerCtrl = null;

function cacheDom() {
  el.headerDate = document.getElementById("header-date");
  el.tabMovies = document.getElementById("tab-movies");
  el.tabCinemas = document.getElementById("tab-cinemas");
  el.headerSyncChip = document.getElementById("header-sync-chip");
  el.headerSyncText = document.getElementById("header-sync-text");
  el.btnInstallHeader = document.getElementById("btn-install-header");
  el.btnRefresh = document.getElementById("btn-refresh");
  el.btnPickerDesktop = document.getElementById("btn-picker-desktop");
  el.headerCinemaCount = document.getElementById("header-cinema-count");

  el.subtleBar = document.getElementById("subtle-bar");
  el.subtleBarText = document.getElementById("subtle-bar-text");
  el.subtleBarAction = document.getElementById("subtle-bar-action");

  el.dateBar = document.getElementById("date-bar");
  el.dateStrip = document.getElementById("date-strip");

  el.viewMovies = document.getElementById("view-movies");
  el.modeMyCinemas = document.getElementById("mode-my-cinemas");
  el.modeSpain = document.getElementById("mode-spain");
  el.modeCountMy = document.getElementById("mode-count-my");
  el.modeCountSpain = document.getElementById("mode-count-spain");
  el.moviesProgressLine = document.getElementById("movies-progress-line");
  el.moviesCinemaStrip = document.getElementById("movies-cinema-strip");
  el.moviesSearch = document.getElementById("movies-search");
  el.btnVoseOnly = document.getElementById("btn-vose-only");
  el.btnRating7 = document.getElementById("btn-rating-7");
  el.moviesSort = document.getElementById("movies-sort");
  el.moviesTimeStrip = document.getElementById("movies-time-strip");
  el.btnHidePastMovies = document.getElementById("btn-hide-past-movies");
  el.genreStrip = document.getElementById("genre-strip");
  el.moviesSkeleton = document.getElementById("movies-skeleton");
  el.moviesGrid = document.getElementById("movies-grid");
  el.moviesEmpty = document.getElementById("movies-empty");
  el.moviesEmptyTitle = document.getElementById("movies-empty-title");
  el.moviesEmptyText = document.getElementById("movies-empty-text");
  el.btnResetFilters = document.getElementById("btn-reset-filters");

  el.viewCinemas = document.getElementById("view-cinemas");
  el.cinemasStatusLeft = document.getElementById("cinemas-status-left");
  el.btnOpenPickerInline = document.getElementById("btn-open-picker-inline");
  el.cinemaStrip = document.getElementById("cinema-strip");
  el.cinemasSearch = document.getElementById("cinemas-search");
  el.formatButtons = Array.from(document.querySelectorAll(".format-seg-btn"));
  el.cinemasTimeStrip = document.getElementById("cinemas-time-strip");
  el.btnHidePastCinemas = document.getElementById("btn-hide-past-cinemas");
  el.cinemaActionRight = document.getElementById("cinema-action-right");
  el.cinemaQuickLinks = document.getElementById("cinema-quick-links");
  el.cinemaErrorSlot = document.getElementById("cinema-error-slot");
  el.scheduleList = document.getElementById("schedule-list");

  el.mobTabMovies = document.getElementById("mob-tab-movies");
  el.mobTabCinemas = document.getElementById("mob-tab-cinemas");
  el.mobTabPicker = document.getElementById("mob-tab-picker");

  el.detailModal = document.getElementById("detail-modal");
  el.detailBackdrop = document.getElementById("detail-backdrop");
  el.btnCloseDetail = document.getElementById("btn-close-detail");
  el.detailPoster = document.getElementById("detail-poster");
  el.detailTitle = document.getElementById("detail-title");
  el.detailMetaLine = document.getElementById("detail-meta-line");
  el.detailSynopsis = document.getElementById("detail-synopsis");
  el.btnDetailTrailer = document.getElementById("btn-detail-trailer");
  el.btnShareWhatsapp = document.getElementById("btn-share-whatsapp");
  el.linkDetailLetterboxd = document.getElementById("link-detail-letterboxd");
  el.linkDetailFilmaffinity = document.getElementById("link-detail-filmaffinity");
  el.linkDetailYt = document.getElementById("link-detail-yt");
  el.detailTrailerBox = document.getElementById("detail-trailer-box");
  el.detailShowtimesLabel = document.getElementById("detail-showtimes-label");
  el.detailShowtimesContent = document.getElementById("detail-showtimes-content");

  el.cinemaPickerModal = document.getElementById("cinema-picker-modal");
  el.pickerTitle = document.getElementById("picker-title");
  el.pickerIntro = document.getElementById("picker-intro");
  el.pickerCounter = document.getElementById("picker-counter");
  el.btnClosePicker = document.getElementById("btn-close-picker");
  el.pickerSearch = document.getElementById("picker-search");
  el.btnGeoCinemas = document.getElementById("btn-geo-cinemas");
  el.pickerGeoStatus = document.getElementById("picker-geo-status");
  el.pickerMap = document.getElementById("picker-map");
  el.pickerSelectedChips = document.getElementById("picker-selected-chips");
  el.pickerZones = document.getElementById("picker-zones");
  el.pickerList = document.getElementById("picker-list");
  el.pickerPrefsSection = document.getElementById("picker-prefs-section");
  el.pickerPwaSection = document.getElementById("picker-pwa-section");
  el.toggleHidePastPref = document.getElementById("toggle-hide-past-pref");
  el.pwaInstallCard = document.getElementById("pwa-install-card");
  el.btnClearCache = document.getElementById("btn-clear-cache");
  el.btnSavePicker = document.getElementById("btn-save-picker");

  el.toast = document.getElementById("toast");
}

function showToast(msg) {
  if (!el.toast || !msg) return;
  el.toast.textContent = msg;
  el.toast.classList.remove("hidden");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.classList.add("hidden");
  }, 3000);
}

function showSubtleBar(message) {
  if (!el.subtleBar || !el.subtleBarText) return;
  if (!message) {
    el.subtleBar.classList.add("hidden");
    return;
  }
  el.subtleBarText.textContent = message;
  el.subtleBar.classList.remove("hidden");
}

function getFavoriteCinemas() {
  const map = new Map(state.allCinemas.map((c) => [c.id, c]));
  return state.favoriteCinemaIds.map((id) => map.get(id)).filter(Boolean);
}

function getSelectedDayObj() {
  return (
    state.upcomingDays.find((d) => d.iso === state.selectedDate) ||
    state.upcomingDays[0] || {
      iso: getTodayISO(),
      offset: 0,
      label: "Hoy",
      numLabel: "",
      shortLabel: "Hoy",
      phrase: "hoy"
    }
  );
}

function getCinemaDataKey(cinemaId, dateIso) {
  return `${dateIso || state.selectedDate}:${cinemaId}`;
}

function getCinemaCacheKey(cinemaId, dateIso) {
  return `ce_showtimes_${dateIso || state.selectedDate}_${cinemaId}`;
}

function getCinemaRecord(cinemaId, dateIso) {
  return state.cinemaData[getCinemaDataKey(cinemaId, dateIso)] || null;
}

function isCinemaLoading(cinemaId, dateIso) {
  return Boolean(state.cinemaLoading[getCinemaDataKey(cinemaId, dateIso)]);
}

function getCinemaError(cinemaId, dateIso) {
  return state.cinemaErrors[getCinemaDataKey(cinemaId, dateIso)] || "";
}

function findBestTmdbMatch(rawTitle) {
  const sig = parseTitleSignature(rawTitle);
  if (!sig.canonicalKey) return null;

  if (Object.prototype.hasOwnProperty.call(state.lookupCache, sig.canonicalKey)) {
    const cached = state.lookupCache[sig.canonicalKey];
    if (cached && isInstallmentCompatible(rawTitle, cached)) {
      return cached;
    }
  }
  return pickBestTmdbMovie(rawTitle, state.movies, false);
}

function buildUnifiedCinemaCatalog(dateIso) {
  const d = dateIso || state.selectedDate;
  const byKey = new Map();
  const favoriteCinemas = getFavoriteCinemas();

  favoriteCinemas.forEach((cinema) => {
    const rec = getCinemaRecord(cinema.id, d);
    if (!rec || !Array.isArray(rec.movies)) return;

    rec.movies.forEach((cm) => {
      if (!cm || !cm.title) return;
      const sig = parseTitleSignature(cm.title);
      if (!sig.canonicalKey) return;

      const tmdb = findBestTmdbMatch(cm.title);
      const groupKey = tmdb ? `tmdb:${tmdb.id}` : `canon:${sig.canonicalKey}`;

      if (!byKey.has(groupKey)) {
        byKey.set(groupKey, {
          key: groupKey,
          canonicalKey: sig.canonicalKey,
          title: tmdb ? tmdb.title : cleanTitleForSearch(cm.title) || cm.title,
          rawTitle: cm.title,
          tmdb: tmdb || null,
          cinemasMap: {},
          cinemaIds: [],
          totalSessions: 0,
          hasVose: false
        });
      }

      const entry = byKey.get(groupKey);
      if (!entry.tmdb && tmdb) {
        entry.tmdb = tmdb;
        entry.title = tmdb.title;
      }

      if (!entry.cinemasMap[cinema.id]) {
        entry.cinemasMap[cinema.id] = [];
        entry.cinemaIds.push(cinema.id);
      }

      const showings = Array.isArray(cm.showings) ? cm.showings : [];
      showings.forEach((s) => {
        const times = Array.isArray(s.times) ? s.times : [];
        if (!times.length) return;
        entry.cinemasMap[cinema.id].push({
          format: s.format || "Digital",
          times
        });
        entry.totalSessions += times.length;
        if (isVoseFormat(s.format, cm.title)) entry.hasVose = true;
      });
    });
  });

  return Array.from(byKey.values());
}

function getTmdbShowtimesMap() {
  const catalog = buildUnifiedCinemaCatalog();
  const map = new Map();
  catalog.forEach((item) => {
    if (item.tmdb && item.tmdb.id) map.set(item.tmdb.id, item);
  });
  return map;
}

function hydrateShowtimesForDate(dateIso) {
  const d = dateIso || state.selectedDate;
  getFavoriteCinemas().forEach((c) => {
    const memKey = getCinemaDataKey(c.id, d);
    if (state.cinemaData[memKey] && state.cinemaData[memKey].movies.length > 0) return;

    const raw = safeGet(getCinemaCacheKey(c.id, d));
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.movies) && parsed.movies.length > 0) {
        state.cinemaData[memKey] = {
          movies: parsed.movies,
          date: d,
          source: "local",
          loadedAt: parsed.loadedAt || new Date().toISOString()
        };
      } else {
        safeRemove(getCinemaCacheKey(c.id, d));
      }
    } catch {
      safeRemove(getCinemaCacheKey(c.id, d));
    }
  });
}

function updateSyncIndicators() {
  const favoriteCinemas = getFavoriteCinemas();
  const dayObj = getSelectedDayObj();
  const loadingIds = favoriteCinemas.filter((c) => isCinemaLoading(c.id));
  const loadedCount = favoriteCinemas.filter((c) => {
    const rec = getCinemaRecord(c.id);
    return rec && rec.movies.length > 0;
  }).length;

  if (el.headerCinemaCount) {
    el.headerCinemaCount.textContent = String(favoriteCinemas.length);
  }

  if (el.headerSyncChip && el.headerSyncText) {
    if (loadingIds.length > 0) {
      el.headerSyncChip.classList.remove("hidden");
      el.headerSyncText.textContent = `${dayObj.shortLabel} · ${loadedCount}/${favoriteCinemas.length}`;
    } else {
      el.headerSyncChip.classList.add("hidden");
    }
  }

  if (el.moviesProgressLine) {
    if (loadingIds.length > 0) {
      el.moviesProgressLine.classList.remove("hidden");
      el.moviesProgressLine.innerHTML = `<span class="mini-spinner"></span><span>Cargando ${escapeHtml(dayObj.phrase)} (${loadedCount}/${favoriteCinemas.length})...</span>`;
    } else {
      el.moviesProgressLine.classList.add("hidden");
    }
  }

  if (el.cinemasStatusLeft) {
    if (loadingIds.length > 0) {
      el.cinemasStatusLeft.innerHTML = `<span class="mini-spinner"></span><span>Consultando ${loadingIds.map((c) => escapeHtml(c.short)).join(", ")} para ${escapeHtml(dayObj.phrase)} (${loadedCount}/${favoriteCinemas.length})...</span>`;
    } else if (loadedCount > 0) {
      el.cinemasStatusLeft.innerHTML = `<span>${loadedCount}/${favoriteCinemas.length} cines · ${escapeHtml(dayObj.shortLabel)}</span>`;
    } else {
      el.cinemasStatusLeft.innerHTML = `<span>0/${favoriteCinemas.length} cines con sesiones para ${escapeHtml(dayObj.phrase)}</span>`;
    }
  }
}

const viewHelpers = {
  getSelectedDayObj,
  getCinemaRecord,
  isCinemaLoading,
  getCinemaError,
  buildUnifiedCinemaCatalog,
  updateSyncIndicators
};

function renderAllViews() {
  const favoriteCinemas = getFavoriteCinemas();
  const catalog = buildUnifiedCinemaCatalog();
  const tmdbShowtimesMap = getTmdbShowtimesMap();

  renderDateStrip({
    dateBarEl: el.dateBar,
    dateStripEl: el.dateStrip,
    state,
    onSelectDate: selectDate
  });

  renderMoviesView({
    el,
    state,
    favoriteCinemas,
    catalog,
    tmdbShowtimesMap,
    helpers: viewHelpers,
    callbacks: {
      onCinemaFilterChange: (val) => {
        state.moviesCinemaFilter = val;
        renderAllViews();
      },
      onGenreChange: (val) => {
        state.moviesGenre = val;
        renderAllViews();
      },
      onOpenPicker: () => pickerCtrl && pickerCtrl.open(),
      onOpenDetail: (item, autoPlayTrailer) =>
        openDetailModal({
          el,
          state,
          item,
          autoPlayTrailer,
          favoriteCinemas: getFavoriteCinemas(),
          dayObj: getSelectedDayObj(),
          onToast: showToast
        })
    }
  });

  renderCinemasView({
    el,
    state,
    favoriteCinemas,
    helpers: viewHelpers,
    callbacks: {
      onSelectCinema: (cid) => {
        state.selectedCinema = cid;
        renderAllViews();
      },
      onRetryCinema: (cid) => fetchSingleCinema(cid, true, state.selectedDate),
      onOpenDetail: (item, autoPlayTrailer) =>
        openDetailModal({
          el,
          state,
          item,
          autoPlayTrailer,
          favoriteCinemas: getFavoriteCinemas(),
          dayObj: getSelectedDayObj(),
          onToast: showToast
        })
    }
  });
}

async function loadMovies(skipLocalCache = false) {
  state.moviesLoading = true;
  state.moviesError = null;
  renderAllViews();

  const cacheKey = "ce_movies_" + getTodayISO();
  if (!skipLocalCache) {
    const cachedRaw = safeGet(cacheKey);
    if (cachedRaw) {
      try {
        const cached = JSON.parse(cachedRaw);
        if (cached && Array.isArray(cached.movies) && cached.movies.length > 0) {
          state.genresMap = cached.genresMap || {};
          state.movies = cached.movies;
          state.moviesLoading = false;
          renderAllViews();
          return;
        }
      } catch {
        safeRemove(cacheKey);
      }
    }
  }

  try {
    const payload = await fetchMovies();
    state.genresMap = payload.genresMap || {};
    state.movies = Array.isArray(payload.movies) ? payload.movies : [];
    if (state.movies.length > 0) {
      safeSet(cacheKey, JSON.stringify({ genresMap: state.genresMap, movies: state.movies }));
    }
  } catch (err) {
    state.moviesError = err instanceof Error ? err.message : "Error al cargar la cartelera";
  } finally {
    state.moviesLoading = false;
    renderAllViews();
  }
}

async function fetchSingleCinema(cinemaId, skipLocalCache, targetDate) {
  const dateIso = targetDate || state.selectedDate;
  const memKey = getCinemaDataKey(cinemaId, dateIso);

  if (!skipLocalCache && state.cinemaData[memKey] && state.cinemaData[memKey].movies.length > 0) {
    return;
  }

  state.cinemaLoading[memKey] = true;
  delete state.cinemaErrors[memKey];
  updateSyncIndicators();
  renderAllViews();

  try {
    const payload = await fetchCinemaShowtimes(cinemaId, dateIso);
    const record = {
      movies: Array.isArray(payload.movies) ? payload.movies : [],
      date: payload.date || dateIso,
      availableDays: Array.isArray(payload.availableDays) ? payload.availableDays : [],
      source: payload.source || "kv",
      loadedAt: new Date().toISOString()
    };
    state.cinemaData[memKey] = record;
    // Regla crítica: nunca cachear resultados vacíos
    if (record.movies.length > 0) {
      safeSet(getCinemaCacheKey(cinemaId, dateIso), JSON.stringify(record));
    } else {
      safeRemove(getCinemaCacheKey(cinemaId, dateIso));
    }
  } catch (err) {
    state.cinemaErrors[memKey] = err instanceof Error ? err.message : "No se pudieron obtener los horarios";
  } finally {
    state.cinemaLoading[memKey] = false;
    updateSyncIndicators();
    renderAllViews();
    enrichUnmatchedMovies();
  }
}

async function loadCinemasProgressively(skipLocalCache = false, targetDate) {
  const dateIso = targetDate || state.selectedDate;
  const favoriteCinemas = getFavoriteCinemas();
  const targets = favoriteCinemas.filter((c) => {
    if (skipLocalCache) return true;
    const existing = getCinemaRecord(c.id, dateIso);
    return !(existing && existing.movies && existing.movies.length > 0);
  });

  if (!targets.length) {
    updateSyncIndicators();
    enrichUnmatchedMovies();
    return;
  }

  for (let i = 0; i < targets.length; i += 2) {
    const batch = targets.slice(i, i + 2);
    await Promise.all(batch.map((c) => fetchSingleCinema(c.id, skipLocalCache, dateIso)));
  }
}

async function enrichUnmatchedMovies() {
  const catalog = buildUnifiedCinemaCatalog();
  const pending = catalog.filter(
    (item) =>
      !item.tmdb &&
      !state.lookupInFlight.has(item.canonicalKey) &&
      !Object.prototype.hasOwnProperty.call(state.lookupCache, item.canonicalKey)
  );
  if (!pending.length) return;

  const slice = pending.slice(0, 40);
  const BATCH_SIZE = 4;

  for (let i = 0; i < slice.length; i += BATCH_SIZE) {
    const batch = slice.slice(i, i + BATCH_SIZE);
    let batchFoundAny = false;

    await Promise.all(
      batch.map(async (item) => {
        state.lookupInFlight.add(item.canonicalKey);
        const raw = item.rawTitle || item.title;
        const q = cleanTitleForSearch(raw);
        try {
          const res = await searchMovieMetadata(q);
          const candidate = res && res.movie ? res.movie : null;
          if (candidate && isInstallmentCompatible(raw, candidate)) {
            state.lookupCache[item.canonicalKey] = candidate;
            safeSet(LOOKUP_PREFIX + item.canonicalKey, JSON.stringify({ ts: Date.now(), movie: candidate }));
            batchFoundAny = true;
          } else {
            state.lookupCache[item.canonicalKey] = null;
          }
        } catch {
          // Reintentar en la próxima sesión si falló la red
        } finally {
          state.lookupInFlight.delete(item.canonicalKey);
        }
      })
    );

    if (batchFoundAny) renderAllViews();
  }
}

function selectDate(dateIso) {
  if (!dateIso || dateIso === state.selectedDate) return;
  state.selectedDate = dateIso;
  hydrateShowtimesForDate(dateIso);
  updateSyncIndicators();
  renderAllViews();
  loadCinemasProgressively(false, dateIso);
}

function switchTab(tab) {
  state.activeTab = tab;
  const isMovies = tab === "movies";

  el.viewMovies.classList.toggle("hidden", !isMovies);
  el.viewCinemas.classList.toggle("hidden", isMovies);

  el.tabMovies.classList.toggle("active", isMovies);
  el.tabCinemas.classList.toggle("active", !isMovies);
  el.mobTabMovies.classList.toggle("active", isMovies);
  el.mobTabCinemas.classList.toggle("active", !isMovies);

  renderDateStrip({
    dateBarEl: el.dateBar,
    dateStripEl: el.dateStrip,
    state,
    onSelectDate: selectDate
  });
  window.scrollTo({ top: 0, behavior: "instant" });
}

function setTimeSlot(slot) {
  state.timeSlot = slot || "all";
  renderAllViews();
}

function setHidePast(nextVal) {
  state.hidePastShowtimes = Boolean(nextVal);
  saveHidePastPreference(state.hidePastShowtimes);
  if (el.toggleHidePastPref) el.toggleHidePastPref.checked = state.hidePastShowtimes;
  renderAllViews();
}

async function triggerPwaInstall() {
  if (!state.deferredInstallPrompt) return;
  try {
    state.deferredInstallPrompt.prompt();
    await state.deferredInstallPrompt.userChoice;
    state.deferredInstallPrompt = null;
    if (el.btnInstallHeader) el.btnInstallHeader.classList.add("hidden");
    refreshPwaCard();
  } catch {
    // Cancelado por el usuario
  }
}

function refreshPwaCard() {
  renderPwaInstallCard({
    cardEl: el.pwaInstallCard,
    headerBtnEl: el.btnInstallHeader,
    deferredPrompt: state.deferredInstallPrompt,
    onInstallClick: triggerPwaInstall
  });
}

function bindEvents() {
  el.tabMovies.addEventListener("click", () => switchTab("movies"));
  el.tabCinemas.addEventListener("click", () => switchTab("cinemas"));
  el.mobTabMovies.addEventListener("click", () => switchTab("movies"));
  el.mobTabCinemas.addEventListener("click", () => switchTab("cinemas"));

  el.btnPickerDesktop.addEventListener("click", () => pickerCtrl.open());
  el.mobTabPicker.addEventListener("click", () => pickerCtrl.open());
  el.btnOpenPickerInline.addEventListener("click", () => pickerCtrl.open());
  el.subtleBarAction.addEventListener("click", () => pickerCtrl.open());

  el.btnRefresh.addEventListener("click", async () => {
    el.btnRefresh.classList.add("spinning");
    try {
      await loadMovies(true);
      await loadCinemasProgressively(true, state.selectedDate);
      showToast("Cartelera actualizada");
    } finally {
      el.btnRefresh.classList.remove("spinning");
    }
  });

  el.btnInstallHeader.addEventListener("click", triggerPwaInstall);

  el.modeMyCinemas.addEventListener("click", () => {
    state.moviesMode = "my_cinemas";
    renderAllViews();
  });
  el.modeSpain.addEventListener("click", () => {
    state.moviesMode = "spain";
    renderAllViews();
  });

  el.moviesSearch.addEventListener("input", (e) => {
    state.moviesSearch = e.target.value || "";
    renderAllViews();
  });
  el.btnVoseOnly.addEventListener("click", () => {
    state.moviesVoseOnly = !state.moviesVoseOnly;
    renderAllViews();
  });
  el.btnRating7.addEventListener("click", () => {
    state.moviesRating7 = !state.moviesRating7;
    renderAllViews();
  });
  el.moviesSort.addEventListener("change", (e) => {
    state.moviesSort = e.target.value || "showtimes";
    renderAllViews();
  });

  el.moviesTimeStrip.querySelectorAll("[data-timeslot]").forEach((btn) => {
    btn.addEventListener("click", () => setTimeSlot(btn.getAttribute("data-timeslot")));
  });
  el.cinemasTimeStrip.querySelectorAll("[data-timeslot]").forEach((btn) => {
    btn.addEventListener("click", () => setTimeSlot(btn.getAttribute("data-timeslot")));
  });
  el.btnHidePastMovies.addEventListener("click", () => setHidePast(!state.hidePastShowtimes));
  el.btnHidePastCinemas.addEventListener("click", () => setHidePast(!state.hidePastShowtimes));

  el.btnResetFilters.addEventListener("click", () => {
    state.moviesSearch = "";
    state.moviesCinemaFilter = "all";
    state.moviesVoseOnly = false;
    state.moviesRating7 = false;
    state.moviesGenre = "all";
    state.timeSlot = "all";
    el.moviesSearch.value = "";
    renderAllViews();
  });

  el.cinemasSearch.addEventListener("input", (e) => {
    state.cinemasSearch = e.target.value || "";
    renderAllViews();
  });
  el.formatButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.cinemasFormat = btn.getAttribute("data-format") || "all";
      el.formatButtons.forEach((b) => b.classList.toggle("active", b === btn));
      renderAllViews();
    });
  });

  el.btnCloseDetail.addEventListener("click", () => closeDetailModal({ el, state }));
  el.detailModal.addEventListener("click", (e) => {
    if (e.target === el.detailModal) closeDetailModal({ el, state });
  });
  el.btnDetailTrailer.addEventListener("click", () => loadDetailTrailer({ el, state }));

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!el.detailModal.classList.contains("hidden")) closeDetailModal({ el, state });
      if (!el.cinemaPickerModal.classList.contains("hidden")) pickerCtrl.close();
    }
  });

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    if (el.btnInstallHeader && !isStandaloneMode()) {
      el.btnInstallHeader.classList.remove("hidden");
    }
    refreshPwaCard();
  });
}

async function init() {
  cacheDom();
  registerServiceWorker();

  state.upcomingDays = buildUpcomingDays(7);
  state.selectedDate = state.upcomingDays[0].iso;
  if (el.headerDate) el.headerDate.textContent = formatShortHeaderDate();

  // Cargar catálogo completo nacional desde Pages/SW (~2 ms) antes de abrir onboarding
  const localNational = await loadLocalNationalCatalog();
  if (localNational && localNational.length > 0) {
    state.allCinemas = localNational;
  }

  state.favoriteCinemaIds = loadFavoriteCinemaIds(state.allCinemas);
  state.hidePastShowtimes = loadHidePastPreference();
  state.lookupCache = hydrateLookupsFromStorage();

  pickerCtrl = createCinemaPickerController({
    el,
    state,
    onSaveFavorites: (newIds) => {
      state.favoriteCinemaIds = newIds;
      saveFavoriteCinemaIds(newIds);
      safeSet(ONBOARDED_KEY, "1");
      showSubtleBar("");
      hydrateShowtimesForDate(state.selectedDate);
      renderAllViews();
      loadCinemasProgressively(false, state.selectedDate);
      showToast(`${newIds.length} cine${newIds.length === 1 ? "" : "s"} guardado${newIds.length === 1 ? "" : "s"}`);
    },
    onToggleHidePast: setHidePast,
    onClearCache: () => {
      clearAppCaches(state.upcomingDays, state.allCinemas);
      state.lookupCache = {};
      state.cinemaData = {};
      state.cinemaErrors = {};
      renderAllViews();
      loadMovies(true);
      loadCinemasProgressively(true, state.selectedDate);
      showToast("Caché local limpiada");
    },
    onToast: showToast,
    renderPwa: refreshPwaCard
  });
  pickerCtrl.bind();

  hydrateShowtimesForDate(state.selectedDate);
  bindEvents();
  refreshPwaCard();
  renderAllViews();

  // Primer acceso de un visitante nuevo: abrir el selector con mapa nacional + ubicación opcional
  const isFirstVisit = !hasSavedFavoriteCinemas() && !safeGet(ONBOARDED_KEY);
  if (isFirstVisit) {
    showSubtleBar(`Toda España (${state.allCinemas.length} cines) · Elige tus 1–6 cines favoritos sin crear cuenta.`);
    pickerCtrl.open({ isOnboarding: true });
  }

  // Sincronizar catálogo remoto de cines en segundo plano
  fetchCinemasCatalog()
    .then((res) => {
      if (res && Array.isArray(res.cinemas) && res.cinemas.length > 0) {
        state.allCinemas = res.cinemas;
        state.favoriteCinemaIds = loadFavoriteCinemaIds(state.allCinemas);
        renderAllViews();
        if (pickerCtrl) pickerCtrl.refreshIfOpen();
      }
    })
    .catch(() => {
      // Usar catálogo nacional local
    });

  await loadMovies(false);
  await loadCinemasProgressively(false, state.selectedDate);
  await enrichUnmatchedMovies();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
