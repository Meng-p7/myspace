/* =========================================================
   Moon Portfolio — Interactions & Scroll-Driven Animation
   Requires js/data.js (I18N, currentLang) to be loaded first.

   Performance model: section geometry is measured once per
   layout change (width/orientation change / content swap / image load)
   and kept in M; viewport height is pinned to 100svh. Scroll frames
   only read window.scrollY and write
   cached, de-duplicated style values — no layout reads inside
   the animation frame, no writes for unchanged values.
========================================================= */

/* =========================================================
   SMALL HELPERS
========================================================= */
function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}
function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}
function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
function pad2(n) {
  return String(n).padStart(2, "0");
}

/* De-duplicated style writes: scrolling past a settled stage
   must not invalidate style/composite every frame. */
const styleCache = new WeakMap();
function w(el, prop, val) {
  if (!el) return;
  let c = styleCache.get(el);
  if (!c) { c = {}; styleCache.set(el, c); }
  if (c[prop] === val) return;
  c[prop] = val;
  el.style.setProperty(prop, val);
}
function cls(el, name, on) {
  if (el.classList.contains(name) !== on) el.classList.toggle(name, on);
}

/* =========================================================
   RENDER & COPY EMAIL
========================================================= */
const langToggleBtn = document.getElementById("langToggleBtn");
const homeTaglineEl = document.getElementById("homeTagline");
const homeIntroEl = document.getElementById("homeIntroText");
const workTitleEl = document.getElementById("workTitle");
const workIntroEl = document.getElementById("workIntro");
const copyEmailBtn = document.getElementById("copyEmailBtn");
const backToTopBtn = document.getElementById("backToTopBtn");

copyEmailBtn.addEventListener("click", () => {
  const email = "dreamxiang4413@gmail.com";
  const onSuccess = () => {
    copyEmailBtn.classList.add("copied");
    copyEmailBtn.textContent = I18N[currentLang].copiedBtn;
    setTimeout(() => {
      copyEmailBtn.classList.remove("copied");
      copyEmailBtn.textContent = I18N[currentLang].copyBtn;
    }, 1800);
  };

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(email).then(onSuccess).catch(() => {
      const ta = document.createElement("textarea");
      ta.value = email;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      onSuccess();
    });
  } else {
    const ta = document.createElement("textarea");
    ta.value = email;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    onSuccess();
  }
});

function renderWork(data) {
  const host = document.getElementById("workGroups");
  if (!host) return;
  const groups = data.workGroups || [];
  const projects = data.projects || [];

  host.innerHTML = groups
    .map((group) => {
      const items = projects.filter((p) => p.group === group.index);
      if (!items.length) return "";
      return `
      <section class="work-group">
        <div class="work-group-head">
          <span class="work-group-index">${group.index}</span>
          <h3 class="work-group-title">${group.title}</h3>
          <span class="work-group-count">${group.count}</span>
        </div>
        <div class="work-list">
          ${items
            .map(
              (p) => `
            <article class="work-entry">
              <span class="work-entry-num">· ${p.num}</span>
              <div class="work-entry-main">
                <h4 class="work-entry-title"><a href="${p.caseStudy || "#work"}">${p.title}</a></h4>
                <p class="work-entry-desc">${p.description}</p>
                <div class="work-entry-tags">
                  ${p.tags.map((t) => `<span class="work-tag">${t}</span>`).join("")}
                </div>
              </div>
              <div class="work-entry-side">
                <span class="work-entry-year">${p.year || ""}</span>
                ${
                  p.caseStudy
                    ? `<a class="work-entry-cta" href="${p.caseStudy}">Case study <span>→</span></a>`
                    : ""
                }
              </div>
            </article>`,
            )
            .join("")}
        </div>
      </section>`;
    })
    .join("");
}

/* =========================================================
   JOURNAL — a 3D pop-up book, loaded on demand

   The heavy part (React + three.js) is fetched the first time the reader
   reaches the journal, so the front page stays fast. Until it arrives, and
   if WebGL is not available at all, the same ten pages are readable as plain
   cards below.
========================================================= */
const journalMount = document.getElementById("journal3dMount");
const journalFallback = document.getElementById("journalFallback");
let journal3d = null;
let journal3dLoading = false;

