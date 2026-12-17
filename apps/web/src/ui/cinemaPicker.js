import { MAX_FAVORITE_CINEMAS, MIN_FAVORITE_CINEMAS } from "../config.js";
import { escapeHtml, haversineKm } from "../timeUtils.js";
import { createCinemaMapController } from "./cinemaMap.js";

const MAX_RENDERED_LIST_ROWS = 60;

export function createCinemaPickerController({ el, state, onSaveFavorites, onToggleHidePast, onClearCache, onToast, renderPwa }) {
  let draftIds = [];
  let searchQuery = "";
  let selectedZone = "all";
  let userCoords = null;
  let onboardingMode = false;
  let searchFitTimer = null;

  const mapCtrl = createCinemaMapController({
    containerEl: el.pickerMap,
    onToggleCinema: (id) => toggleCinemaId(id)
  });

  function updateCounter() {
    if (el.pickerCounter) {
      el.pickerCounter.textContent = `${draftIds.length}/${MAX_FAVORITE_CINEMAS}`;
    }
    if (el.btnSavePicker) {
      el.btnSavePicker.disabled = draftIds.length < MIN_FAVORITE_CINEMAS;
      el.btnSavePicker.textContent = onboardingMode
        ? (draftIds.length > 0 ? `Ver cartelera (${draftIds.length})` : "Elige al menos 1 cine")
        : "Guardar cines";
    }
  }

  function renderSelectedChips() {
    if (!el.pickerSelectedChips) return;
    if (!draftIds.length) {
      el.pickerSelectedChips.classList.add("hidden");
      el.pickerSelectedChips.innerHTML = "";
      return;
    }

    const byId = new Map(state.allCinemas.map((c) => [c.id, c]));
    el.pickerSelectedChips.classList.remove("hidden");
    el.pickerSelectedChips.innerHTML = draftIds
      .map((id) => {
        const c = byId.get(id);
        if (!c) return "";
        return `
          <button type="button" class="selected-chip" data-remove-chip="${c.id}" title="Quitar ${escapeHtml(c.name)}">
            <span>${escapeHtml(c.short)}</span>
            <span class="selected-chip-x" aria-hidden="true">✕</span>
          </button>
        `;
      })
      .join("");

    el.pickerSelectedChips.querySelectorAll("[data-remove-chip]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-remove-chip");
        if (id) toggleCinemaId(id);
      });
    });
  }

  function toggleCinemaId(id) {
    const idx = draftIds.indexOf(id);
    if (idx >= 0) {
      if (!onboardingMode && draftIds.length <= MIN_FAVORITE_CINEMAS) {
        onToast(`Debes mantener al menos ${MIN_FAVORITE_CINEMAS} cine seleccionado`);
        return;
      }
      draftIds.splice(idx, 1);
    } else {
      if (draftIds.length >= MAX_FAVORITE_CINEMAS) {
        onToast(`Máximo ${MAX_FAVORITE_CINEMAS} cines favoritos para mantener la carga instantánea`);
        return;
      }
      draftIds.push(id);
    }
    updateCounter();
    renderSelectedChips();
    renderList({ fitTarget: null });
  }

  function getFilteredItems() {
    const q = searchQuery
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");

    let items = state.allCinemas.map((c) => ({
      cinema: c,
      selected: draftIds.includes(c.id),
      distKm:
        userCoords && typeof c.lat === "number" && typeof c.lng === "number"
          ? haversineKm(userCoords.lat, userCoords.lng, c.lat, c.lng)
          : null
    }));

    items = items.filter(({ cinema }) => {
      if (selectedZone !== "all" && cinema.zone !== selectedZone) return false;
      if (q) {
        const hay = `${cinema.name} ${cinema.city} ${cinema.province || cinema.zone} ${cinema.chain || ""}`
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "");
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    items.sort((a, b) => {
      if (userCoords && a.distKm !== null && b.distKm !== null) {
        return a.distKm - b.distKm;
      }
      if (a.selected !== b.selected) return a.selected ? -1 : 1;
      return a.cinema.name.localeCompare(b.cinema.name, "es");
    });

    return items;
  }

  function renderZones() {
    if (!el.pickerZones) return;
    // Ordenar provincias por número de cines (Madrid, Barcelona, Valencia, Alicante, Sevilla...)
    const counts = new Map();
    state.allCinemas.forEach((c) => {
      const z = c.province || c.zone;
      counts.set(z, (counts.get(z) || 0) + 1);
    });
    const zones = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"));

    const pills = [
      `<button type="button" class="genre-pill ${selectedZone === "all" ? "active" : ""}" data-zone="all">Toda España (${state.allCinemas.length})</button>`,
      ...zones.map(
        ([z, n]) =>
          `<button type="button" class="genre-pill ${selectedZone === z ? "active" : ""}" data-zone="${escapeHtml(z)}">${escapeHtml(z)} (${n})</button>`
      )
    ];
    el.pickerZones.innerHTML = pills.join("");
    el.pickerZones.querySelectorAll("[data-zone]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedZone = btn.getAttribute("data-zone") || "all";
        renderZones();
        if (selectedZone === "all") {
          renderList({ resetToSpain: !userCoords });
          return;
        }
        const items = getFilteredItems();
        const coords = items
          .map((it) => it.cinema)
          .filter((c) => typeof c.lat === "number" && typeof c.lng === "number")
          .map((c) => [c.lat, c.lng]);
        renderList({ fitTarget: coords.length ? coords : null });
      });
    });
  }

  function renderList({ fitTarget = null, resetToSpain = false } = {}) {
    if (!el.pickerList) return;
    const items = getFilteredItems();

    mapCtrl.syncMarkers({
      visibleCinemas: items.map((it) => it.cinema),
      selectedIds: draftIds,
      userCoords,
      fitTarget,
      resetToSpain
    });

    if (!items.length) {
      el.pickerList.innerHTML = `<div class="picker-intro" style="padding:14px 4px;">No hay cines que coincidan con «${escapeHtml(searchQuery)}».</div>`;
      return;
    }

    const visibleSlice = items.slice(0, MAX_RENDERED_LIST_ROWS);
    const hasMore = items.length > MAX_RENDERED_LIST_ROWS;

    el.pickerList.innerHTML =
      visibleSlice
        .map(({ cinema, selected, distKm }) => {
          const distLabel = distKm !== null ? ` · ${distKm < 1 ? `${Math.round(distKm * 1000)} m` : `${distKm.toFixed(1)} km`}` : "";
          const place = cinema.city === cinema.zone ? cinema.city : `${cinema.city} · ${cinema.zone}`;
          return `
            <button type="button" class="picker-item ${selected ? "selected" : ""}" data-pick-id="${cinema.id}" aria-pressed="${selected}">
              <span class="picker-item-main">
                <span class="picker-item-name">${escapeHtml(cinema.name)}</span>
                <span class="picker-item-meta">${escapeHtml(place)}${escapeHtml(distLabel)}</span>
              </span>
              <span class="picker-check" aria-hidden="true">${selected ? "✓" : ""}</span>
            </button>
          `;
        })
        .join("") +
      (hasMore
        ? `<div class="picker-intro" style="padding:10px 4px; text-align:center;">Mostrando ${MAX_RENDERED_LIST_ROWS} de ${items.length} cines · Usa el buscador, tu ubicación o filtra por provincia.</div>`
        : "");

    el.pickerList.querySelectorAll("[data-pick-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-pick-id");
        if (id) toggleCinemaId(id);
      });
    });
  }

  function requestGeolocation() {
    if (!navigator.geolocation) {
      if (el.pickerGeoStatus) {
        el.pickerGeoStatus.textContent = "Tu navegador no soporta geolocalización. Busca tu ciudad o provincia abajo.";
        el.pickerGeoStatus.className = "picker-geo-status warn";
      }
      return;
    }
    if (el.btnGeoCinemas) el.btnGeoCinemas.disabled = true;
    if (el.pickerGeoStatus) {
      el.pickerGeoStatus.textContent = "Buscando tus cines más cercanos en España...";
      el.pickerGeoStatus.className = "picker-geo-status";
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        userCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        selectedZone = "all";
        if (el.btnGeoCinemas) el.btnGeoCinemas.disabled = false;
        if (el.pickerGeoStatus) {
          el.pickerGeoStatus.textContent = "Mapa centrado en tu zona y lista ordenada por cercanía (tu ubicación no se envía ni guarda).";
          el.pickerGeoStatus.className = "picker-geo-status ok";
        }
        renderZones();

        const nearest = getFilteredItems().slice(0, 6);
        const fitPoints = [[userCoords.lat, userCoords.lng]];
        nearest.forEach(({ cinema }) => {
          if (typeof cinema.lat === "number" && typeof cinema.lng === "number") {
            fitPoints.push([cinema.lat, cinema.lng]);
          }
        });
        renderList({ fitTarget: fitPoints });
      },
      () => {
        if (el.btnGeoCinemas) el.btnGeoCinemas.disabled = false;
        if (el.pickerGeoStatus) {
          el.pickerGeoStatus.textContent = "Sin permiso de ubicación. Toca cualquier pin del mapa o busca tu ciudad/provincia.";
          el.pickerGeoStatus.className = "picker-geo-status warn";
        }
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
    );
  }

  function open(opts = {}) {
    onboardingMode = Boolean(opts.isOnboarding);
    draftIds = onboardingMode ? [] : [...state.favoriteCinemaIds];
    searchQuery = "";
    selectedZone = "all";
    if (el.pickerSearch) el.pickerSearch.value = "";
    if (el.toggleHidePastPref) el.toggleHidePastPref.checked = state.hidePastShowtimes;

    if (el.pickerTitle) {
      el.pickerTitle.textContent = onboardingMode ? "Elige tus cines habituales" : "Tus cines favoritos";
    }
    if (el.pickerIntro) {
      el.pickerIntro.innerHTML = onboardingMode
        ? `Activa <strong>Usar mi ubicación</strong> para ver tus salas más cercanas en el mapa o busca entre <strong>${state.allCinemas.length} cines de toda España</strong>. Elige de 1 a 6 salas sin crear cuenta.`
        : `Elige entre <strong>1 y 6 cines</strong> de los ${state.allCinemas.length} disponibles en España tocando en el mapa o en la lista.`;
    }
    if (el.pickerPrefsSection) el.pickerPrefsSection.classList.toggle("hidden", onboardingMode);
    if (el.pickerPwaSection) el.pickerPwaSection.classList.toggle("hidden", onboardingMode);
    if (el.btnClearCache) el.btnClearCache.classList.toggle("hidden", onboardingMode);

    updateCounter();
    renderSelectedChips();
    renderZones();
    renderPwa();
    el.cinemaPickerModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";

    // Si ya tiene cines seleccionados (no onboarding), centrar el mapa en sus salas; si no, mostrar España entera
    const selectedCinemas = state.allCinemas
      .filter((c) => draftIds.includes(c.id) && typeof c.lat === "number" && typeof c.lng === "number")
      .map((c) => [c.lat, c.lng]);
    if (!onboardingMode && selectedCinemas.length > 0) {
      renderList({ fitTarget: selectedCinemas });
    } else {
      renderList({ resetToSpain: true });
    }
    mapCtrl.invalidate();
  }

  function refreshIfOpen() {
    if (!el.cinemaPickerModal || el.cinemaPickerModal.classList.contains("hidden")) return;
    renderZones();
    renderSelectedChips();
    renderList({});
  }

  function close() {
    if (!el.cinemaPickerModal) return;
    el.cinemaPickerModal.classList.add("hidden");
    document.body.style.overflow = "";
    onboardingMode = false;
  }

  function bind() {
    if (el.btnClosePicker) el.btnClosePicker.addEventListener("click", close);
    if (el.cinemaPickerModal) {
      el.cinemaPickerModal.addEventListener("click", (e) => {
        if (e.target === el.cinemaPickerModal) close();
      });
    }
    if (el.pickerSearch) {
      el.pickerSearch.addEventListener("input", (e) => {
        searchQuery = e.target.value || "";
        renderList({});
        if (searchFitTimer) clearTimeout(searchFitTimer);
        if (searchQuery.trim().length >= 3) {
          searchFitTimer = setTimeout(() => {
            const matches = getFilteredItems();
            if (matches.length > 0 && matches.length <= 20) {
              const pts = matches
                .map((m) => m.cinema)
                .filter((c) => typeof c.lat === "number" && typeof c.lng === "number")
                .map((c) => [c.lat, c.lng]);
              if (pts.length) renderList({ fitTarget: pts });
            }
          }, 260);
        }
      });
    }
    if (el.btnGeoCinemas) {
      el.btnGeoCinemas.addEventListener("click", requestGeolocation);
    }
    if (el.toggleHidePastPref) {
      el.toggleHidePastPref.addEventListener("change", () => {
        onToggleHidePast(Boolean(el.toggleHidePastPref.checked));
      });
    }
    if (el.btnClearCache) {
      el.btnClearCache.addEventListener("click", () => {
        onClearCache();
        close();
      });
    }
    if (el.btnSavePicker) {
      el.btnSavePicker.addEventListener("click", () => {
        if (draftIds.length < MIN_FAVORITE_CINEMAS) return;
        onSaveFavorites([...draftIds]);
        close();
      });
    }
  }

  return { open, close, bind, refreshIfOpen };
}
