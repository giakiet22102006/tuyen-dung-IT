// public/assets/js/pwa-navigation.js
// 1) Registers the lightweight PWA Service Worker after window load (zero LCP impact).
// 2) Runs a GPU-composited Top Navigation Progress Bar for MPA navigations (bfcache-safe).

(function () {
  "use strict";

  const SHOW_DELAY_MS = 80;
  const AUTO_TIMEOUT_MS = 12000;
  const TRICKLE_INTERVAL_MS = 350;
  const SPLASH_DURATION_MS = 2250;
  const SPLASH_EXIT_MS = 420;
  const SPLASH_SESSION_KEY = "itj_pwa_splashed";

  function markSplashShown() {
    try {
      window.sessionStorage.setItem(SPLASH_SESSION_KEY, "1");
      return true;
    } catch (_err) {
      return false;
    }
  }

  function afterFirstPaint(callback) {
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(callback);
      });
      return;
    }
    setTimeout(callback, 32);
  }

  function initStandaloneSplash() {
    const root = document.documentElement;
    if (!root.classList.contains("itj-pwa-splash-active")) return;

    const splashEl = document.getElementById("itj-pwa-splash");
    markSplashShown();

    if (!splashEl) {
      root.classList.remove("itj-pwa-splash-active");
      return;
    }

    let dismissed = false;
    let autoTimer = null;

    function cleanup() {
      root.classList.remove("itj-pwa-splash-active");
      splashEl.classList.remove("is-leaving");
    }

    function dismiss() {
      if (dismissed) return;
      dismissed = true;
      clearTimeout(autoTimer);
      splashEl.classList.add("is-leaving");
      setTimeout(cleanup, SPLASH_EXIT_MS);
    }

    // Start countdown after the first composited frame so OS native splash never eats into the choreography
    afterFirstPaint(() => {
      if (!dismissed) {
        autoTimer = setTimeout(dismiss, SPLASH_DURATION_MS);
      }
    });
    splashEl.addEventListener("click", dismiss, { once: true });
    splashEl.addEventListener("touchstart", dismiss, { once: true, passive: true });
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) cleanup();
    });
  }

  function canRegisterServiceWorker() {
    if (!("serviceWorker" in navigator)) return false;
    const { protocol, hostname } = window.location;
    return protocol === "https:" || hostname === "localhost" || hostname === "127.0.0.1";
  }

  function initServiceWorker() {
    if (!canRegisterServiceWorker()) return;
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((err) => {
        window.__itjSwRegisterError = err && err.message ? err.message : "sw_register_failed";
      });
    });
  }

  function createProgressController() {
    let barEl = null;
    let showTimer = null;
    let trickleTimer = null;
    let safetyTimer = null;
    let hideTimer = null;
    let progress = 0;

    function ensureBar() {
      if (barEl && barEl.isConnected) return barEl;
      barEl = document.getElementById("itj-nav-progress");
      if (!barEl && document.body) {
        barEl = document.createElement("div");
        barEl.id = "itj-nav-progress";
        barEl.setAttribute("role", "progressbar");
        barEl.setAttribute("aria-hidden", "true");
        document.body.appendChild(barEl);
      }
      return barEl;
    }

    function clearTimers() {
      clearTimeout(showTimer);
      clearInterval(trickleTimer);
      clearTimeout(safetyTimer);
      clearTimeout(hideTimer);
      showTimer = null;
      trickleTimer = null;
      safetyTimer = null;
      hideTimer = null;
    }

    function renderScale(value) {
      const el = ensureBar();
      if (!el) return;
      progress = Math.max(0, Math.min(1, value));
      el.style.transform = `scaleX(${progress})`;
    }

    function resetImmediate() {
      clearTimers();
      progress = 0;
      if (!barEl) return;
      barEl.classList.remove("is-active", "is-done");
      barEl.style.transform = "scaleX(0)";
    }

    function finish() {
      clearTimers();
      const el = ensureBar();
      if (!el || !el.classList.contains("is-active")) {
        resetImmediate();
        return;
      }
      renderScale(1);
      el.classList.remove("is-active");
      el.classList.add("is-done");
      hideTimer = setTimeout(resetImmediate, 340);
    }

    function start() {
      clearTimers();
      const el = ensureBar();
      if (!el) return;

      // Delay slightly so instant local/cached transitions never flicker the bar
      showTimer = setTimeout(() => {
        el.classList.remove("is-done");
        renderScale(0.18);
        el.classList.add("is-active");

        trickleTimer = setInterval(() => {
          const remaining = 0.92 - progress;
          if (remaining <= 0.01) return;
          renderScale(progress + Math.max(0.02, remaining * 0.28));
        }, TRICKLE_INTERVAL_MS);

        // Safety fallback in case navigation is aborted or triggers a file download
        safetyTimer = setTimeout(finish, AUTO_TIMEOUT_MS);
      }, SHOW_DELAY_MS);
    }

    return { start, finish, reset: resetImmediate };
  }

  const IGNORED_HREF_PREFIXES = ["#", "javascript:", "mailto:", "tel:"];

  function isPlainLeftClick(event) {
    return (
      !event.defaultPrevented &&
      event.button === 0 &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.shiftKey &&
      !event.altKey
    );
  }

  function parseSameOriginNavigationUrl(anchor) {
    const href = anchor.getAttribute("href");
    if (!href || IGNORED_HREF_PREFIXES.some((prefix) => href.startsWith(prefix))) {
      return null;
    }

    try {
      const url = new URL(anchor.href, window.location.href);
      return url.origin === window.location.origin ? url : null;
    } catch (_err) {
      return null;
    }
  }

  function isNavigableAnchor(anchor, event) {
    if (!anchor || !isPlainLeftClick(event)) return false;
    if (anchor.hasAttribute("download") || anchor.hasAttribute("data-no-progress")) return false;

    const target = anchor.getAttribute("target");
    if (target && target !== "_self") return false;

    const url = parseSameOriginNavigationUrl(anchor);
    if (!url || url.pathname.endsWith("/pdf")) return false;

    return url.pathname !== window.location.pathname || url.search !== window.location.search;
  }

  function initNavigationProgress() {
    const controller = createProgressController();
    window.itjNavProgress = controller;

    document.addEventListener("click", (event) => {
      const anchor = event.target && event.target.closest ? event.target.closest("a[href]") : null;
      if (isNavigableAnchor(anchor, event)) {
        controller.start();
      }
    });

    document.addEventListener("submit", (event) => {
      const form = event.target;
      if (!form || event.defaultPrevented || form.hasAttribute("data-no-progress")) return;
      const target = form.getAttribute("target");
      if (target && target !== "_self") return;
      controller.start();
    });

    // Reset cleanly when restored from bfcache (Back/Forward) or returning to tab
    window.addEventListener("pageshow", () => {
      controller.reset();
    });
    window.addEventListener("pagehide", () => {
      controller.reset();
    });
  }

  initStandaloneSplash();
  initServiceWorker();
  initNavigationProgress();
})();
