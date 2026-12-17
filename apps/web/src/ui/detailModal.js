import { fetchTrailerKey } from "../api.js";
import { GOOGLE_ICON_SVG, TMDB_IMG_W500, TMDB_IMG_W780 } from "../config.js";
import {
  getFilmAffinityUrl,
  getGoogleShowtimesUrl,
  getLetterboxdUrl,
  getYoutubeSearchUrl,
  sharePlanViaWhatsApp
} from "../share.js";
import { escapeHtml, filterShowingsList, isPastShowtime, isTodayISO } from "../timeUtils.js";

export function openDetailModal({ el, state, item, autoPlayTrailer, favoriteCinemas, dayObj, onToast }) {
  state.activeDetailItem = item;
  const m = item.tmdb;

  const backdropUrl = m && m.backdrop_path ? TMDB_IMG_W780 + m.backdrop_path : "";
  const posterUrl = m && m.poster_path ? TMDB_IMG_W500 + m.poster_path : "";
  const year = m && m.release_date ? m.release_date.slice(0, 4) : "";
  const rating = m && m.vote_average > 0 ? m.vote_average.toFixed(1) : "";
  const genres = m && Array.isArray(m.genre_ids)
    ? m.genre_ids.map((id) => state.genresMap[id]).filter(Boolean).join(" · ")
    : "";

  if (backdropUrl) {
    el.detailBackdrop.src = backdropUrl;
    el.detailBackdrop.style.display = "block";
  } else {
    el.detailBackdrop.src = "";
    el.detailBackdrop.style.display = "none";
  }

  if (posterUrl) {
    el.detailPoster.src = posterUrl;
    el.detailPoster.alt = item.title;
    el.detailPoster.style.display = "block";
  } else {
    el.detailPoster.src = "";
    el.detailPoster.style.display = "none";
  }

  el.detailTitle.textContent = item.title;

  const metaParts = [];
  if (rating) metaParts.push(`<span class="detail-rating">★ ${rating}</span>`);
  if (year) metaParts.push(`<span>${escapeHtml(year)}</span>`);
  if (genres) metaParts.push(`<span>${escapeHtml(genres)}</span>`);
  el.detailMetaLine.innerHTML = metaParts.join(" · ") || "<span>En cartelera</span>";

  el.detailSynopsis.textContent =
    m && m.overview
      ? m.overview
      : "Sinopsis no disponible en TMDB para este título. Puedes ver el tráiler en YouTube o consultar sus sesiones.";

  el.linkDetailYt.href = getYoutubeSearchUrl(item.title, year);
  el.linkDetailLetterboxd.href = getLetterboxdUrl(item.title, m && m.original_title, year);
  el.linkDetailFilmaffinity.href = getFilmAffinityUrl(item.title, year);

  el.detailTrailerBox.innerHTML = "";
  el.detailTrailerBox.classList.add("hidden");
  el.btnDetailTrailer.textContent = "▶ Ver tráiler";
  el.btnDetailTrailer.disabled = false;

  const todaySelected = isTodayISO(state.selectedDate);
  const timeOpts = {
    timeSlot: "all",
    hidePast: todaySelected && state.hidePastShowtimes,
    dateIso: state.selectedDate
  };

  if (el.detailShowtimesLabel) {
    el.detailShowtimesLabel.textContent = `Sesiones ${dayObj.phrase} en tus cines`;
  }

  const sessionsSummary = [];
  const cinemaIds = item.cinemaIds || [];
  if (cinemaIds.length > 0) {
    const blocks = cinemaIds
      .map((cid) => {
        const cObj = favoriteCinemas.find((c) => c.id === cid);
        const cName = cObj ? cObj.name : cid;
        const rawShowings = item.cinemasMap[cid] || [];
        const showings = filterShowingsList(rawShowings, timeOpts);
        const listToRender = showings.length > 0 ? showings : rawShowings;
        if (listToRender.length > 0) {
          sessionsSummary.push({ cinemaName: cName, showings: listToRender });
        }

        return `
          <div class="schedule-cinema-block" style="margin-bottom:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <span class="schedule-cinema-label">${escapeHtml(cName)}</span>
              ${cObj ? `<a href="${escapeHtml(cObj.webUrl)}" target="_blank" rel="noopener noreferrer" class="btn-text">Entradas ↗</a>` : ""}
            </div>
            ${listToRender
              .map(
                (sh) => `
                <div class="format-line">
                  <span class="format-tag">${escapeHtml(sh.format)}</span>
                  <div class="times-row">
                    ${sh.times
                      .map((t) => {
                        const pastCls = todaySelected && isPastShowtime(t, state.selectedDate) ? " is-past" : "";
                        return `<button type="button" class="time-pill${pastCls}" data-share-cinema="${escapeHtml(cName)}" data-share-format="${escapeHtml(sh.format)}" data-share-time="${escapeHtml(t)}" title="Compartir este pase por WhatsApp">${escapeHtml(t)}</button>`;
                      })
                      .join("")}
                  </div>
                </div>
              `
              )
              .join("")}
          </div>
        `;
      })
      .join("");

    el.detailShowtimesContent.innerHTML = blocks;
    el.detailShowtimesContent.querySelectorAll("[data-share-time]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sharePlanViaWhatsApp(
          {
            title: item.title,
            dayPhrase: dayObj.phrase,
            singleSession: {
              cinemaName: btn.getAttribute("data-share-cinema") || "",
              format: btn.getAttribute("data-share-format") || "Digital",
              time: btn.getAttribute("data-share-time") || ""
            },
            pageUrl: window.location.origin
          },
          onToast
        );
      });
    });
  } else {
    el.detailShowtimesContent.innerHTML = `
      <p style="font-size:0.84rem; color:var(--text-secondary);">
        No constan sesiones ${escapeHtml(dayObj.phrase)} en tus cines seleccionados.
        <a href="${escapeHtml(getGoogleShowtimesUrl(item.title + " cartelera España"))}" target="_blank" rel="noopener noreferrer" class="subtle-link" style="display:inline-flex; align-items:center; gap:5px;">${GOOGLE_ICON_SVG}<span>Buscar pases en Google ↗</span></a>
      </p>
    `;
  }

  // Botón principal "Compartir por WhatsApp"
  el.btnShareWhatsapp.onclick = () => {
    sharePlanViaWhatsApp(
      {
        title: item.title,
        dayPhrase: dayObj.phrase,
        sessionsSummary,
        pageUrl: window.location.origin
      },
      onToast
    );
  };

  el.detailModal.classList.remove("hidden");
  document.body.style.overflow = "hidden";

  if (autoPlayTrailer) {
    loadDetailTrailer({ el, state });
  }
}

