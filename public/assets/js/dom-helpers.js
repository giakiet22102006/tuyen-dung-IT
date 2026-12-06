// public/assets/js/dom-helpers.js
// Shared DOM, CSRF, fetch, toast, and submit-guard utilities for public and admin layouts.

(function () {
  "use strict";

  /**
   * Shorthand for document.getElementById.
   * @param {string} id
   * @returns {HTMLElement | null}
   */
  window.$id = function (id) {
    return document.getElementById(id);
  };

  /**
   * Escape HTML special characters to prevent DOM XSS.
   * @param {unknown} str
   * @returns {string}
   */
  window.escapeHtml = function (str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  };
  window.itjEscapeHtml = window.escapeHtml;

  /**
   * Validate URL to allow only relative paths or http(s) URLs.
   * @param {unknown} rawUrl
   * @returns {string}
   */
  window.itjSafeHref = function (rawUrl) {
    if (!rawUrl || typeof rawUrl !== "string") return "#";
    const trimmed = rawUrl.trim();
    if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.startsWith("/\\")) {
      return trimmed;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.href;
      }
    } catch {
      // ignore invalid URL
    }
    return "#";
  };

  /**
   * Read CSRF token from meta tag or hidden form input.
   * @returns {string}
   */
  window.getCsrfToken = function () {
    const meta = document.querySelector('meta[name="csrf-token"]');
    if (meta && meta.getAttribute("content")) {
      return meta.getAttribute("content");
    }
    const input = document.querySelector('input[name="_csrf"]');
    if (input && input.value) {
      return input.value;
    }
    return "";
  };

  function buildFetchHeaders(options) {
    const method = (options.method || "GET").toUpperCase();
    const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
    const headers = Object.assign(
      {
        Accept: "application/json",
        "X-Requested-With": "XMLHttpRequest",
      },
      options.headers || {}
    );

    if (!isFormData && options.body !== undefined && !headers["Content-Type"] && !headers["content-type"]) {
      headers["Content-Type"] = "application/json";
    }

    if (method !== "GET" && method !== "HEAD" && !headers["x-csrf-token"] && !headers["X-CSRF-Token"]) {
      const csrf = window.getCsrfToken();
      if (csrf) {
        headers["x-csrf-token"] = csrf;
      }
    }
    return headers;
  }

  function createFetchError(res, isJson, data) {
    const fallbackMsg = isJson
      ? `Yêu cầu thất bại (HTTP ${res.status}).`
      : "Phản hồi từ máy chủ không hợp lệ.";
    const err = new Error((data && data.message) || fallbackMsg);
    err.status = res.status;
    err.redirected = res.redirected;
    err.isJson = isJson;
    err.data = data;
    return err;
  }

  /**
   * Fetch JSON safely: attaches CSRF token, checks res.ok and JSON content-type before parsing.
   * @param {string} url
   * @param {RequestInit} [options]
   * @returns {Promise<any>}
   */
  window.itjFetchJson = async function (url, options = {}) {
    const headers = buildFetchHeaders(options);
    const res = await fetch(url, {
      credentials: "same-origin",
      ...options,
      headers,
    });

    const contentType = res.headers.get("content-type") || "";
    const isJson = contentType.includes("application/json");
    let data = null;

    if (isJson) {
      try {
        data = await res.json();
      } catch {
        data = null;
      }
    }

    if (!res.ok || !isJson) {
      throw createFetchError(res, isJson, data);
    }

    return data;
  };

  /**
   * Shared toast notification popup for both public and admin layouts.
   * @param {string} message
   * @param {"success"|"info"|"warning"|"error"} [type]
   * @param {number} [duration]
   */
  window.showToast = function (message, type = "success", duration = 3500) {
    let container = document.getElementById("itj-toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "itj-toast-container";
      container.className =
        "fixed top-5 right-5 z-[99999] flex flex-col gap-2.5 pointer-events-none max-w-[calc(100vw-32px)] w-[360px]";
      document.body.appendChild(container);
    }

    const toast = document.createElement("div");
    toast.className =
      "pointer-events-auto flex items-start gap-3 p-3.5 sm:p-4 rounded-xl border shadow-xl backdrop-blur-md bg-white/95 text-slate-800 transition-all duration-300 transform translate-x-full opacity-0";

    let iconHtml = '<i class="fa-solid fa-circle-check text-emerald-500 text-[18px] shrink-0 mt-0.5"></i>';
    let borderClass = "border-emerald-200/90 shadow-emerald-500/10";

    if (type === "info") {
      iconHtml = '<i class="fa-solid fa-circle-info text-blue-500 text-[18px] shrink-0 mt-0.5"></i>';
      borderClass = "border-blue-200/90 shadow-blue-500/10";
    } else if (type === "warning") {
      iconHtml = '<i class="fa-solid fa-triangle-exclamation text-amber-500 text-[18px] shrink-0 mt-0.5"></i>';
      borderClass = "border-amber-200/90 shadow-amber-500/10";
    } else if (type === "error") {
      iconHtml = '<i class="fa-solid fa-circle-xmark text-rose-500 text-[18px] shrink-0 mt-0.5"></i>';
      borderClass = "border-rose-200/90 shadow-rose-500/10";
    }

    toast.className += ` ${borderClass}`;
    toast.innerHTML = `
      ${iconHtml}
      <div class="flex-1 text-[13.5px] sm:text-[14px] font-[500] leading-snug break-words">
        ${window.escapeHtml(message)}
      </div>
      <button type="button" class="text-gray-400 hover:text-gray-700 p-0.5 ml-1 cursor-pointer transition-colors" aria-label="Đóng">
        <i class="fa-solid fa-xmark text-[14px]"></i>
      </button>
    `;

    let timer = null;
    function dismiss() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      toast.classList.add("translate-x-full", "opacity-0");
      setTimeout(() => {
        if (toast.parentElement) toast.parentElement.removeChild(toast);
      }, 300);
    }

    const closeBtn = toast.querySelector("button");
    if (closeBtn) {
      closeBtn.addEventListener("click", dismiss);
    }

    container.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.remove("translate-x-full", "opacity-0");
      toast.classList.add("translate-x-0", "opacity-100");
    });

    timer = setTimeout(dismiss, duration);
    toast.addEventListener("mouseenter", () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    });
    toast.addEventListener("mouseleave", () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(dismiss, 1500);
    });
  };

  /**
   * Prevent duplicate concurrent submissions on a button or form element.
   * @param {HTMLElement | null} target
   * @param {() => Promise<any> | any} fn
   * @returns {Promise<any>}
   */
  window.withSubmitGuard = async function (target, fn) {
    if (typeof fn !== "function") return undefined;
    if (!target) return fn();
    if (target.dataset && target.dataset.submitting === "true") return undefined;

    if (target.dataset) target.dataset.submitting = "true";
    if ("disabled" in target) target.disabled = true;

    try {
      return await fn();
    } finally {
      if (target.dataset) delete target.dataset.submitting;
      if ("disabled" in target) target.disabled = false;
    }
  };
})();
