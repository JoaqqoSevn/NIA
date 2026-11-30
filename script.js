// ==========================================================================
// NIA.cl — script principal
// ==========================================================================

// Loader: arranca apenas se parsea el script (al final del <body>),
// sin esperar a DOMContentLoaded, para capturar la carga real de la página.
setupLoader();

document.addEventListener("DOMContentLoaded", () => {
  buildTicker();
  buildGallery();
  setupMobileNav();
  setupFaq();
  setupReveal();
  setupNavScroll();
  setupScrollProgress();
  setupCounters();
  setupMagnetic();
  setupTilt();
  setupParallaxGlow();
  setupPortfolioThumbs();
  setupRipple();
  setupSeason();
});

/* ---------- Oferta de temporada: Navidad hasta el 11/12, luego Verano ---------- */
const NAVIDAD_CUTOFF = Date.parse("2026-12-11T23:59:59-03:00");
function seasonFor(date) {
  return date.getTime() > NAVIDAD_CUTOFF ? "verano" : "navidad";
}

function setupSeason() {
  const season = seasonFor(new Date());
  document.querySelectorAll("[data-season]").forEach(el => {
    el.hidden = el.dataset.season !== season;
  });
}

/* ---------- Pantalla de carga con logo NIA ---------- */
function setupLoader() {
  const loader = document.getElementById("loader");
  const bar = document.getElementById("loaderProgress");
  if (!loader || !bar) return;

  let progress = 0;
  const tick = setInterval(() => {
    // Avanza rápido al principio y se frena cerca del final,
    // simulando una carga real hasta que la página termine de cargar.
    progress += (92 - progress) * 0.12 + Math.random() * 4;
    if (progress > 92) progress = 92;
    bar.style.width = progress + "%";
  }, 140);

  const finish = () => {
    clearInterval(tick);
    bar.style.width = "100%";
    setTimeout(() => {
      loader.classList.add("loaded");
      document.body.classList.remove("loading");
      document.body.classList.add("hero-in");
      setTimeout(() => loader.remove(), 700);
    }, 300);
  };

  if (document.readyState === "complete") {
    finish();
  } else {
    window.addEventListener("load", finish);
    // Salvaguarda por si "load" tarda demasiado (imágenes lentas, etc.)
    setTimeout(finish, 4000);
  }
}

/* ---------- Barra de progreso de scroll ---------- */
function setupScrollProgress() {
  const bar = document.getElementById("scrollProgress");
  if (!bar) return;
  const update = () => {
    const doc = document.documentElement;
    const max = doc.scrollHeight - doc.clientHeight;
    const pct = max > 0 ? (doc.scrollTop / max) * 100 : 0;
    bar.style.width = pct + "%";
  };
  window.addEventListener("scroll", update, { passive: true });
  update();
}

/* ---------- Nav que se oculta al bajar y aparece al subir ---------- */
function setupNavScroll() {
  const nav = document.querySelector(".nav");
  if (!nav) return;
  let lastY = window.scrollY;

  window.addEventListener(
    "scroll",
    () => {
      const y = window.scrollY;
      nav.classList.toggle("nav-scrolled", y > 20);
      if (y > lastY && y > 120) {
        nav.classList.add("nav-hidden");
      } else {
        nav.classList.remove("nav-hidden");
      }
      lastY = y;
    },
    { passive: true }
  );
}

/* ---------- Contadores animados en la sección de stats ---------- */
function setupCounters() {
  const targets = document.querySelectorAll(".stats-num .big, .stats-cell .n");
  if (!targets.length || !("IntersectionObserver" in window)) return;

  const parse = (text) => {
    const m = text.trim().match(/^([+-]?)(\d+(?:\.\d+)?)(.*)$/);
    if (!m) return null;
    const [, sign, num, suffix] = m;
    return {
      sign: sign === "-" ? -1 : 1,
      value: parseFloat(num),
      decimals: num.includes(".") ? num.split(".")[1].length : 0,
      suffix,
    };
  };

  const animate = (el) => {
    const parsed = parse(el.textContent);
    if (!parsed) return;
    const { sign, value, decimals, suffix } = parsed;
    const duration = 1200;
    const start = performance.now();

    const step = (now) => {
      const t = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - t, 3); // ease-out cúbico
      const current = value * eased * sign;
      el.textContent = `${current < 0 && sign < 0 ? "-" : sign > 0 && el.textContent.startsWith("+") ? "+" : ""}${Math.abs(current).toFixed(decimals)}${suffix}`;
      if (t < 1) requestAnimationFrame(step);
      else el.textContent = `${sign < 0 ? "-" : el.dataset.hadPlus ? "+" : ""}${value.toFixed(decimals)}${suffix}`;
    };
    el.dataset.hadPlus = el.textContent.trim().startsWith("+") ? "1" : "";
    requestAnimationFrame(step);
  };

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          animate(entry.target);
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.4 }
  );
  targets.forEach((t) => observer.observe(t));
}

/* ---------- Efecto magnético en botones ---------- */
function setupMagnetic() {
  if (!window.matchMedia("(pointer: fine)").matches) return;
  const items = document.querySelectorAll(".btn-primary, .btn-outline, .plan .btn, .wa-float");
  items.forEach((el) => {
    el.addEventListener("mousemove", (e) => {
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left - r.width / 2;
      const y = e.clientY - r.top - r.height / 2;
      el.style.transform = `translate(${x * 0.18}px, ${y * 0.28}px)`;
    });
    el.addEventListener("mouseleave", () => {
      el.style.transform = "";
    });
  });
}

