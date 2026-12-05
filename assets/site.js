/* Oferta de temporada: "Navidad" hasta el viernes 11-12-2026 a las 23:59 (Chile), luego "Verano".
   Sin script se ve la versión escrita en el HTML (Navidad); los elementos [data-season] de la otra
   temporada llegan con hidden. */
export const NAVIDAD_CUTOFF = Date.parse("2026-12-11T23:59:59-03:00");

/**
 * @param {Date} date
 * @returns {"navidad" | "verano"}
 */
export function seasonFor(date) {
  return date.getTime() > NAVIDAD_CUTOFF ? "verano" : "navidad";
}

/**
 * Muestra solo los elementos de la temporada vigente.
 * @param {ParentNode} [root]
 * @param {Date} [now]
 * @returns {"navidad" | "verano"}
 */
export function applySeason(root = document, now = new Date()) {
  const season = seasonFor(now);
  root.querySelectorAll("[data-season]").forEach(el => {
    el.hidden = el.dataset.season !== season;
  });
  return season;
}

if (typeof document !== "undefined") applySeason();
