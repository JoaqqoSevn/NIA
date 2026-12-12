/* NIA Panel · marca de un cliente: sus colores, su letra y su logo sobre el panel y la página de reservas.
   Los datos de cada marca están en clientes-demo.js (campo `brand`). */

/** Ruta de un archivo de la carpeta panel/ (ej. "clientes/bluptica/logo.svg"), sirva desde el panel o desde reservar/. */
export const assetUrl = file => new URL(`../${file}`, import.meta.url).href;

/**
 * Aplica la marca a la página: variables de color, tipografía e ícono de la pestaña.
 * @param {{ vars?: Record<string, string>, fontHref?: string, favicon?: string } | null} brand
 */
export function applyBrand(brand, doc = globalThis.document) {
  if (!brand || !doc) return;
  const root = doc.documentElement;
  Object.entries(brand.vars ?? {}).forEach(([name, value]) => root.style.setProperty(name, value));

  if (brand.fontHref && !doc.querySelector(`link[data-brand-font]`)) {
    const link = doc.createElement("link");
    link.rel = "stylesheet";
    link.href = brand.fontHref;
    link.dataset.brandFont = "";
    doc.head.append(link);
  }

  if (brand.favicon) {
    const icon = doc.querySelector('link[rel="icon"]') ?? doc.head.appendChild(Object.assign(doc.createElement("link"), { rel: "icon" }));
    icon.type = "image/svg+xml";
    icon.href = assetUrl(brand.favicon);
  }
  const theme = doc.querySelector('meta[name="theme-color"]');
  if (theme && brand.vars?.["--ink"]) theme.content = brand.vars["--ink"];
}