const journalLabels = (lang) =>
  lang === "zh"
    ? {
        open: "打开日记本",
        close: "合上日记本",
        shut: "封面已经合上",
        hint: "点一下封面，翻开这本手账",
        prev: "上一个场景",
        next: "下一个场景",
        panelClose: "关闭",
        page: "页",
        loading: "正在画纸…",
        unsupported: "这台设备暂时无法显示 3D 内容，下面的日记依然可以读完。",
      }
    : {
        open: "Open the book",
        close: "Close the book",
        shut: "The cover is closed",
        hint: "Tap the cover to open this notebook",
        prev: "Previous scene",
        next: "Next scene",
        panelClose: "Close",
        page: "Page",
        loading: "Sharpening pencils…",
        unsupported:
          "This device cannot show the 3D book, but every page is still readable below.",
      };

function journalPages(lang) {
  return (I18N[lang] && I18N[lang].journalPages) || [];
}

/** The same ten pages as plain HTML: the fallback and the no-JS story. */
function renderJournalFallback(lang) {
  if (!journalFallback) return;
  const pages = journalPages(lang);
  journalFallback.innerHTML = pages
    .map(
      (p) => `
      <article class="journal-fallback-page">
        <div class="j-meta-row"><span>${p.kicker}</span><span>${p.kickerRight}</span></div>
        ${p.title ? `<h3 class="j-title">${p.title}</h3>` : ""}
        ${p.body ? `<p class="j-body">${p.body}</p>` : ""}
        ${p.quote ? `<div class="j-sticky-note">${p.quote}</div>` : ""}
        ${
          p.image
            ? `<figure class="j-polaroid">
                 <img src="assets/${p.image.src}.webp"
                      srcset="assets/${p.image.src}-sm.webp 560w, assets/${p.image.src}.webp 1000w"
                      sizes="(max-width: 820px) 76vw, 320px"
                      loading="lazy" decoding="async" alt="${p.image.alt}" />
                 <figcaption class="j-polaroid-cap">${p.image.caption}</figcaption>
               </figure>`
            : ""
        }
        ${p.handnote ? `<p class="j-handnote">${p.handnote}</p>` : ""}
        <div class="j-page-num">${pad2(p.pageNumber)}</div>
      </article>`,
    )
    .join("");
}

function ensureJournalStyles() {
  if (document.getElementById("journal3d-css")) return;
  const link = document.createElement("link");
  link.id = "journal3d-css";
  link.rel = "stylesheet";
  link.href = "journal3d/journal3d.css";
  document.head.appendChild(link);
}

function loadJournal3D() {
  if (journal3d || journal3dLoading || !journalMount) return;
  journal3dLoading = true;
  ensureJournalStyles();
  import("../journal3d/journal3d.js")
    .then((mod) => {
      journal3d = mod.mountJournal(journalMount, {
        locale: currentLang,
        assetBase: "assets/",
        labels: journalLabels(currentLang),
        pages: journalPages(currentLang),
      });
      if (journalFallback) journalFallback.style.display = "none";
      journal3dLoading = false;
    })
    .catch((err) => {
      console.warn("journal 3D could not start:", err);
      journal3dLoading = false;
      renderJournalFallback(currentLang);
    });
}

/** Language change: the 3D scene keeps running, only the words change. */
function updateJournalModule(lang) {
  if (journal3d) {
    journal3d.setLocale(lang, journalPages(lang));
  } else {
    renderJournalFallback(lang);
  }
}

// fetch the book a little before the reader gets there
if (journalMount && "IntersectionObserver" in window) {
  const io = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      loadJournal3D();
    },
    { rootMargin: "500px 0px" },
  );
  io.observe(journalMount);
} else {
  renderJournalFallback(currentLang);
}

/** The introduction is written as paragraphs, not as a list of fields. */
function renderHomeIntro(data) {
  if (!homeIntroEl) return;
  const paras = Array.isArray(data.homeIntro) ? data.homeIntro : [data.homeIntro];
  homeIntroEl.textContent = "";
  for (const text of paras) {
    const p = document.createElement("p");
    p.className = "home-intro-bio";
    p.textContent = text;
    homeIntroEl.appendChild(p);
  }
}