export async function loadDetailTrailer({ el, state }) {
  const item = state.activeDetailItem;
  if (!item) return;
  const m = item.tmdb;

  if (!m || !m.id) {
    window.open(el.linkDetailYt.href, "_blank", "noopener,noreferrer");
    return;
  }

  el.btnDetailTrailer.disabled = true;
  el.btnDetailTrailer.textContent = "Buscando tráiler...";

  try {
    const res = await fetchTrailerKey(m.id);
    const key = res && res.key ? res.key : null;

    if (key) {
      el.detailTrailerBox.innerHTML = `<iframe src="https://www.youtube.com/embed/${encodeURIComponent(key)}?autoplay=1&rel=0" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen title="Tráiler"></iframe>`;
      el.detailTrailerBox.classList.remove("hidden");
      el.btnDetailTrailer.textContent = "Tráiler abierto";
    } else {
      el.btnDetailTrailer.textContent = "Sin tráiler en TMDB · Abrir YouTube ↗";
      el.btnDetailTrailer.disabled = false;
      window.open(el.linkDetailYt.href, "_blank", "noopener,noreferrer");
    }
  } catch {
    el.btnDetailTrailer.textContent = "Abrir en YouTube ↗";
    el.btnDetailTrailer.disabled = false;
    window.open(el.linkDetailYt.href, "_blank", "noopener,noreferrer");
  }
}

export function closeDetailModal({ el, state }) {
  if (!el.detailModal) return;
  el.detailModal.classList.add("hidden");
  el.detailTrailerBox.innerHTML = "";
  el.detailTrailerBox.classList.add("hidden");
  state.activeDetailItem = null;
  document.body.style.overflow = "";
}
