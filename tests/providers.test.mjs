import test from "node:test";
import assert from "node:assert/strict";

import {
  extractPublicineDayUrls,
  normalizeFormatLabel,
  parsePublicineAllDaysHtml,
  parsePublicineHtml,
  readHtmlWithCharset
} from "../apps/worker/src/providers/publicine.js";
import { parseCineramaHtml } from "../apps/worker/src/providers/cinerama.js";

test("normalizeFormatLabel normaliza Digital, VOSE y Català", () => {
  assert.equal(normalizeFormatLabel("ESTÁNDAR"), "Digital");
  assert.equal(normalizeFormatLabel("digital"), "Digital");
  assert.equal(normalizeFormatLabel("V.O.S.E."), "VOSE");
  assert.equal(normalizeFormatLabel("VOS"), "VOSE");
  assert.equal(normalizeFormatLabel("CATALA"), "Català");
  assert.equal(normalizeFormatLabel("CATALÀ"), "Català");
  assert.equal(normalizeFormatLabel("ATMOS"), "ATMOS");
});

test("extractPublicineDayUrls descubre URLs multi-día en español, catalán e ISO", () => {
  const html = `
    <nav class="days">
      <a href="/cartelera-cine/barcelona/cinesa-diagonal-mar">Hoy 17 dic</a>
      <a href="/cartelera-cine/barcelona/cinesa-diagonal-mar?fecha=2026-12-18">Mañana 18 dic</a>
      <a href="/cartelera-cine/barcelona/cinesa-diagonal-mar/19-12-2026">Dv 19 des</a>
      <a href="#dia-20">Ds 20 des</a>
    </nav>
  `;
  const urls = extractPublicineDayUrls(
    html,
    "https://www.publicine.net/cartelera-cine/barcelona/cinesa-diagonal-mar",
    "2026-12-17"
  );

  assert.equal(urls["2026-12-17"], "https://www.publicine.net/cartelera-cine/barcelona/cinesa-diagonal-mar");
  assert.equal(urls["2026-12-18"], "https://www.publicine.net/cartelera-cine/barcelona/cinesa-diagonal-mar?fecha=2026-12-18");
  assert.equal(urls["2026-12-19"], "https://www.publicine.net/cartelera-cine/barcelona/cinesa-diagonal-mar/19-12-2026");
  assert.equal(urls["2026-12-20"], "#dia-20");
});

test("parsePublicineHtml parsea películas, formatos (ES/CAT/VOSE/ATMOS/IMAX) y deduplica horas", () => {
  const html = `
    <div>Horarios actualizados hoy</div>
    <article>
      <span class="badge">Estreno</span>
      <h3>Dune: Parte Tres</h3>
      <span>165 min.</span>
      <a href="#">MÁS INFORMACIÓN</a>
      <div>17:00</div><div>ATMOS</div>
      <div>17:00</div><div>ATMOS</div>
      <div>20:15 VOSE</div>
      <div>22:30</div><div>IMAX</div>
    </article>
    <article>
      <h3>Reestreno: Dune</h3>
      <a href="#">MÉS INFORMACIÓ</a>
      <div>16:30</div><div>Català</div>
      <div>19:00</div>
    </article>
    <footer>Horarios y programación sujetos a cambios</footer>
  `;

  const parsed = parsePublicineHtml(html);
  assert.equal(parsed.length, 2);

  assert.equal(parsed[0].title, "Dune: Parte Tres");
  assert.deepEqual(parsed[0].showings, [
    { format: "ATMOS", times: ["17:00"] },
    { format: "VOSE", times: ["20:15"] },
    { format: "IMAX", times: ["22:30"] }
  ]);

  assert.equal(parsed[1].title, "Reestreno: Dune");
  assert.deepEqual(parsed[1].showings, [
    { format: "Català", times: ["16:30"] },
    { format: "Digital", times: ["19:00"] }
  ]);
});

