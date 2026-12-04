/**
 * CSP-compliant UI event delegation (replaces inline onclick/onsubmit/onchange/onerror handlers).
 * Works across both public/candidate/employer pages (default.pug) and admin panel (admin.pug).
 */
(function () {
  "use strict";

  // 1. Click delegation: confirm buttons, modal open/close, named actions
  document.addEventListener("click", function (e) {
    var confirmBtn = e.target.closest("button[data-confirm], a[data-confirm]");
    if (confirmBtn) {
      var msg = confirmBtn.getAttribute("data-confirm");
      if (msg && !window.confirm(msg)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
    }

    var openTrigger = e.target.closest("[data-modal-open]");
    if (openTrigger) {
      var openId = openTrigger.getAttribute("data-modal-open");
      var openEl = openId ? document.getElementById(openId) : null;
      if (openEl) {
        openEl.classList.remove("hidden");
        if (openTrigger.hasAttribute("data-modal-flex")) {
          openEl.classList.add("flex");
        }
      }
      return;
    }

    var closeTrigger = e.target.closest("[data-modal-close]");
    if (closeTrigger) {
      var closeId = closeTrigger.getAttribute("data-modal-close");
      var closeEl = closeId ? document.getElementById(closeId) : null;
      if (closeEl) {
        closeEl.classList.add("hidden");
        if (closeTrigger.hasAttribute("data-modal-flex")) {
          closeEl.classList.remove("flex");
        }
      }
      return;
    }

    var actionTrigger = e.target.closest("[data-action]");
    if (actionTrigger) {
      var action = actionTrigger.getAttribute("data-action");
      if (action === "open-ai-market-insights" && typeof window.openAiMarketInsights === "function") {
        window.openAiMarketInsights();
      }
    }
  });

  // 2. Submit delegation: form confirm & double-submit prevention
  document.addEventListener("submit", function (e) {
    var form = e.target;
    if (!form || form.tagName !== "FORM") return;

    var confirmMsg = form.getAttribute("data-confirm");
    if (confirmMsg && !window.confirm(confirmMsg)) {
      e.preventDefault();
      return;
    }

    if (form.hasAttribute("data-disable-on-submit")) {
      var btn = form.querySelector('button[type="submit"]');
      if (btn) {
        if (btn.disabled) {
          e.preventDefault();
          return;
        }
        btn.disabled = true;
        btn.classList.add("opacity-60", "cursor-not-allowed");
      }
    }
  });

  // 3. Change delegation: auto-submit selects
  document.addEventListener("change", function (e) {
    var target = e.target;
    if (target && target.matches && target.matches("select[data-auto-submit]")) {
      if (target.form) {
        target.form.submit();
      }
    }
  });

  // 4. Image error delegation (capture phase because error events do not bubble)
  document.addEventListener(
    "error",
    function (e) {
      var img = e.target;
      if (img && img.tagName === "IMG" && img.hasAttribute("data-hide-parent-on-error")) {
        if (img.parentElement) {
          img.parentElement.style.display = "none";
        }
      }
    },
    true
  );
})();
