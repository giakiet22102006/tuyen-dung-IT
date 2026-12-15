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
   * Format byte count into human-readable B / KB / MB string.
   * @param {number} bytes
   * @returns {string}
   */
  window.itjFormatFileSize = function (bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  };

  function validatePdfFile(file, inputEl) {
    if (!file) return false;
    const toast = (msg, type) => {
      if (typeof window.showToast === "function") window.showToast(msg, type);
    };
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      toast("Hệ thống chỉ chấp nhận file CV ở định dạng PDF.", "warning");
      if (inputEl) inputEl.value = "";
      return false;
    }
    const rawMax = Number(document.body && document.body.dataset ? document.body.dataset.cvMaxMb : 0);
    const maxMb = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : 4;
    if (file.size > maxMb * 1024 * 1024) {
      toast(`Kích thước file PDF không được vượt quá ${maxMb}MB.`, "error");
      if (inputEl) inputEl.value = "";
      return false;
    }
    return true;
  }

  /**
   * Shared PDF dropzone binder (used by Quick-Apply modal and AI CV Match modal).
   * @param {{ dropzoneId: string, inputId: string, promptId: string, previewId: string, fileNameId: string, fileSizeId: string, dragClasses?: string[] }} opts
   */
  window.itjBindPdfDropzone = function (opts) {
    const dropzone = window.$id(opts.dropzoneId);
    const inputEl = window.$id(opts.inputId);
    const promptEl = window.$id(opts.promptId);
    const previewEl = window.$id(opts.previewId);
    const nameEl = window.$id(opts.fileNameId);
    const sizeEl = window.$id(opts.fileSizeId);
    const dragClasses = opts.dragClasses || ["border-[#0088FF]", "bg-blue-50/50"];

    function handleFile(file) {
      if (!validatePdfFile(file, inputEl)) return;
      if (promptEl) promptEl.classList.add("hidden");
      if (previewEl) previewEl.classList.remove("hidden");
      if (nameEl) nameEl.textContent = file.name;
      if (sizeEl) sizeEl.textContent = window.itjFormatFileSize(file.size);
    }

    if (inputEl) {
      inputEl.addEventListener("change", (e) => {
        if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]);
      });
    }
    if (!dropzone) return;

    ["dragenter", "dragover"].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.add(...dragClasses);
      });
    });
    ["dragleave", "drop"].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove(...dragClasses);
      });
    });
    dropzone.addEventListener("drop", (e) => {
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!file) return;
      if (inputEl) inputEl.files = e.dataTransfer.files;
      handleFile(file);
    });
  };

  function bindRejectReasonChips(chipButtons, reasonInput) {
    chipButtons.forEach((chip) => {
      chip.addEventListener("click", () => {
        if (reasonInput) reasonInput.value = chip.getAttribute("data-reason");
        chipButtons.forEach((c) => {
          c.classList.remove("bg-[#FF5100]", "text-white", "border-[#FF5100]");
          c.classList.add("bg-gray-100", "text-gray-700", "border-gray-200");
        });
        chip.classList.remove("bg-gray-100", "text-gray-700", "border-gray-200");
        chip.classList.add("bg-[#FF5100]", "text-white", "border-[#FF5100]");
      });
    });
  }

  async function requestAiRejectDraft(appId, reasonInput, noteTextarea, toast) {
    const data = await window.itjFetchJson(`/employer/cvs/${encodeURIComponent(appId)}/ai-draft-rejection`, {
      method: "POST",
      body: JSON.stringify({
        reasonType: reasonInput ? reasonInput.value : "",
        customNote: noteTextarea ? noteTextarea.value : "",
      }),
    });
    if (!data || !data.success) {
      toast((data && data.message) || "Không thể tạo lời nhắn từ chối.", "error");
      return;
    }
    if (data.reason && reasonInput) reasonInput.value = data.reason;
    if (data.content && noteTextarea) noteTextarea.value = data.content;
    toast("Đã soạn lời nhắn từ chối lịch sự bằng AI.", "success");
  }

  /**
   * Shared Reject CV Modal controller (used by cv-details.js and manage-cv.js).
   * @param {{ getApplicationId: () => string }} opts
   */
  window.itjInitRejectCvModal = function (opts) {
    const modal = window.$id("modalRejectCv");
    const reasonInput = window.$id("rejectReason");
    const noteTextarea = window.$id("rejectNote");
    const btnAiDraft = window.$id("btnAiDraftReject");
    const aiSpin = window.$id("aiDraftRejectSpin");
    const chipButtons = document.querySelectorAll("#rejectReasonChips .chip-reason");
    const toast = (msg, type = "error") => {
      if (typeof window.showToast === "function") window.showToast(msg, type);
    };

    const setOpen = (open) => {
      if (!modal) return;
      modal.classList.toggle("hidden", !open);
      modal.classList.toggle("flex", open);
    };

    ["btnCloseRejectModal", "btnCancelRejectModal"].forEach((id) => {
      const btn = window.$id(id);
      if (btn) btn.addEventListener("click", () => setOpen(false));
    });

    bindRejectReasonChips(chipButtons, reasonInput);

    if (btnAiDraft) {
      btnAiDraft.addEventListener("click", async () => {
        const appId = opts && typeof opts.getApplicationId === "function" ? opts.getApplicationId() : "";
        if (!appId) return;
        btnAiDraft.disabled = true;
        if (aiSpin) aiSpin.classList.remove("hidden");
        try {
          await requestAiRejectDraft(appId, reasonInput, noteTextarea, toast);
        } catch (err) {
          toast((err && err.message) || "Có lỗi xảy ra khi tạo lời nhắn bằng AI.", "error");
        } finally {
          btnAiDraft.disabled = false;
          if (aiSpin) aiSpin.classList.add("hidden");
        }
      });
    }

    return { open: () => setOpen(true), close: () => setOpen(false) };
  };
})();