test("parseCineramaHtml extrae sesiones del día solicitado con detección de formato", () => {
  const html = `
    <section>
      2 películas hoy jueves 17 diciembre:
      Entradas para Dune: Parte Tres a las 18:15 Versión Original Subtitulada (Sala 4)
      Entradas para Dune: Parte Tres a las 21:00 Dolby Atmos (Sala 1)
    </section>
    <section>
      1 películas mañana viernes 18 diciembre:
      Entradas para Dune: Parte Dos a las 19:30 3D (Sala 2)
    </section>
  `;

  const todayMovies = parseCineramaHtml(html, "2026-12-17", "2026-12-17");
  assert.equal(todayMovies.length, 1);
  assert.equal(todayMovies[0].title, "Dune: Parte Tres");
  assert.deepEqual(todayMovies[0].showings, [
    { format: "VOSE", times: ["18:15"] },
    { format: "ATMOS", times: ["21:00"] }
  ]);

  const tomorrowMovies = parseCineramaHtml(html, "2026-12-18", "2026-12-17");
  assert.equal(tomorrowMovies.length, 1);
  assert.equal(tomorrowMovies[0].title, "Dune: Parte Dos");
  assert.deepEqual(tomorrowMovies[0].showings, [{ format: "3D", times: ["19:30"] }]);
});

test("parsePublicineAllDaysHtml parsea el formato real multi-día (7 días en 1 página, Dune 1/2/3)", () => {
  const html = `
    <div>Horarios actualizados para hoy, mañana y toda la semana</div>
    <div>MÁS INFORMACIÓN</div>
    <div>DUNE</div>
    <div>DIRECTOR</div><div>Denis Villeneuve</div>
    <div>Hoy</div><div>17/12</div><div>17.45</div><div>IMAX</div>
    <div>MÁS INFORMACIÓN</div>
    <div>DUNE. PARTE DOS</div>
    <div>Hoy</div><div>17/12</div><div>21.20</div><div>IMAX</div>
    <div>MÁS INFORMACIÓN</div>
    <div>DUNE. PARTE TRES</div>
    <div>Mañana</div><div>18/12</div>
    <div>16.20</div><div>DIGITAL</div>
    <div>17.10</div><div>VOSE</div>
    <div>18.50</div><div>IMAX</div>
    <footer>Horarios y programación</footer>
  `;

  const multi = parsePublicineAllDaysHtml(html, "2026-12-17");
  assert.deepEqual(multi.availableDays, ["2026-12-17", "2026-12-18"]);
  assert.equal(multi.byDate["2026-12-17"].length, 2);
  assert.equal(multi.byDate["2026-12-17"][0].title, "DUNE");
  assert.deepEqual(multi.byDate["2026-12-17"][0].showings, [{ format: "IMAX", times: ["17:45"] }]);
  assert.equal(multi.byDate["2026-12-17"][1].title, "DUNE. PARTE DOS");
  assert.equal(multi.byDate["2026-12-18"].length, 1);
  assert.equal(multi.byDate["2026-12-18"][0].title, "DUNE. PARTE TRES");
  assert.deepEqual(multi.byDate["2026-12-18"][0].showings, [
    { format: "Digital", times: ["16:20"] },
    { format: "VOSE", times: ["17:10"] },
    { format: "IMAX", times: ["18:50"] }
  ]);
});

test("readHtmlWithCharset detecta iso-8859-1 en <meta> aunque Content-Type no lo incluya", async () => {
  const latin1Str = '<meta http-equiv="Content-Type" content="text/html; charset=iso-8859-1"/><div>M\xC1S INFORMACI\xD3N</div>';
  const bytes = Uint8Array.from(latin1Str, (ch) => ch.charCodeAt(0));
  const fakeRes = new Response(bytes, { headers: { "Content-Type": "text/html" } });
  const decoded = await readHtmlWithCharset(fakeRes);
  assert.match(decoded, /MÁS INFORMACIÓN/);
});
