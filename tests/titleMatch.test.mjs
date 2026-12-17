import test from "node:test";
import assert from "node:assert/strict";

import * as workerMatch from "../apps/worker/src/titleMatch.js";
import * as webMatch from "../apps/web/src/titleMatch.js";

const DUNE_1984 = {
  id: 841,
  title: "Dune",
  original_title: "Dune",
  release_date: "1984-12-14",
  vote_count: 2900,
  popularity: 35,
  poster_path: "/dune1984.jpg"
};

const DUNE_2021 = {
  id: 438631,
  title: "Dune",
  original_title: "Dune",
  release_date: "2021-09-15",
  vote_count: 12000,
  popularity: 90,
  poster_path: "/dune2021.jpg"
};

const DUNE_2 = {
  id: 693134,
  title: "Dune: Parte Dos",
  original_title: "Dune: Part Two",
  release_date: "2024-02-27",
  vote_count: 6000,
  popularity: 120,
  poster_path: "/dune2.jpg"
};

const DUNE_3 = {
  id: 999999,
  title: "Dune: Parte Tres",
  original_title: "Dune: Part Three",
  release_date: "2026-12-18",
  vote_count: 800,
  popularity: 150,
  poster_path: "/dune3.jpg"
};

const DUNE_CATALOG = [DUNE_1984, DUNE_2021, DUNE_2, DUNE_3];

for (const [label, mod] of [
  ["worker", workerMatch],
  ["web", webMatch]
]) {
  test(`[${label}] separa estrictamente Dune (2021), Parte Dos (2024), Parte Tres (2026) y Dune (1984)`, () => {
    assert.equal(mod.pickBestTmdbMovie("Dune", DUNE_CATALOG, false)?.id, DUNE_2021.id);
    assert.equal(mod.pickBestTmdbMovie("Dune (2021)", DUNE_CATALOG, false)?.id, DUNE_2021.id);
    assert.equal(mod.pickBestTmdbMovie("Dune (1984)", DUNE_CATALOG, false)?.id, DUNE_1984.id);
    assert.equal(mod.pickBestTmdbMovie("Dune: Parte Dos", DUNE_CATALOG, false)?.id, DUNE_2.id);
    assert.equal(mod.pickBestTmdbMovie("Dune: Segona Part (CAT)", DUNE_CATALOG, false)?.id, DUNE_2.id);
    assert.equal(mod.pickBestTmdbMovie("Dune Part Two (VOSE)", DUNE_CATALOG, false)?.id, DUNE_2.id);
    assert.equal(mod.pickBestTmdbMovie("Dune II", DUNE_CATALOG, false)?.id, DUNE_2.id);
    assert.equal(mod.pickBestTmdbMovie("Dune: Parte Tres (IMAX)", DUNE_CATALOG, false)?.id, DUNE_3.id);
    assert.equal(mod.pickBestTmdbMovie("Dune 3 (ATMOS)", DUNE_CATALOG, false)?.id, DUNE_3.id);
    assert.equal(mod.pickBestTmdbMovie("Dune III", DUNE_CATALOG, false)?.id, DUNE_3.id);
  });

  test(`[${label}] nunca mezcla entregas de Dune entre sí`, () => {
    assert.equal(mod.scoreTitleMatch("Dune", DUNE_2), 0);
    assert.equal(mod.scoreTitleMatch("Dune", DUNE_3), 0);
    assert.equal(mod.scoreTitleMatch("Dune: Parte Dos", DUNE_2021), 0);
    assert.equal(mod.scoreTitleMatch("Dune: Parte Dos", DUNE_3), 0);
    assert.equal(mod.scoreTitleMatch("Dune: Parte Tres", DUNE_2), 0);
    assert.equal(mod.scoreTitleMatch("Dune (1984)", DUNE_2021), 0);
    assert.equal(mod.isInstallmentCompatible("Dune: Parte Dos", DUNE_3), false);
    assert.equal(mod.isInstallmentCompatible("Dune (1984)", DUNE_2021), false);
  });

  test(`[${label}] limpia prefijos Reestreno/Preestreno/Ciclo y etiquetas de formato`, () => {
    assert.equal(mod.cleanTitleForSearch("Reestreno: Dune (VOSE) (ATMOS)"), "Dune");
    assert.equal(mod.cleanTitleForSearch("Preestreno: Dune: Parte Tres (IMAX) (ICE)"), "Dune: Parte Tres");
    assert.equal(mod.cleanTitleForSearch("Ciclo: Dune (1984) (CAT) (3D)"), "Dune (1984)");

    assert.equal(mod.pickBestTmdbMovie("Reestreno: Dune (VOSE)", DUNE_CATALOG, false)?.id, DUNE_2021.id);
    assert.equal(mod.pickBestTmdbMovie("Preestreno: Dune: Parte Tres (IMAX)", DUNE_CATALOG, false)?.id, DUNE_3.id);
    assert.equal(mod.pickBestTmdbMovie("Ciclo: Dune (1984) (CAT)", DUNE_CATALOG, false)?.id, DUNE_1984.id);
  });

  test(`[${label}] soporta títulos traducidos con paréntesis (The holiday (vacaciones))`, () => {
    const holidayMovie = {
      id: 1581,
      title: "Vacaciones",
      original_title: "The Holiday",
      release_date: "2006-12-08",
      vote_count: 5000,
      popularity: 60,
      poster_path: "/holiday.jpg"
    };

    const score = mod.scoreTitleMatch("The holiday (vacaciones)", holidayMovie);
    assert.ok(score >= 95, `Esperado score >= 95, recibido ${score}`);
    assert.equal(mod.pickBestTmdbMovie("The holiday (vacaciones)", [holidayMovie], false)?.id, 1581);
  });

  test(`[${label}] prohíbe coincidencias parciales .includes() en títulos de una sola palabra`, () => {
    const duneProphecy = {
      id: 777,
      title: "Dune: La Profecía",
      original_title: "Dune: Prophecy",
      release_date: "2024-11-17",
      vote_count: 500,
      popularity: 40,
      poster_path: "/prophecy.jpg"
    };

    assert.equal(mod.scoreTitleMatch("Dune", duneProphecy), 0);
  });

  test(`[${label}] protege números propios del título (28 días después vs 28 años después)`, () => {
    const movie28Days = {
      id: 170,
      title: "28 días después",
      original_title: "28 Days Later",
      release_date: "2002-11-01"
    };
    const movie28Years = {
      id: 1100988,
      title: "28 años después",
      original_title: "28 Years Later",
      release_date: "2025-06-18"
    };

    assert.equal(mod.scoreTitleMatch("28 días después", movie28Days), 100);
    assert.equal(mod.scoreTitleMatch("28 días después", movie28Years), 0);
    assert.equal(mod.scoreTitleMatch("28 años después", movie28Years), 100);
  });
}
