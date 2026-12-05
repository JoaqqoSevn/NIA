/* NIA Panel · piezas de interfaz reutilizables. Todo el texto entra con textContent (sin riesgo de XSS). */
import { dayKey, addDays } from "./domain.js";

/* ---------- Crear elementos ---------- */

/**
 * h("button", { class: "btn", onclick: fn, type: "button" }, "Guardar")
 * Los hijos de tipo texto se agregan como texto plano, nunca como HTML.
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  let initialValue;
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "value") initialValue = value;
    else if (key === "class") el.className = value;
    else if (key === "dataset") Object.assign(el.dataset, value);
    else if (key === "style" && typeof value === "object") Object.assign(el.style, value);
    else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2), value);
    else if (key in el && typeof value !== "string") el[key] = value;
    else el.setAttribute(key, value === true ? "" : value);
  }
  append(el, children);
  if (initialValue !== undefined) el.value = initialValue; // después de los hijos, para que funcione en <select>
  return el;
}

function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

export const clear = el => {
  el.replaceChildren();
  return el;
};

/* ---------- Íconos (SVG fijos, definidos aquí: contenido de confianza) ---------- */

const PATHS = {
  home: "M3 11.5 12 4l9 7.5M5 10v10h5v-6h4v6h5V10",
  orders: "M9 5H6v16h12V5h-3M9 3h6v4H9zM9 12h6M9 16h4",
  box: "M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5zM3.5 7.5 12 12l8.5-4.5M12 12v9",
  cash: "M3 7h18v12H3zM3 11h18M7 15h3M16 4H6",
  users: "M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M21 19v-1a4 4 0 0 0-3-3.9M15.5 3.2a3.5 3.5 0 0 1 0 6.6",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M20 20l-4-4",
  check: "M5 12.5 10 17.5 19 7",
  edit: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6",
  left: "M15 5 8 12l7 7",
  right: "M9 5l7 7-7 7",
  logout: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01",
  x: "M6 6l12 12M18 6 6 18",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 2",
  menu: "M4 7h16M4 12h16M4 17h16",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3",
  spark: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6",
};

const WHATSAPP =
  "M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2m5.4 14.1c-.2.6-1.3 1.2-1.8 1.3-.5 0-.9.2-3.1-.7-2.6-1-4.3-3.7-4.4-3.9-.1-.2-1-1.4-1-2.7s.7-1.9.9-2.2c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.3.5-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l2 .9c.3.1.5.2.5.3.1.1.1.7-.1 1.4";

export function icon(name, size = 22) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", size);
  svg.setAttribute("height", size);
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("ico");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  if (name === "whatsapp") {
    path.setAttribute("d", WHATSAPP);
    path.setAttribute("fill", "currentColor");
  } else {
    path.setAttribute("d", PATHS[name] ?? PATHS.help);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
  }
  svg.append(path);
  return svg;
}

/* ---------- Botones ---------- */

export function button(label, { variant = "primary", iconName, onClick, type = "button", size, ...rest } = {}) {
  return h(
    "button",
    { type, class: ["btn", `btn--${variant}`, size ? `btn--${size}` : ""].join(" ").trim(), onclick: onClick, ...rest },
    iconName ? icon(iconName, 20) : null,
    label ? h("span", {}, label) : null
  );
}

/* ---------- Avisos (toasts) ---------- */

export function toast(message, { type = "ok", duration = 3200 } = {}) {
  const region = document.getElementById("toasts");
  if (!region) return;
  const el = h("div", { class: `toast toast--${type}`, role: type === "error" ? "alert" : "status" },
    icon(type === "error" ? "x" : "check", 20), h("span", {}, message));
  region.append(el);
  requestAnimationFrame(() => el.classList.add("is-in"));
  setTimeout(() => {
    el.classList.remove("is-in");
    setTimeout(() => el.remove(), 300);
  }, duration);
}

/* ---------- Ventanas (dialog nativo: maneja foco y tecla Esc) ---------- */

export function openDialog({ title, subtitle, body, actions = [], size = "md", onClose }) {
  const closeBtn = h("button", { type: "button", class: "dialog__close", "aria-label": "Cerrar" }, icon("x"));
  const footer = actions.length ? h("footer", { class: "dialog__foot" }, actions) : null;
  const dialog = h(
    "dialog",
    { class: `dialog dialog--${size}`, "aria-labelledby": "dialog-title" },
    h("header", { class: "dialog__head" },
      h("div", {}, h("h2", { id: "dialog-title" }, title), subtitle ? h("p", { class: "dialog__sub" }, subtitle) : null),
      closeBtn),
    h("div", { class: "dialog__body" }, body),
    footer
  );
  const close = () => dialog.close();
  closeBtn.addEventListener("click", close);
  dialog.addEventListener("click", e => {
    if (e.target === dialog) close(); // clic fuera de la ventana
  });
  dialog.addEventListener("close", () => {
    dialog.remove();
    onClose?.();
  });
  document.body.append(dialog);
  dialog.showModal();
  return { dialog, close };
}