function applyLanguage(lang) {
  currentLang = lang;
  const data = I18N[lang];
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  // the same contract the case pages use: markup carries both versions,
  // the root attribute picks one (see the .lang-zh / .lang-en rules)
  document.documentElement.setAttribute("data-lang", lang);
  langToggleBtn.textContent = lang === "zh" ? "EN" : "中";
  renderHomeIntro(data);
  homeTaglineEl.textContent = data.homeTagline;
  workTitleEl.textContent = data.workTitle;
  workIntroEl.textContent = data.workIntro;
  copyEmailBtn.textContent = data.copyBtn;
  backToTopBtn.textContent = data.backToTop;

  renderWork(data);
  updateJournalModule(lang);
  refreshMetrics();
}

langToggleBtn.addEventListener("click", () => {
  applyLanguage(currentLang === "zh" ? "en" : "zh");
});

/* =========================================================
   HOME COLOR REVEAL — pointer spotlight on desktop, a slow
   drifting light + touch follow on phones (rAF, throttled).
========================================================= */
const homeLayer = document.getElementById("homeLayer");
const homeSpotlightImg = document.getElementById("homeSpotlightImg");
const isCoarsePointer = window.matchMedia("(pointer: coarse)").matches;
let spotTouch = null;
let spotRaf = 0;
let lastSpotWrite = 0;
/* The layer is sticky and full-viewport, so its box only changes when the
   viewport does. Reading it once per layout change keeps a layout read out
   of the pointer handler. */
let homeRect = { left: 0, top: 0, width: 1, height: 1 };

homeLayer.addEventListener("pointermove", (e) => {
  const x = ((e.clientX - homeRect.left) / homeRect.width) * 100;
  const y = ((e.clientY - homeRect.top) / homeRect.height) * 100;
  if (isCoarsePointer) {
    spotTouch = { x, y, until: performance.now() + 1600 };
  } else {
    homeSpotlightImg.style.setProperty("--mx", `${x.toFixed(2)}%`);
    homeSpotlightImg.style.setProperty("--my", `${y.toFixed(2)}%`);
  }
});

/* Pull-to-refresh is handled by `html { overscroll-behavior-y: none; }`.
   A non-passive touchmove listener on Home made WebKit wait for the main
   thread before every touch scroll, so this guard was removed entirely —
   including the passive touchstart that only fed it. */

function spotLoopAllowed() {
  return isCoarsePointer && !prefersReducedMotion && lastP.reveal < 0.5;
}
function spotTick(t) {
  spotRaf = 0;
  if (!spotLoopAllowed()) return;
  if (t - lastSpotWrite > 66) { // ~15fps: a slow light, not a repaint storm
    lastSpotWrite = t;
    let mx, my;
    if (spotTouch && t < spotTouch.until) {
      mx = spotTouch.x; my = spotTouch.y;
    } else {
      mx = 50 + 24 * Math.sin(t * 0.00021);
      my = 56 + 16 * Math.sin(t * 0.00013 + 1.7);
    }
    homeSpotlightImg.style.setProperty("--mx", `${mx.toFixed(2)}%`);
    homeSpotlightImg.style.setProperty("--my", `${my.toFixed(2)}%`);
  }
  spotRaf = requestAnimationFrame(spotTick);
}
function ensureSpotLoop() {
  if (spotLoopAllowed() && !spotRaf) spotRaf = requestAnimationFrame(spotTick);
}

/* =========================================================
   NAVIGATION & SMOOTH ANCHOR SCROLLING
   Anchors land on the moment of the scroll timeline where the
   section is actually readable, not on a raw pixel marker.
========================================================= */
const siteNav = document.getElementById("siteNav");
const navLinks = document.getElementById("navLinks");
const navToggle = document.getElementById("navToggle");
const navItems = Array.from(document.querySelectorAll(".nav-link"));

navToggle.addEventListener("click", () => {
  const isOpen = navLinks.classList.toggle("open");
  navToggle.setAttribute("aria-expanded", String(isOpen));
});

