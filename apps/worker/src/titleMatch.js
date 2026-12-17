/**
 * Lógica estricta de normalización y emparejamiento de títulos de cine contra TMDB.
 * Reglas críticas preservadas:
 * - Limpieza de prefijos (Reestreno:, Preestreno:, Ciclo:, Estreno:) y formatos ((VOSE), (CAT), (3D), (ATMOS), (IMAX), (ICE)...).
 * - Separación estricta de secuelas y reestrenos (p. ej. Dune 2021 vs Dune: Parte Dos 2024 vs Dune: Parte Tres 2026 vs Dune 1984).
 * - Prohibido emparejar si difiere effInst o otherNums.
 * - Prohibido `.includes()` parcial en títulos de una sola palabra (como "dune").
 * - Soporte de alias traducidos con paréntesis (p. ej. "The holiday (vacaciones)").
 */

export function cleanTitleForSearch(raw) {
  return String(raw || "")
    .replace(/^\s*(?:reestreno|preestreno|ciclo)\s*(?:[:\-–]\s*|\s+)/i, "")
    .replace(/^\s*estreno\s*[:\-–]\s*/i, "")
    .replace(/\((?:vose|vos|vo|ve|esp|cat|catal[aà]|castellano|3d|2d|imax|isense|atmos|dolby|4de|ice|screenx|subtitulada|doblada|estreno|reestreno|digital)[^)]*\)/gi, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\b(?:vose|vos|imax|isense|atmos|4de|screenx|3d|dolby\s*atmos)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseTitleSignature(raw) {
  const cleaned = cleanTitleForSearch(raw);
  const yearMatch = cleaned.match(/\(\s*((?:19|20)\d{2})\s*\)|\b((?:19|20)\d{2})\s*$/);
  const year = yearMatch ? (yearMatch[1] || yearMatch[2] || "") : "";
  const withoutYear = yearMatch ? cleaned.replace(yearMatch[0], " ") : cleaned;

  const norm = withoutYear
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(?:part|parte|cap(?:itulo)?|chapter|vol(?:umen)?|episodio|episode)\s+(?:uno|una|un|one|primera|first|i|1)\b/g, "parte 1")
    .replace(/\b(?:primera|un|una)\s+part\b/g, "parte 1")
    .replace(/\b(?:part|parte|cap(?:itulo)?|chapter|vol(?:umen)?|episodio|episode)\s+(?:dos|dues|two|segunda|segona|second|ii|2)\b/g, "parte 2")
    .replace(/\b(?:segona|dos|dues)\s+part\b/g, "parte 2")
    .replace(/\b(?:part|parte|cap(?:itulo)?|chapter|vol(?:umen)?|episodio|episode)\s+(?:tres|three|tercera|third|iii|3)\b/g, "parte 3")
    .replace(/\b(?:tercera|tres)\s+part\b/g, "parte 3")
    .replace(/\b(?:part|parte|cap(?:itulo)?|chapter|vol(?:umen)?|episodio|episode)\s+(?:cuatro|quatre|four|cuarta|quarta|fourth|iv|4)\b/g, "parte 4")
    .replace(/\b(?:part|parte|cap(?:itulo)?|chapter|vol(?:umen)?|episodio|episode)\s+(?:cinco|cinc|five|quinta|cinquena|fifth|v|5)\b/g, "parte 5")
    .replace(/\biv\b/g, "4")
    .replace(/\biii\b/g, "3")
    .replace(/\bii\b/g, "2")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  let installment = "";
  let base = norm;

  const explicitPart = norm.match(/\bparte\s+([1-9])\b/);
  if (explicitPart) {
    installment = explicitPart[1];
    base = norm.replace(/\bparte\s+[1-9]\b/, " ").replace(/\s+/g, " ").trim();
  } else {
    const trailingNum = norm.match(/^(.+?)\s+([2-9])$/);
    if (trailingNum && trailingNum[1].length >= 2) {
      installment = trailingNum[2];
      base = trailingNum[1].trim();
    }
  }

  const otherNums = (base.match(/\b\d+\b/g) || []).join(",");
  const effInst = installment || "1";
  const canonicalKey = base
    + (effInst !== "1" ? ` #${effInst}` : "")
    + (year ? ` @${year}` : "");

  return { norm, base, installment, effInst, otherNums, year, canonicalKey };
}

