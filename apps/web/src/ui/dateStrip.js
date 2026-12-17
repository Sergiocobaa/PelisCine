import { escapeHtml } from "../timeUtils.js";

export function renderDateStrip({ dateBarEl, dateStripEl, state, onSelectDate }) {
  if (!dateBarEl || !dateStripEl) return;
  const shouldHide = state.activeTab === "movies" && state.moviesMode === "spain";
  dateBarEl.classList.toggle("hidden", shouldHide);

  dateStripEl.innerHTML = state.upcomingDays
    .map((day) => {
      const active = day.iso === state.selectedDate;
      return `
        <button type="button" class="date-pill ${active ? "active" : ""}" role="tab" aria-selected="${active}" data-date="${day.iso}">
          <span class="date-pill-day">${escapeHtml(day.label)}</span>
          <span class="date-pill-num">${escapeHtml(day.numLabel)}</span>
        </button>
      `;
    })
    .join("");

  dateStripEl.querySelectorAll(".date-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      onSelectDate(btn.getAttribute("data-date"));
    });
  });
}