function sectionScrollTarget(key) {
  // land on the heading, clear of the fixed navigation bar
  if (key === "work") return Math.max(0, M.workTitleTop - 104);
  if (key === "journal") return M.journalTop;
  if (key === "contact") return Math.max(0, M.endingTop - 8);
  return 0;
}

navItems.forEach(link => {
  link.addEventListener("click", (e) => {
    const targetId = link.getAttribute("data-target");
    e.preventDefault();
    navLinks.classList.remove("open");
    navToggle.setAttribute("aria-expanded", "false");
    window.scrollTo({ top: sectionScrollTarget(targetId), behavior: "smooth" });
  });
});

document.getElementById("scrollToWorkBtn").addEventListener("click", () => {
  window.scrollTo({ top: sectionScrollTarget("work"), behavior: "smooth" });
});

backToTopBtn.addEventListener("click", (e) => {
  e.preventDefault();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

/* =========================================================
   SCROLL-DRIVEN ANIMATIONS & 3D TRANSITIONS
========================================================= */
const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const homeRunway = document.getElementById("homeRunway");
const paperCurlLip = document.getElementById("paperCurlLip");
const paperCastShadow = document.getElementById("paperCastShadow");
const paperSketchDecor = document.getElementById("paperSketchDecor");
const paperFiberLayer = document.querySelector(".paper-fiber-layer");

const workSection = document.getElementById("work");
const workHandover = document.getElementById("workHandover");
const handoverWmTop = document.getElementById("handoverWmTop");
const handoverWmBottom = document.getElementById("handoverWmBottom");
const handoverCenter = document.getElementById("handoverCenter");
const handoverPolaroid = document.getElementById("handoverPolaroid");
const handoverNote = document.getElementById("handoverNote");

const journalStage = document.getElementById("journalStage");
const endingSection = document.getElementById("ending");

/* ---- cached geometry: measured on layout changes only ---- */
const M = {
  vw: 0, vh: 0, runway: 0,
  workTop: 0, workTitleTop: 0,
  handoverTop: 0, handoverSc: 1,
  journalTop: 0,
  endingTop: 0, endingH: 1
};
const lastP = { reveal: -1, handover: -1 };
let lastSy = -1;
let lastTheme = "";
let lastActive = "";

function pageTop(el) {
  let t = 0;
  while (el) { t += el.offsetTop; el = el.offsetParent; }
  return t;
}

/* Paper fiber: the SVG turbulence filter is gorgeous on desktop but
   re-rasterises under scroll on phones. Bake an equivalent warm speckle
   tile once into a canvas and repeat it — same look, zero filter cost. */
let fiberTile = null;
function makeFiberTile() {
  const c = document.createElement("canvas");
  c.width = c.height = 120;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#f6f3eb";
  ctx.fillRect(0, 0, 120, 120);
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 120, y = Math.random() * 120;
    const dark = Math.random() < 0.55;
    const a = 0.028 + Math.random() * 0.05;
    ctx.fillStyle = dark ? `rgba(122,110,88,${a})` : `rgba(255,255,250,${a * 1.2})`;
    ctx.fillRect(x, y, Math.random() < 0.2 ? 2 : 1, 1);
  }
  for (let i = 0; i < 26; i++) {
    ctx.strokeStyle = `rgba(140,128,104,${0.03 + Math.random() * 0.04})`;
    ctx.lineWidth = 0.6;
    const x = Math.random() * 120, y = Math.random() * 120;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 14, y + (Math.random() - 0.5) * 5);
    ctx.stroke();
  }
  return c.toDataURL("image/png");
}
function applyFiberMode() {
  // A phone in landscape is wider than 820px, so width alone would switch
  // the SVG turbulence filter back on precisely when rotation is expensive.
  // Coarse-pointer devices stay on the baked canvas tile in any orientation.
  const mobile = M.vw <= 820 || isCoarsePointer;
  if (mobile) {
    if (paperFiberLayer.dataset.mode !== "tile") {
      if (!fiberTile) fiberTile = makeFiberTile();
      paperFiberLayer.dataset.mode = "tile";
      paperFiberLayer.style.filter = "none";
      // multiply, like the SVG version: the grain darkens the paper instead
      // of covering it with a flat sheet
      paperFiberLayer.style.mixBlendMode = "multiply";
      paperFiberLayer.style.backgroundImage = `url(${fiberTile})`;
      paperFiberLayer.style.backgroundSize = "120px 120px";
      paperFiberLayer.style.opacity = "0.6";
    }
  } else if (paperFiberLayer.dataset.mode !== "svg") {
    paperFiberLayer.dataset.mode = "svg";
    paperFiberLayer.style.filter = "";
    paperFiberLayer.style.mixBlendMode = "";
    paperFiberLayer.style.backgroundImage = "";
    paperFiberLayer.style.backgroundSize = "";
    paperFiberLayer.style.opacity = "";
  }
}

