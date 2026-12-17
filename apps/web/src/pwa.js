export function registerServiceWorker() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Continuar sin SW si el entorno no lo permite (p. ej. file://)
    });
  });
}

export function isStandaloneMode() {
  return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

export function isIosSafari() {
  const ua = window.navigator.userAgent || "";
  const isIos = /iPad|iPhone|iPod/i.test(ua);
  const isWebkit = /WebKit/i.test(ua);
  return isIos && isWebkit && !/CriOS|FxiOS/i.test(ua);
}

export function renderPwaInstallCard({ cardEl, headerBtnEl, deferredPrompt, onInstallClick }) {
  if (!cardEl) return;

  if (isStandaloneMode()) {
    cardEl.innerHTML = `
      <div class="pwa-badge-installed">✓ Instalada en modo Web App</div>
      <div>Estás usando Cartelera. en pantalla completa como aplicación.</div>
    `;
    if (headerBtnEl) headerBtnEl.classList.add("hidden");
    return;
  }

  if (deferredPrompt) {
    cardEl.innerHTML = `
      <div>Instala <strong>Cartelera.</strong> en tu dispositivo para abrirla con un toque sin barra del navegador.</div>
      <div>
        <button id="btn-install-pwa-modal" type="button" class="btn-primary">Instalar ahora</button>
      </div>
    `;
    const modalBtn = document.getElementById("btn-install-pwa-modal");
    if (modalBtn) modalBtn.addEventListener("click", onInstallClick);
    if (headerBtnEl) headerBtnEl.classList.remove("hidden");
    return;
  }

  if (isIosSafari()) {
    cardEl.innerHTML = `
      <div>En <strong>iPhone / iPad (Safari)</strong>: pulsa el botón <strong>Compartir</strong> y selecciona <strong>«Añadir a pantalla de inicio»</strong>.</div>
    `;
    return;
  }

  cardEl.innerHTML = `
    <div>Puedes añadir esta web a tu pantalla de inicio o escritorio desde el menú de tu navegador (<strong>Instalar aplicación</strong>).</div>
  `;
}