export function confirmDialog(message, { title = "¿Estás seguro?", confirmLabel = "Sí, continuar", danger = false } = {}) {
  return new Promise(resolve => {
    let answer = false;
    const { close } = openDialog({
      title,
      size: "sm",
      body: h("p", { class: "confirm__text" }, message),
      actions: [
        button("No, volver", { variant: "ghost", onClick: () => close() }),
        button(confirmLabel, {
          variant: danger ? "danger" : "primary",
          onClick: () => {
            answer = true;
            close();
          },
        }),
      ],
      onClose: () => resolve(answer),
    });
  });
}

/* ---------- Formularios ---------- */

let fieldSeq = 0;

/** Campo con etiqueta, ayuda y espacio para el error. `control` es el input/select/textarea. */
export function field(label, control, { hint, name } = {}) {
  fieldSeq += 1;
  const id = control.id || `f-${fieldSeq}`;
  control.id = id;
  if (name) control.name = name;
  const hintEl = hint ? h("small", { class: "field__hint", id: `${id}-hint` }, hint) : null;
  const errEl = h("small", { class: "field__error", id: `${id}-err`, "aria-live": "polite" });
  control.setAttribute("aria-describedby", [hintEl ? `${id}-hint` : "", `${id}-err`].join(" ").trim());
  return h("div", { class: "field", dataset: { field: name ?? "" } }, h("label", { for: id }, label), control, hintEl, errEl);
}

/** Muestra los errores de una validación junto a cada campo. Devuelve true si no hay errores. */
export function showErrors(form, errors = {}) {
  form.querySelectorAll(".field").forEach(f => {
    const message = errors[f.dataset.field] ?? "";
    f.classList.toggle("has-error", Boolean(message));
    const slot = f.querySelector(".field__error");
    if (slot) slot.textContent = message;
  });
  const first = form.querySelector(".has-error input, .has-error select, .has-error textarea");
  first?.focus();
  return !first;
}

export const input = (props = {}) => h("input", { class: "input", type: "text", autocomplete: "off", ...props });
export const textarea = (props = {}) => h("textarea", { class: "input", rows: 3, ...props });

export function select(options, props = {}) {
  return h(
    "select",
    { class: "input", ...props },
    options.map(o => h("option", { value: o.value, selected: o.value === props.value }, o.label))
  );
}

/** Botones grandes tipo "elige uno" (más fácil que un desplegable). */
export function choiceGroup(name, options, value, onChange) {
  const group = h("div", { class: "choices", role: "radiogroup" });
  const render = current => {
    clear(group);
    options.forEach(o => {
      group.append(
        h("button", {
          type: "button",
          role: "radio",
          class: "choice",
          "aria-checked": String(o.value === current),
          onclick: () => {
            render(o.value);
            onChange(o.value);
          },
        }, o.label)
      );
    });
  };
  render(value);
  group.dataset.name = name;
  return group;
}

/* ---------- Fechas legibles ---------- */

const DAY_FMT = new Intl.DateTimeFormat("es-CL", { weekday: "short", day: "numeric", month: "short" });
const LONG_FMT = new Intl.DateTimeFormat("es-CL", { weekday: "long", day: "numeric", month: "long" });
const TIME_FMT = new Intl.DateTimeFormat("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false });

export const formatTime = iso => TIME_FMT.format(new Date(iso));
export const formatLongDay = date => LONG_FMT.format(date);

/** "Hoy", "Ayer", "Mañana" o "vie 5 dic". */
export function formatDayLabel(key, todayKey = dayKey(new Date())) {
  if (key === todayKey) return "Hoy";
  if (key === addDays(todayKey, -1)) return "Ayer";
  if (key === addDays(todayKey, 1)) return "Mañana";
  const [y, m, d] = key.split("-").map(Number);
  return DAY_FMT.format(new Date(y, m - 1, d));
}

/** "Hoy 15:00", "Mañana 11:30", "lun 8 dic 10:00". */
export function formatWhen(iso, todayKey) {
  if (!iso) return "Sin fecha";
  return `${formatDayLabel(dayKey(iso), todayKey)} ${formatTime(iso)}`;
}

/* ---------- Estados vacíos ---------- */

export function emptyState({ iconName = "spark", title, text, action }) {
  return h("div", { class: "empty" }, h("div", { class: "empty__icon" }, icon(iconName, 30)), h("h3", {}, title), h("p", {}, text), action ?? null);
}

/** Descarga un archivo de texto generado en el navegador. */
export function downloadText(filename, content, mime = "text/csv;charset=utf-8") {
  const blob = new Blob(["﻿", content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