/* ---- a viewport height that does not move under your fingers ----------
   iOS Safari expands/collapses its toolbar mid-swipe. window.innerHeight
   (and 100dvh) follow that animation, so rewriting M.vh from it made every
   scroll progress jump. 100svh is the smallest viewport: a fixed number
   until the width/orientation actually changes. The CSS now uses the same
   unit for every section height, so layout and JS geometry agree. */
const vhProbe = document.createElement("div");
vhProbe.setAttribute("aria-hidden", "true");
vhProbe.style.cssText =
  "position:absolute;top:0;left:0;width:0;height:100vh;height:100svh;visibility:hidden;pointer-events:none;";
document.documentElement.appendChild(vhProbe);

function stableViewportHeight() {
  const h = vhProbe.getBoundingClientRect().height;
  return Math.round(h) || window.innerHeight;
}

/* width of the last real layout change; iOS toolbar resizes are height-only */
let lastMetricsWidth = window.innerWidth;
let metricsRaf = 0;
function scheduleMetricsRefresh() {
  if (metricsRaf) return;
  metricsRaf = requestAnimationFrame(() => {
    metricsRaf = 0;
    refreshMetrics();
  });
}

function refreshMetrics() {
  const next = {
    vw: window.innerWidth,
    vh: stableViewportHeight(),
    runway: homeRunway.offsetHeight,
    workTop: pageTop(workSection),
    workTitleTop: pageTop(workTitleEl),
    handoverTop: pageTop(workHandover),
    handoverSc: 0,
    journalTop: pageTop(journalStage),
    endingTop: pageTop(endingSection),
    endingH: endingSection.offsetHeight || 1,
  };
  next.handoverSc = Math.max(1, workHandover.offsetHeight - next.vh);

  // ResizeObserver and iOS toolbar animations fire for height changes that
  // do not move a single section. Bail out before touching lastP/lastSy:
  // resetting them restarts every scroll animation and reads as flicker.
  if (
    next.vw === M.vw && next.vh === M.vh &&
    next.runway === M.runway &&
    next.workTop === M.workTop && next.workTitleTop === M.workTitleTop &&
    next.handoverTop === M.handoverTop && next.handoverSc === M.handoverSc &&
    next.journalTop === M.journalTop &&
    next.endingTop === M.endingTop && next.endingH === M.endingH
  ) return;

  Object.assign(M, next);
  applyFiberMode();
  const r = homeLayer.getBoundingClientRect();
  homeRect = { left: r.left, top: r.top, width: r.width || 1, height: r.height || 1 };
  lastP.reveal = lastP.handover = -1;
  lastSy = -1;

  updateScrollAnimations(window.scrollY);
}

