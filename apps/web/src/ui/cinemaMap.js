/**
 * Mapa oscuro editorial interactivo para toda España (284+ cines a 60 fps con Canvas circleMarker).
 * - Teselas OpenStreetMap gratuitas (sin API Key) con filtro CSS carbón mate.
 * - Mutex `initPromise` para evitar inicialización duplicada en llamadas concurrentes.
 * - Doble CDN (jsDelivr + respaldo unpkg) para máxima fiabilidad.
 */

const LEAFLET_SOURCES = [
  {
    css: "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css",
    js: "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js"
  },
  {
    css: "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css",
    js: "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
  }
];

const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const SPAIN_CENTER = [40.15, -3.5];

let leafletLoadPromise = null;

function loadSingleSource({ css, js }) {
  return new Promise((resolve, reject) => {
    if (!document.querySelector(`link[href="${css}"]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = css;
      document.head.appendChild(link);
    }

    const script = document.createElement("script");
    script.src = js;
    script.async = true;
    const timer = setTimeout(() => reject(new Error("Timeout cargando mapa")), 8000);
    script.onload = () => {
      clearTimeout(timer);
      if (window.L) resolve(window.L);
      else reject(new Error("Leaflet no disponible"));
    };
    script.onerror = () => {
      clearTimeout(timer);
      reject(new Error("Error cargando Leaflet"));
    };
    document.head.appendChild(script);
  });
}

function ensureLeafletLoaded() {
  if (typeof window === "undefined") return Promise.reject(new Error("Sin ventana"));
  if (window.L) return Promise.resolve(window.L);
  if (leafletLoadPromise) return leafletLoadPromise;

  leafletLoadPromise = (async () => {
    let lastErr = null;
    for (const src of LEAFLET_SOURCES) {
      try {
        return await loadSingleSource(src);
      } catch (err) {
        lastErr = err;
      }
    }
    leafletLoadPromise = null; // Permitir reintento futuro si volvió la red
    throw lastErr || new Error("No se pudo cargar el mapa");
  })();

  return leafletLoadPromise;
}

function getCinemaStyle(selected) {
  if (selected) {
    return {
      radius: 9,
      color: "#0a0a0b",
      weight: 2,
      fillColor: "#d9a14a",
      fillOpacity: 1
    };
  }
  return {
    radius: 6,
    color: "#f2efe9",
    weight: 1.8,
    fillColor: "#141417",
    fillOpacity: 0.92
  };
}

function makeUserIcon(L) {
  return L.divIcon({
    className: "ce-map-user-wrap",
    html: '<span class="ce-map-user-dot"></span>',
    iconSize: [18, 18],
    iconAnchor: [9, 9]
  });
}

export function createCinemaMapController({ containerEl, onToggleCinema }) {
  let map = null;
  let Lref = null;
  let canvasRenderer = null;
  let initPromise = null;
  const markers = new Map();
  let userMarker = null;

  function setWrapVisible(visible) {
    const wrap = containerEl && containerEl.closest ? containerEl.closest(".picker-map-wrap") : null;
    if (wrap) wrap.classList.toggle("hidden", !visible);
    if (containerEl) containerEl.classList.toggle("hidden", !visible);
  }

  function initIfNeeded() {
    if (!containerEl) return Promise.resolve(false);
    if (map) {
      setWrapVisible(true);
      setTimeout(() => map && map.invalidateSize(), 60);
      return Promise.resolve(true);
    }
    if (initPromise) return initPromise;

    initPromise = (async () => {
      try {
        Lref = await ensureLeafletLoaded();
        if (map) return true;

        setWrapVisible(true);
        // Si el contenedor quedó marcado por una instancia anterior huérfana, limpiar
        if (containerEl._leaflet_id) {
          delete containerEl._leaflet_id;
          containerEl.innerHTML = "";
        }

        canvasRenderer = Lref.canvas({ padding: 0.5 });
        map = Lref.map(containerEl, {
          center: SPAIN_CENTER,
          zoom: 5,
          preferCanvas: true,
          zoomControl: true,
          attributionControl: true
        });

        Lref.tileLayer(OSM_TILES, {
          maxZoom: 18,
          attribution: "&copy; OpenStreetMap"
        }).addTo(map);

        setTimeout(() => map && map.invalidateSize(), 90);
        return true;
      } catch {
        setWrapVisible(false);
        return false;
      } finally {
        initPromise = null;
      }
    })();

    return initPromise;
  }

  async function syncMarkers({ visibleCinemas, selectedIds, userCoords, fitTarget = null, resetToSpain = false }) {
    const ok = await initIfNeeded();
    if (!ok || !map || !Lref) return;

    const selectedSet = new Set(selectedIds);
    const visibleIds = new Set(visibleCinemas.map((c) => c.id));

    for (const [id, marker] of markers.entries()) {
      if (!visibleIds.has(id)) {
        map.removeLayer(marker);
        markers.delete(id);
      }
    }

    for (const c of visibleCinemas) {
      if (typeof c.lat !== "number" || typeof c.lng !== "number") continue;
      const isSelected = selectedSet.has(c.id);
      const label = `${c.name} · ${c.city}`;

      if (markers.has(c.id)) {
        const m = markers.get(c.id);
        m.setStyle(getCinemaStyle(isSelected));
        if (isSelected) m.bringToFront();
      } else {
        const m = Lref.circleMarker([c.lat, c.lng], {
          renderer: canvasRenderer,
          ...getCinemaStyle(isSelected)
        }).addTo(map);
        m.bindTooltip(label, { direction: "top", offset: [0, -8], className: "ce-map-tooltip" });
        m.on("click", () => onToggleCinema(c.id));
        if (isSelected) m.bringToFront();
        markers.set(c.id, m);
      }
    }

    if (userCoords && typeof userCoords.lat === "number" && typeof userCoords.lng === "number") {
      if (userMarker) {
        userMarker.setLatLng([userCoords.lat, userCoords.lng]);
      } else {
        userMarker = Lref.marker([userCoords.lat, userCoords.lng], {
          icon: makeUserIcon(Lref),
          interactive: false,
          zIndexOffset: 900
        }).addTo(map);
        userMarker.bindTooltip("Tu ubicación", { direction: "top", offset: [0, -10], className: "ce-map-tooltip" });
      }
    }

    map.invalidateSize();
    if (resetToSpain) {
      map.setView(SPAIN_CENTER, 5, { animate: true });
    } else if (fitTarget && fitTarget.length > 0) {
      const bounds = Lref.latLngBounds(fitTarget);
      map.fitBounds(bounds, { padding: [28, 28], maxZoom: 13, animate: true });
    }
  }

  function invalidate() {
    if (map) setTimeout(() => map && map.invalidateSize(), 90);
  }

  return { syncMarkers, invalidate };
}