/* ---------- Ripple al hacer click en botones ---------- */
function setupRipple() {
  document.querySelectorAll(".btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const r = btn.getBoundingClientRect();
      const ripple = document.createElement("span");
      const size = Math.max(r.width, r.height);
      ripple.className = "ripple";
      ripple.style.width = ripple.style.height = `${size}px`;
      ripple.style.left = `${e.clientX - r.left - size / 2}px`;
      ripple.style.top = `${e.clientY - r.top - size / 2}px`;
      btn.appendChild(ripple);
      ripple.addEventListener("animationend", () => ripple.remove());
    });
  });
}

/* ---------- Tilt 3D en tarjetas de precios y "por qué NIA" ---------- */
function setupTilt() {
  if (!window.matchMedia("(pointer: fine)").matches) return;
  document.querySelectorAll(".plan, .why-card").forEach((card) => {
    card.addEventListener("mousemove", (e) => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      card.style.transform = `perspective(900px) rotateY(${x * 6}deg) rotateX(${-y * 6}deg) translateY(-4px)`;
    });
    card.addEventListener("mouseleave", () => {
      card.style.transform = "";
    });
  });
}

/* ---------- Parallax de los "glow" del hero según el cursor ---------- */
function setupParallaxGlow() {
  if (!window.matchMedia("(pointer: fine)").matches) return;
  const hero = document.querySelector(".hero");
  if (!hero) return;
  const glow1 = hero.querySelector(".glow-1");
  const glow2 = hero.querySelector(".glow-2");

  hero.addEventListener("mousemove", (e) => {
    const r = hero.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    if (glow1) glow1.style.transform = `translate(${x * 50}px, ${y * 50}px)`;
    if (glow2) glow2.style.transform = `translate(${x * -50}px, ${y * -50}px)`;
  });
  hero.addEventListener("mouseleave", () => {
    if (glow1) glow1.style.transform = "";
    if (glow2) glow2.style.transform = "";
  });
}

/* ---------- Miniaturas de portafolio que siguen el cursor ---------- */
function setupPortfolioThumbs() {
  document.querySelectorAll(".portfolio-row").forEach((row) => {
    const thumb = row.querySelector(".portfolio-thumb");
    if (!thumb) return;
    row.addEventListener("mousemove", (e) => {
      const r = row.getBoundingClientRect();
      const y = e.clientY - r.top;
      thumb.style.top = `${y}px`;
    });
  });
}

/* ---------- Ticker de texto (marquee) ---------- */
function buildTicker() {
  const items = [
    "Webs a medida", "Webpay & Flow", "SEO básico", "Entrega en 5–7 días",
    "Web 100% tuya", "Sin letra chica", "Ingeniería Informática", "Santiago, Chile",
  ];
  const track = document.getElementById("tickerTrack");
  if (!track) return;
  const loop = [...items, ...items, ...items];
  track.innerHTML = loop
    .map(t => `<span class="item">${t}<span class="bullet"></span></span>`)
    .join("");
}

/* ---------- Galería de imágenes (marquee) ---------- */
function buildGallery() {
  const GALLERY = [
    { src: "assets/editorial-1.jpg", tag: "Craft" },
    { src: "assets/editorial-2.jpg", tag: "Form" },
    { src: "assets/editorial-3.jpg", tag: "Color" },
    { src: "assets/editorial-4.jpg", tag: "Space" },
    { src: "assets/editorial-5.jpg", tag: "Texture" },
    { src: "assets/editorial-6.jpg", tag: "Voice" },
  ];
  const track = document.getElementById("galleryTrack");
  if (!track) return;
  const loop = [...GALLERY, ...GALLERY];
  track.innerHTML = loop
    .map(
      it => `
      <figure class="gallery-card">
        <img src="${it.src}" alt="${it.tag}" loading="lazy">
        <figcaption class="gallery-tag">${it.tag}</figcaption>
      </figure>`
    )
    .join("");
}

/* ---------- Menú móvil ---------- */
function setupMobileNav() {
  const toggle = document.getElementById("navToggle");
  const menu = document.getElementById("navMobile");
  if (!toggle || !menu) return;
  toggle.addEventListener("click", () => menu.classList.toggle("open"));
  menu.querySelectorAll("a").forEach(a =>
    a.addEventListener("click", () => menu.classList.remove("open"))
  );
}

/* ---------- Acordeón FAQ ---------- */
function setupFaq() {
  const list = document.getElementById("faqList");
  if (!list) return;
  list.querySelectorAll(".faq-item").forEach(item => {
    const btn = item.querySelector(".faq-q");
    btn.addEventListener("click", () => {
      const isOpen = item.classList.contains("open");
      list.querySelectorAll(".faq-item").forEach(i => i.classList.remove("open"));
      if (!isOpen) item.classList.add("open");
    });
  });
}

/* ---------- Reveal al hacer scroll (con stagger en las grillas) ---------- */
function setupReveal() {
  const targets = document.querySelectorAll(
    ".section-label, .h-huge, .card-cell, .service-cell, .plan, .process-cell, .why-card, .stats-num, .stats-cell, .portfolio-row, .founder-chip"
  );
  targets.forEach(t => t.classList.add("reveal"));

  // Retraso escalonado para los elementos que viven dentro de una grilla,
  // así aparecen uno tras otro en vez de todos a la vez.
  const groups = document.querySelectorAll(
    ".card-grid, .services-grid, .pricing-grid, .process-grid, .why-grid, .stats-grid"
  );
  groups.forEach(group => {
    Array.from(group.children).forEach((child, i) => {
      child.style.transitionDelay = `${Math.min(i, 6) * 80}ms`;
    });
  });

  if (!("IntersectionObserver" in window)) {
    targets.forEach(t => t.classList.add("in"));
    return;
  }

  const observer = new IntersectionObserver(
    entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.15 }
  );

  targets.forEach(t => observer.observe(t));
}