/* ---- the one scroll frame: reads scrollY, writes cached values ---- */
function updateScrollAnimations(sy) {
  const vh = M.vh, vw = M.vw;

  // cover = how far the sheet has physically entered the viewport. The sheet
  // is a normal-flow element, so it rises 1:1 with scroll once the runway is
  // passed; every flourish is driven by this same number to stay glued to
  // the paper edge. Desktop runway is 0, phone adds extra scroll before it.
  const cover = clamp((sy - M.runway) / Math.max(1, vh), 0, 1);

  if (!prefersReducedMotion) {
    // --- 1. HOME -> THE RISING SHEET ---
    if (Math.abs(sy - lastSy) > 0.3) {
      lastSy = sy;
      lastP.reveal = cover;

      // Home starts easing back during the phone runway, so the first scroll
      // already has feedback even though the sheet has not entered yet.
      const homeProgress = clamp(sy / Math.max(1, vh + M.runway), 0, 1);
      const easedRise = easeOutCubic(homeProgress);
      w(homeLayer, "transform", `scale(${(1 - easedRise * 0.035).toFixed(4)})`);

      const curlIntensity = Math.sin(cover * Math.PI);
      w(paperCurlLip, "transform", `perspective(900px) rotateX(${(-38 * curlIntensity).toFixed(2)}deg) scaleY(${(0.65 + 0.55 * curlIntensity).toFixed(3)})`);
      w(paperCurlLip, "opacity", cover > 0.01 && cover < 0.99 ? "1" : "0");

      w(paperCastShadow, "opacity", clamp(curlIntensity * 1.15, 0, 1).toFixed(3));
      w(paperCastShadow, "transform", `scaleY(${(0.8 + curlIntensity * 0.5).toFixed(3)})`);

      // pencil decor fades in while the sheet covers Home (0.16..0.38)
      const fadeInPaper = easeOutCubic(clamp((cover - 0.16) / 0.22, 0, 1));
      w(paperSketchDecor, "opacity", (0.48 * fadeInPaper).toFixed(3));
      ensureSpotLoop();
    }
  }

  // --- 3. THE HANDOVER: parallax chapter + workbench artifacts ---
  if (!prefersReducedMotion) {
    const hp = clamp((sy - M.handoverTop) / M.handoverSc, 0, 1);
    if (Math.abs(hp - lastP.handover) > 0.0004) {
      lastP.handover = hp;

      const shift = (hp - 0.5) * 200;
      w(handoverWmTop, "transform", `translate3d(${(-shift).toFixed(1)}px, 0, 0)`);
      w(handoverWmBottom, "transform", `translate3d(${shift.toFixed(1)}px, 0, 0)`);

      const vis = easeOutCubic(clamp(hp / 0.35, 0, 1));
      w(handoverCenter, "opacity", vis.toFixed(3));
      w(handoverCenter, "transform", `translate3d(0, ${((1 - vis) * 32).toFixed(1)}px, 0)`);

      const floatP = clamp((hp - 0.12) / 0.72, 0, 1);
      w(handoverPolaroid, "transform", `translate3d(0, ${((1 - floatP) * 42).toFixed(1)}px, 0) rotate(${(-6 + floatP * 3).toFixed(2)}deg)`);
      w(handoverNote, "transform", `translate3d(0, ${((1 - floatP) * 60).toFixed(1)}px, 0) rotate(${(5 - floatP * 3).toFixed(2)}deg)`);
    }
  }

  // --- 4. ADAPTIVE NAV THEME & ACTIVE LINK (cached tops, no rect reads) ---
  let theme;
  if (M.endingTop - sy <= 90) theme = "on-night";
  else if (cover >= 0.44 || M.workTop - sy <= 90) theme = "on-paper";
  else theme = "on-home";
  if (theme !== lastTheme) {
    lastTheme = theme;
    siteNav.classList.remove("on-home", "on-paper", "on-night");
    siteNav.classList.add(theme);
  }

  let activeKey = "home";
  if (M.endingTop - sy <= vh * 0.45) activeKey = "contact";
  else if (M.journalTop - sy <= vh * 0.45) activeKey = "journal";
  else if (M.workTop - sy <= vh * 0.45 || cover >= 0.55) activeKey = "work";
  if (activeKey !== lastActive) {
    lastActive = activeKey;
    navItems.forEach(item => {
      cls(item, "active", item.getAttribute("data-target") === activeKey);
    });
  }
}

let rafPending = false;
window.addEventListener("scroll", () => {
  if (!rafPending) {
    rafPending = true;
    requestAnimationFrame(() => {
      updateScrollAnimations(window.scrollY);
      rafPending = false;
    });
  }
}, { passive: true });
/* A height-only resize on iOS is just the address bar collapsing/expanding:
   the stable svh height is unchanged, so re-measuring mid-swipe would only
   shift section offsets and restart every scroll animation. Ignore those;
   refresh on real width/orientation changes and on desktop window resizes
   (where svh itself actually changes). */