export function scoreTitleMatch(rawQuery, tmdbMovie) {
  if (!tmdbMovie) return 0;
  const sigA = parseTitleSignature(rawQuery);
  if (!sigA.norm) return 0;

  const tmdbYear = (tmdbMovie.release_date || "").slice(0, 4);
  if (sigA.year && tmdbYear && Math.abs(Number(sigA.year) - Number(tmdbYear)) > 1) {
    return 0;
  }

  const rawClean = cleanTitleForSearch(rawQuery);
  const aliasList = [rawClean];
  const parenMatch = rawClean.match(/^(.+?)\s*\(([^()]{3,})\)\s*$/);
  if (parenMatch) {
    if (parenMatch[1].trim()) aliasList.push(parenMatch[1].trim());
    if (!/^(?:19|20)\d{2}$/.test(parenMatch[2].trim())) aliasList.push(parenMatch[2].trim());
  }

  const candidates = [tmdbMovie.title, tmdbMovie.original_title].filter(Boolean);
  let best = 0;

  for (const aRaw of aliasList) {
    const sA = parseTitleSignature(aRaw);
    if (!sA.norm) continue;

    for (const cRaw of candidates) {
      const sigB = parseTitleSignature(cRaw);
      if (!sigB.norm) continue;

      if (sigA.effInst !== sigB.effInst) continue;
      if (sA.otherNums !== sigB.otherNums) continue;

      let score = 0;
      if (sA.norm === sigB.norm) {
        score = 100;
      } else if (sA.base && sA.base === sigB.base) {
        score = 95;
      } else {
        const setA = Array.from(new Set(sA.base.split(" ").filter(Boolean))).sort().join(" ");
        const setB = Array.from(new Set(sigB.base.split(" ").filter(Boolean))).sort().join(" ");
        if (setA && setA === setB) {
          score = 90;
        } else {
          const shorter = sA.base.length <= sigB.base.length ? sA.base : sigB.base;
          const longer = sA.base.length <= sigB.base.length ? sigB.base : sA.base;
          const shortWords = shorter.split(" ").filter(Boolean);
          if (
            shortWords.length >= 2 &&
            shorter.length >= 7 &&
            longer.includes(shorter) &&
            (shorter.length / longer.length) >= 0.55
          ) {
            score = 75;
          }
        }
      }

      if (score > 0 && sigA.year && tmdbYear && sigA.year === tmdbYear) {
        score += 10;
      }
      if (score > best) best = score;
    }
  }

  return best;
}

export function isInstallmentCompatible(rawQuery, tmdbMovie) {
  if (!tmdbMovie) return false;
  const sigA = parseTitleSignature(rawQuery);
  const tmdbYear = (tmdbMovie.release_date || "").slice(0, 4);
  if (sigA.year && tmdbYear && Math.abs(Number(sigA.year) - Number(tmdbYear)) > 1) {
    return false;
  }
  const candidates = [tmdbMovie.title, tmdbMovie.original_title].filter(Boolean);
  return candidates.some((c) => {
    const sigB = parseTitleSignature(c);
    return sigA.effInst === sigB.effInst && sigA.otherNums === sigB.otherNums;
  });
}

export function pickBestTmdbMovie(rawQuery, list, allowTranslatedFallback = false) {
  if (!Array.isArray(list) || !list.length) return null;
  let bestMovie = null;
  let bestRank = -1;

  for (const m of list) {
    const baseScore = scoreTitleMatch(rawQuery, m);
    if (baseScore < 70) continue;
    const yearNum = Number((m.release_date || "").slice(0, 4)) || 0;
    const voteBonus = Math.min(5, Math.log10((m.vote_count || 0) + 1));
    const popBonus = Math.min(5, (m.popularity || 0) / 30);
    const recencyBonus = yearNum >= 2018 ? 3 : 0;
    const rank = baseScore * 100 + voteBonus + popBonus + recencyBonus;
    if (rank > bestRank) {
      bestRank = rank;
      bestMovie = m;
    }
  }

  if (bestMovie || !allowTranslatedFallback) return bestMovie;

  const compat = list.filter((m) => isInstallmentCompatible(rawQuery, m) && m.poster_path);
  if (!compat.length) return null;

  compat.sort((a, b) => {
    const ya = Number((a.release_date || "").slice(0, 4)) || 0;
    const yb = Number((b.release_date || "").slice(0, 4)) || 0;
    const scoreA = (ya >= 2024 ? 50 : 0) + Math.min(20, (a.popularity || 0) / 5) + Math.min(10, Math.log10((a.vote_count || 0) + 1) * 3);
    const scoreB = (yb >= 2024 ? 50 : 0) + Math.min(20, (b.popularity || 0) / 5) + Math.min(10, Math.log10((b.vote_count || 0) + 1) * 3);
    return scoreB - scoreA;
  });

  return compat[0];
}
