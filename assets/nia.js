/* NIA.cl: animaciones e interacción. Sin dependencias. */
import { NAVIDAD_CUTOFF } from "./site.js";

const root = document.documentElement;
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const SLIDE_MS = 4200;

/** Entrada del hero: separa el título en palabras y lo anima una vez. */
function initHero() {
  const hero = document.querySelector(".hero");
  if (!hero) return;
  let delay = 120;
  hero.querySelectorAll("h1 [data-words]").forEach(part => {
    const words = part.textContent.trim().split(/\s+/);
    part.textContent = "";
    words.forEach((word, i) => {
      const outer = document.createElement("span");
      outer.className = "w";
      const inner = document.createElement("span");
      inner.textContent = word;
      inner.style.setProperty("--d", `${delay}ms`);
      delay += 70;
      outer.append(inner);
      part.append(outer, i < words.length - 1 ? " " : "");
    });
  });
  void hero.offsetWidth;
  setTimeout(() => hero.classList.add("is-in"), 40);
}

/** Aparición al hacer scroll. */
function initReveal() {
  const items = document.querySelectorAll("[data-reveal], .step");
  if (!("IntersectionObserver" in window)) {
    items.forEach(el => el.classList.add("is-in"));
    return;
  }
  const io = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-in");
      io.unobserve(entry.target);
    });
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });
  items.forEach(el => io.observe(el));
}

/** Muestras rotativas: los proyectos del hero y las partes del caso Zurys. */
function initShowcase() {
  document.querySelectorAll("[data-show]").forEach(initShow);
}

function initShow(show) {
  const tabs = [...show.parentElement.querySelectorAll(".show__tab")];
  if (!tabs.length) return;
  const desk = [...show.querySelectorAll(".browser__screen img")];
  const phone = [...show.querySelectorAll(".phone__screen img")];
  const url = show.querySelector("[data-url]");
  let index = 0;
  let timer = 0;

  const go = next => {
    index = (next + tabs.length) % tabs.length;
    [tabs, desk, phone].forEach(list => list.forEach((el, i) => el.classList.toggle("is-on", i === index)));
    tabs.forEach((tab, i) => tab.setAttribute("aria-selected", String(i === index)));
    if (url) url.textContent = tabs[index].dataset.url;
    show.dataset.i = String(index);
    // reinicia la barra de progreso de la pestaña activa
    const active = tabs[index];
    active.classList.remove("is-on");
    void active.offsetWidth;
    active.classList.add("is-on");
  };
  const start = () => {
    if (reduceMotion) return;
    clearInterval(timer);
    timer = setInterval(() => go(index + 1), SLIDE_MS);
  };
  const stop = () => clearInterval(timer);

  show.parentElement.style.setProperty("--dur", `${SLIDE_MS}ms`);
  tabs.forEach((tab, i) => tab.addEventListener("click", () => { go(i); start(); }));
  show.addEventListener("mouseenter", () => { stop(); show.parentElement.classList.add("is-paused"); });
  show.addEventListener("mouseleave", () => { show.parentElement.classList.remove("is-paused"); go(index); start(); });
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  go(0);
  start();
}

/** Cuenta regresiva de la Vitrina de Navidad. */
function initCountdown() {
  const box = document.querySelector("[data-countdown]");
  if (!box) return;
  const parts = {
    d: box.querySelector("[data-d]"), h: box.querySelector("[data-h]"),
    m: box.querySelector("[data-m]"), s: box.querySelector("[data-s]"),
  };
  const pad = n => String(n).padStart(2, "0");
  const tick = () => {
    const left = NAVIDAD_CUTOFF - Date.now();
    if (left <= 0) {
      box.hidden = true;
      return false;
    }
    const sec = Math.floor(left / 1000);
    parts.d.textContent = Math.floor(sec / 86400);
    parts.h.textContent = pad(Math.floor((sec % 86400) / 3600));
    parts.m.textContent = pad(Math.floor((sec % 3600) / 60));
    parts.s.textContent = pad(sec % 60);
    return true;
  };
  if (tick()) {
    const id = setInterval(() => { if (!tick()) clearInterval(id); }, 1000);
  }
}

/** Menú, barra superior y barra fija del celular. */
function initChrome() {
  const nav = document.querySelector(".nav");
  const toggle = nav?.querySelector(".nav__toggle");
  const bar = document.querySelector(".actionbar");
  const hero = document.querySelector(".hero");

  toggle?.addEventListener("click", () => {
    const open = nav.classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Cerrar menú" : "Abrir menú");
  });
  nav?.querySelectorAll(".nav__links a").forEach(a => a.addEventListener("click", () => {
    nav.classList.remove("is-open");
    toggle?.setAttribute("aria-expanded", "false");
  }));

  const onScroll = () => {
    const y = window.scrollY;
    nav?.classList.toggle("is-solid", y > 24);
    if (bar && hero) bar.classList.toggle("is-on", y > hero.offsetHeight * 0.6);
  };
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

root.classList.add("js", "nia-ready");
initHero();
initReveal();
initShowcase();
initCountdown();
initChrome();