function onViewportResize() {
  const vw = window.innerWidth;
  if (vw === lastMetricsWidth && stableViewportHeight() === M.vh) return;
  lastMetricsWidth = vw;
  scheduleMetricsRefresh();
}
window.addEventListener("resize", onViewportResize);
/* iOS reports stale innerWidth/innerHeight during the rotation animation.
   Wait for the new landscape dimensions to settle before measuring; the
   resize handler covers browsers that skip orientationchange entirely. */
let orientationTimer = 0;
window.addEventListener("orientationchange", () => {
  clearTimeout(orientationTimer);
  orientationTimer = setTimeout(() => {
    lastMetricsWidth = window.innerWidth;
    scheduleMetricsRefresh();
  }, 120);
});

/* =========================================================
   ENDING SUBTLE MOUSE PARALLAX
   The plate follows the pointer through a short rAF lerp instead of a CSS
   transition: a transition restarted on every pointermove trails the cursor
   and never settles, and the old handler also left the plate parked at the
   last offset when the pointer left the section.
========================================================= */
const endingBg = document.getElementById("endingBg");
const endTarget = { x: 0, y: 0 };
const endCurrent = { x: 0, y: 0 };
let endRaf = 0;

function endTick() {
  endRaf = 0;
  const k = 0.16;
  endCurrent.x += (endTarget.x - endCurrent.x) * k;
  endCurrent.y += (endTarget.y - endCurrent.y) * k;
  const settled =
    Math.abs(endTarget.x - endCurrent.x) < 0.05 &&
    Math.abs(endTarget.y - endCurrent.y) < 0.05;
  if (settled) { endCurrent.x = endTarget.x; endCurrent.y = endTarget.y; }
  endingBg.style.transform =
    `translate3d(${endCurrent.x.toFixed(1)}px, ${endCurrent.y.toFixed(1)}px, 0)`;
  if (!settled) endRaf = requestAnimationFrame(endTick);
}

endingSection.addEventListener("pointermove", (e) => {
  if (prefersReducedMotion) return;
  // geometry comes from the cached metrics, so no rect read per event
  const top = M.endingTop - window.scrollY;
  const nx = e.clientX / M.vw - 0.5;
  const ny = (e.clientY - top) / M.endingH - 0.5;
  endTarget.x = -nx * 14;
  endTarget.y = -ny * 10;
  if (!endRaf) endRaf = requestAnimationFrame(endTick);
});

endingSection.addEventListener("pointerleave", () => {
  endTarget.x = 0;
  endTarget.y = 0;
  if (!endRaf) endRaf = requestAnimationFrame(endTick);
});

/* =========================================================
   JOURNAL IMAGE PREWARM
   The five journal photos are the entire emotional payload of the flipbook,
   but they lived behind loading="lazy" and only started downloading on the
   exact page turn — hence a 1-2s blank before the page rendered. Warm every
   page image into cache during idle time, after the first paint, so any leaf
   is instantly ready whichever direction the reader flips.
========================================================= */
const journalImageUrls = [
  ...new Set(
    Object.values(I18N).flatMap((d) =>
      (d.journalPages || [])
        .map((p) => (p.image ? `assets/${p.image.src}.webp` : null))
        .filter(Boolean),
    ),
  ),
];
function prewarmJournalImages() {
  journalImageUrls.forEach(src => {
    const im = new Image();
    im.decoding = "async";
    im.src = src;
  });
}
function schedulePrewarm() {
  if ("requestIdleCallback" in window) {
    requestIdleCallback(prewarmJournalImages, { timeout: 2500 });
  } else {
    setTimeout(prewarmJournalImages, 1200);
  }
}

/* =========================================================
   BOOT
========================================================= */
applyLanguage("zh");
window.addEventListener("load", () => { scheduleMetricsRefresh(); schedulePrewarm(); });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleMetricsRefresh);
if ("ResizeObserver" in window) {
  new ResizeObserver(scheduleMetricsRefresh).observe(document.body);
}