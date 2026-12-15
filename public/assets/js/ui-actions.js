/**
 * CSP-compliant UI event delegation (replaces inline onclick/onsubmit/onchange/onerror handlers).
 * Works across both public/candidate/employer pages (default.pug) and admin panel (admin.pug).
 */
(function () {
  "use strict";

  function handleConfirmClick(e) {
    const confirmBtn = e.target.closest("button[data-confirm], a[data-confirm]");
    if (!confirmBtn) return false;
    const msg = confirmBtn.getAttribute("data-confirm");
    if (msg && !window.confirm(msg)) {
      e.preventDefault();
      e.stopPropagation();
      return true;
    }
    return false;
  }

  function handleModalToggle(trigger, isOpen) {
    const attr = isOpen ? "data-modal-open" : "data-modal-close";
    const targetId = trigger.getAttribute(attr);
    const modalEl = targetId ? document.getElementById(targetId) : null;
    if (!modalEl) return;

    modalEl.classList.toggle("hidden", !isOpen);
    if (trigger.hasAttribute("data-modal-flex") || modalEl.hasAttribute("data-modal-flex")) {
      modalEl.classList.toggle("flex", isOpen);
    }
  }

  function handleDisableOnSubmit(e, form) {
    if (form.dataset.submitting === "true") {
      e.preventDefault();
      return;
    }
    form.dataset.submitting = "true";

    const submitter = e.submitter;
    if (submitter && submitter.name) {
      let hidden = form.querySelector('input[type="hidden"][data-submitter-mirror="true"]');
      if (!hidden) {
        hidden = document.createElement("input");
        hidden.type = "hidden";
        hidden.setAttribute("data-submitter-mirror", "true");
        form.appendChild(hidden);
      }
      hidden.name = submitter.name;
      hidden.value = submitter.value || "";
    }

    const submitButtons = form.querySelectorAll('button[type="submit"], input[type="submit"]');
    window.setTimeout(() => {
      submitButtons.forEach((btn) => {
        btn.disabled = true;
        btn.classList.add("opacity-60", "cursor-not-allowed");
      });
    }, 0);
  }

  // 1. Click delegation: confirm buttons, modal open/close, named actions
  document.addEventListener("click", (e) => {
    if (handleConfirmClick(e)) return;

    const openTrigger = e.target.closest("[data-modal-open]");
    if (openTrigger) {
      handleModalToggle(openTrigger, true);
      return;
    }

    const closeTrigger = e.target.closest("[data-modal-close]");
    if (closeTrigger) {
      handleModalToggle(closeTrigger, false);
      return;
    }

    const actionTrigger = e.target.closest("[data-action]");
    if (actionTrigger) {
      const action = actionTrigger.getAttribute("data-action");
      if (action === "open-ai-market-insights" && typeof window.openAiMarketInsights === "function") {
        window.openAiMarketInsights();
      }
    }
  });

  // 2. Submit delegation: form confirm & double-submit prevention
  document.addEventListener("submit", (e) => {
    const form = e.target;
    if (!form || form.tagName !== "FORM") return;

    const confirmMsg = form.getAttribute("data-confirm");
    if (confirmMsg && !window.confirm(confirmMsg)) {
      e.preventDefault();
      return;
    }

    if (e.defaultPrevented) return;
    if (!form.hasAttribute("data-disable-on-submit")) return;
    handleDisableOnSubmit(e, form);
  });

  // 3. Change delegation: auto-submit selects & select-all checkboxes
  document.addEventListener("change", (e) => {
    const target = e.target;
    if (!target || !target.matches) return;
    if (target.matches("select[data-auto-submit]") && target.form) {
      target.form.submit();
      return;
    }
    if (target.matches('input[type="checkbox"][data-select-all-target]')) {
      const selector = target.getAttribute("data-select-all-target");
      if (selector) {
        document.querySelectorAll(selector).forEach((cb) => {
          cb.checked = target.checked;
        });
      }
    }
  });

  // 4. Canonical URL history.replaceState on auth/OTP pages (CSP-safe replacement for inline scripts)
  function applyReplaceStateUrl() {
    const el = document.querySelector("[data-replace-state-url]");
    if (el && el.dataset.replaceStateUrl && window.history && window.history.replaceState) {
      window.history.replaceState(null, "", el.dataset.replaceStateUrl);
    }
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", applyReplaceStateUrl);
  } else {
    applyReplaceStateUrl();
  }

  // 5. Image error delegation (capture phase because error events do not bubble)
  document.addEventListener(
    "error",
    (e) => {
      const img = e.target;
      if (img && img.tagName === "IMG" && img.hasAttribute("data-hide-parent-on-error") && img.parentElement) {
        img.parentElement.style.display = "none";
      }
    },
    true
  );
})();
