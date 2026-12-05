// public/assets/js/main.js

(function () {
  "use strict";

  const $id = (id) => (window.$id ? window.$id(id) : document.getElementById(id));
  const esc = (str) => (window.escapeHtml ? window.escapeHtml(str) : String(str ?? ""));
  const safeHref = (url) => (window.itjSafeHref ? window.itjSafeHref(url) : url || "#");
  const fetchJson = (url, opts) => window.itjFetchJson(url, opts);
  const showToast = (msg, type) => {
    if (typeof window.showToast === "function") {
      window.showToast(msg, type);
    }
  };

  // =========================================================================
  // 1. Pagination & Quick Search Filters
  // =========================================================================
  function initPaginationSelects() {
    document.querySelectorAll(".pagination-select").forEach((select) => {
      select.addEventListener("change", (e) => {
        const page = e.target.value;
        if (!page) return;
        const url = new URL(window.location.href);
        url.searchParams.set("page", page);
        window.location.href = url.toString();
      });
    });
  }

  const QUICK_FILTER_PARAMS = [
    { id: "filterPosition", param: "position" },
    { id: "filterWorkingForm", param: "workingForm" },
    { id: "filterBenefit", param: "benefit" },
    { id: "filterSalary", param: "salaryRange" },
    { id: "filterSort", param: "sort" },
  ];

  function initQuickFilters() {
    QUICK_FILTER_PARAMS.forEach(({ id, param }) => {
      const el = $id(id);
      if (!el) return;
      el.addEventListener("change", (e) => {
        const val = e.target.value;
        const url = new URL(window.location.href);
        if (val) {
          url.searchParams.set(param, val);
        } else {
          url.searchParams.delete(param);
        }
        url.searchParams.delete("page");
        window.location.href = url.toString();
      });
    });
  }

  // =========================================================================
  // 2. Bookmark / Save Jobs
  // =========================================================================
  function applyBookmarkState(jobId, saved) {
    document.querySelectorAll(".btn-bookmark-job").forEach((b) => {
      if (b.getAttribute("data-job-id") !== jobId) return;
      const icon = b.querySelector("i");
      const textSpan = b.querySelector("span");
      if (icon) {
        icon.classList.toggle("fa-solid", saved);
        icon.classList.toggle("fa-regular", !saved);
        icon.classList.toggle("text-red-500", saved);
      }
      if (textSpan) {
        textSpan.textContent = saved ? "Đã lưu" : "Lưu tin";
        textSpan.classList.toggle("text-red-600", saved);
      }
    });
  }

  function redirectToCandidateLogin(message) {
    showToast(message, "warning");
    const next = encodeURIComponent(window.location.pathname + window.location.search);
    setTimeout(() => {
      window.location.href = "/candidate/login?next=" + next;
    }, 1200);
  }
  window.itjRedirectToCandidateLogin = redirectToCandidateLogin;

  async function handleBookmarkClick(btn, e) {
    e.preventDefault();
    e.stopPropagation();

    const jobId = btn.getAttribute("data-job-id");
    if (!jobId) return;

    try {
      btn.disabled = true;
      const data = await fetchJson(`/candidate/saved-jobs/${encodeURIComponent(jobId)}/toggle`, {
        method: "POST",
      });

      if (!data.success) {
        showToast(data.message || "Không thể thực hiện thao tác lúc này.", "error");
        return;
      }

      applyBookmarkState(jobId, Boolean(data.saved));
      showToast(
        data.saved
          ? "⭐ Đã lưu việc làm vào danh sách yêu thích của bạn!"
          : "Đã xóa việc làm khỏi danh sách đã lưu.",
        data.saved ? "success" : "info"
      );
    } catch (err) {
      const isAuthError = err && (err.status === 401 || err.status === 403 || err.redirected || err.isJson === false);
      if (isAuthError) {
        redirectToCandidateLogin("Bạn cần đăng nhập tài khoản Ứng viên để lưu việc làm.");
        return;
      }
      console.error("Lỗi khi lưu việc làm:", err);
      showToast((err && err.message) || "Mất kết nối mạng, vui lòng thử lại.", "error");
    } finally {
      btn.disabled = false;
    }
  }

  function initBookmarkButtons() {
    document.querySelectorAll(".btn-bookmark-job").forEach((btn) => {
      btn.addEventListener("click", (e) => handleBookmarkClick(btn, e));
    });
  }

  // =========================================================================
  // 3. Mobile Navigation & Desktop User Dropdowns
  // =========================================================================
  function initMobileMenu() {
    const mobileMenuBtn = $id("mobileMenuBtn");
    const mobileNav = $id("mobileNav");
    if (!mobileMenuBtn || !mobileNav) return;

    mobileMenuBtn.addEventListener("click", () => {
      const isHidden = mobileNav.classList.toggle("hidden");
      const icon = mobileMenuBtn.querySelector("i");
      if (icon) {
        icon.className = isHidden ? "fa-solid fa-bars" : "fa-solid fa-xmark";
      }
    });
  }

  function bindUserDropdown(trigger) {
    const item = trigger.closest("li");
    if (!item) return;

    const setOpen = (open) => {
      item.classList.toggle("is-open", open);
      trigger.setAttribute("aria-expanded", open ? "true" : "false");
      if (!open) trigger.blur();
    };

    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      setOpen(!item.classList.contains("is-open"));
    });
    document.addEventListener("click", (e) => {
      if (!item.contains(e.target)) setOpen(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && item.classList.contains("is-open")) setOpen(false);
    });
  }

  function initUserDropdowns() {
    document.querySelectorAll(".user-dropdown-trigger").forEach(bindUserDropdown);
  }

  // =========================================================================
  // 4. Live Search Suggestions & Typo Tolerance
  // =========================================================================
  function buildDidYouMeanHtml(didYouMean) {
    const safeSug = esc(didYouMean.suggestion);
    const safeDisp = esc(didYouMean.displayText);
    return [
      `<div class="px-4 py-2.5 bg-amber-50 hover:bg-amber-100 cursor-pointer border-b border-gray-100 flex items-center gap-2 suggestion-item" data-query="${safeSug}">`,
      '  <i class="fa-regular fa-lightbulb text-amber-500 text-sm"></i>',
      '  <div class="text-sm text-gray-700">',
      "    <span>Có phải bạn muốn tìm: </span>",
      `    <strong class="text-[#0088FF] font-semibold">${safeDisp}</strong>?`,
      "  </div>",
      "</div>",
    ].join("\n");
  }

  function buildSuggestionItemHtml(item) {
    const safeText = esc(item.text);
    return [
      `<div class="px-4 py-2.5 hover:bg-blue-50 cursor-pointer flex items-center justify-between text-sm text-gray-800 suggestion-item transition-colors" data-query="${safeText}">`,
      '  <div class="flex items-center gap-2.5">',
      '    <i class="fa-solid fa-magnifying-glass text-gray-400 text-xs"></i>',
      `    <span>${safeText}</span>`,
      "  </div>",
      '  <span class="text-xs text-gray-400">Tìm việc làm</span>',
      "</div>",
    ].join("\n");
  }

  function renderSearchSuggestions(suggestionsBox, searchInput, searchForm, data) {
    const hasSuggestions = data.suggestions && data.suggestions.length > 0;
    const hasDidYouMean = data.didYouMean && data.didYouMean.displayText;

    if (!hasSuggestions && !hasDidYouMean) {
      suggestionsBox.innerHTML = "";
      suggestionsBox.classList.add("hidden");
      return;
    }

    const parts = [];
    if (hasDidYouMean) {
      parts.push(buildDidYouMeanHtml(data.didYouMean));
    }
    if (hasSuggestions) {
      parts.push(`<div class="py-1">${data.suggestions.map(buildSuggestionItemHtml).join("")}</div>`);
    }

    suggestionsBox.innerHTML = parts.join("");
    suggestionsBox.classList.remove("hidden");

    suggestionsBox.querySelectorAll(".suggestion-item").forEach((el) => {
      el.addEventListener("click", () => {
        searchInput.value = el.getAttribute("data-query");
        suggestionsBox.classList.add("hidden");
        if (searchForm) searchForm.submit();
      });
    });
  }

  function initLiveSearchSuggestions() {
    const searchInput = $id("searchKeywordInput");
    const suggestionsBox = $id("searchSuggestionsDropdown");
    const searchForm = $id("headerSearchForm");
    if (!searchInput || !suggestionsBox) return;

    let debounceTimer = null;

    async function fetchAndRenderSuggestions(query) {
      try {
        const data = await fetchJson(`/api/search/suggestions?q=${encodeURIComponent(query)}`);
        renderSearchSuggestions(suggestionsBox, searchInput, searchForm, data);
      } catch (err) {
        console.warn("[SearchSuggestions] Network error:", err && err.message ? err.message : err);
      }
    }

    searchInput.addEventListener("input", (e) => {
      clearTimeout(debounceTimer);
      const query = e.target.value.trim();

      if (query.length < 2) {
        suggestionsBox.innerHTML = "";
        suggestionsBox.classList.add("hidden");
        return;
      }

      debounceTimer = setTimeout(() => fetchAndRenderSuggestions(query), 200);
    });

    document.addEventListener("click", (e) => {
      if (!searchInput.contains(e.target) && !suggestionsBox.contains(e.target)) {
        suggestionsBox.classList.add("hidden");
      }
    });

    searchInput.addEventListener("focus", () => {
      if (suggestionsBox.innerHTML.trim() !== "") {
        suggestionsBox.classList.remove("hidden");
      }
    });
  }

  // =========================================================================
  // 5. Interactive Hero Feature Carousel
  // =========================================================================
  function updateCarouselDots(dots, currentIndex) {
    dots.forEach((dot, idx) => {
      const isCurrent = idx === currentIndex;
      dot.classList.toggle("active", isCurrent);
      dot.classList.toggle("bg-white/40", !isCurrent);
      if (isCurrent) {
        dot.setAttribute("aria-current", "true");
      } else {
        dot.removeAttribute("aria-current");
      }
    });
  }

  function initHeroCarousel() {
    const heroCarousel = $id("heroCarousel");
    if (!heroCarousel) return;

    const slides = heroCarousel.querySelectorAll(".hero-carousel-slide");
    const dots = heroCarousel.querySelectorAll(".carousel-dot");
    const prevBtn = $id("carouselPrevBtn");
    const nextBtn = $id("carouselNextBtn");
    const totalSlides = slides.length;
    let currentIndex = 0;
    let autoPlayTimer = null;

    const showSlide = (index) => {
      if (index < 0) {
        currentIndex = totalSlides - 1;
      } else if (index >= totalSlides) {
        currentIndex = 0;
      } else {
        currentIndex = index;
      }
      slides.forEach((slide, idx) => {
        const isActive = idx === currentIndex;
        slide.classList.toggle("active", isActive);
        slide.inert = !isActive;
        slide.setAttribute("aria-hidden", String(!isActive));
      });
      updateCarouselDots(dots, currentIndex);
    };

    const nextSlide = () => showSlide(currentIndex + 1);
    const prevSlide = () => showSlide(currentIndex - 1);

    const stopAutoPlay = () => {
      if (!autoPlayTimer) return;
      clearInterval(autoPlayTimer);
      autoPlayTimer = null;
    };

    const startAutoPlay = () => {
      stopAutoPlay();
      autoPlayTimer = setInterval(nextSlide, 7000);
    };

    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        nextSlide();
        startAutoPlay();
      });
    }
    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        prevSlide();
        startAutoPlay();
      });
    }

    dots.forEach((dot) => {
      dot.addEventListener("click", (e) => {
        const targetIndex = parseInt(e.currentTarget.getAttribute("data-index"), 10);
        if (isNaN(targetIndex)) return;
        showSlide(targetIndex);
        startAutoPlay();
      });
    });

    heroCarousel.addEventListener("mouseenter", stopAutoPlay);
    heroCarousel.addEventListener("mouseleave", startAutoPlay);
    heroCarousel.addEventListener("focusin", stopAutoPlay);
    heroCarousel.addEventListener("focusout", startAutoPlay);

    let touchStartX = 0;
    let touchStartY = 0;

    heroCarousel.addEventListener(
      "touchstart",
      (e) => {
        if (!e.changedTouches || !e.changedTouches[0]) return;
        touchStartX = e.changedTouches[0].clientX;
        touchStartY = e.changedTouches[0].clientY;
        stopAutoPlay();
      },
      { passive: true }
    );

    heroCarousel.addEventListener(
      "touchend",
      (e) => {
        if (!e.changedTouches || !e.changedTouches[0]) return;
        const diffX = e.changedTouches[0].clientX - touchStartX;
        const diffY = e.changedTouches[0].clientY - touchStartY;

        if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > 35) {
          if (diffX > 0) prevSlide();
          else nextSlide();
        }
        startAutoPlay();
      },
      { passive: true }
    );

    startAutoPlay();
  }

  // =========================================================================
  // 6. In-App Notification Bell System
  // =========================================================================
  function formatRelativeTime(dateStr) {
    const now = new Date();
    const date = new Date(dateStr);
    const diffSec = Math.floor((now - date) / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHours = Math.floor(diffMin / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffSec < 60) return "Vừa xong";
    if (diffMin < 60) return `${diffMin} phút trước`;
    if (diffHours < 24) return `${diffHours} giờ trước`;
    if (diffDays < 7) return `${diffDays} ngày trước`;
    return date.toLocaleDateString("vi-VN");
  }

  const NOTIF_ICON_MAP = {
    application_new: { bg: "bg-blue-100 text-blue-600", icon: "fa-file-circle-check" },
    interview_invite: { bg: "bg-purple-100 text-purple-600", icon: "fa-calendar-check" },
    interview_schedule: { bg: "bg-purple-100 text-purple-600", icon: "fa-calendar-check" },
    status_change: { bg: "bg-emerald-100 text-emerald-600", icon: "fa-bell" },
    talent_invite: { bg: "bg-amber-100 text-amber-600", icon: "fa-handshake-angle" },
    default: { bg: "bg-gray-100 text-gray-600", icon: "fa-circle-info" },
  };

  function getNotifIconHtml(type) {
    const cfg = NOTIF_ICON_MAP[type] || NOTIF_ICON_MAP.default;
    return `<div class="w-8 h-8 rounded-full ${cfg.bg} flex items-center justify-center shrink-0"><i class="fa-solid ${cfg.icon} text-xs"></i></div>`;
  }

  function buildNotificationItemHtml(n) {
    const safeLink = esc(safeHref(n.link || "#"));
    const safeId = esc(n._id || "");
    const safeTitle = esc(n.title || "");
    const safeMessage = esc(n.message || "");
    const safeTime = esc(formatRelativeTime(n.createdAt));
    const unreadBg = !n.isRead ? "bg-blue-50/50" : "";
    const unreadDot = !n.isRead ? '<span class="w-2 h-2 rounded-full bg-blue-600 shrink-0 ml-1"></span>' : "";

    return [
      `<a href="${safeLink}" class="notif-item flex items-start gap-3 p-3.5 hover:bg-gray-50 transition-colors ${unreadBg}" data-id="${safeId}">`,
      `  ${getNotifIconHtml(n.type)}`,
      '  <div class="flex-1 min-w-0">',
      '    <div class="text-[13px] font-[600] text-gray-900 leading-snug flex items-center justify-between">',
      `      <span class="truncate">${safeTitle}</span>`,
      `      ${unreadDot}`,
      "    </div>",
      `    <div class="text-[12px] text-gray-600 mt-0.5 line-clamp-2 leading-relaxed">${safeMessage}</div>`,
      `    <div class="text-[10.5px] text-gray-400 mt-1">${safeTime}</div>`,
      "  </div>",
      "</a>",
    ].join("\n");
  }

  function markNotificationRead(notifId, csrfToken) {
    if (!notifId) return;
    fetch(`/api/notifications/${encodeURIComponent(notifId)}/read`, {
      method: "POST",
      keepalive: true,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-Requested-With": "XMLHttpRequest",
        "x-csrf-token": csrfToken,
      },
    }).catch((err) => {
      console.warn("[Notifications] Failed to mark read:", err && err.message ? err.message : err);
    });
  }

  function initNotifications() {
    const notifBellBtn = $id("notifBellBtn");
    const notifDropdownMenu = $id("notifDropdownMenu");
    const notifBadge = $id("notifBadge");
    const notifListContainer = $id("notifListContainer");
    const notifMarkAllReadBtn = $id("notifMarkAllReadBtn");
    if (!notifBellBtn || !notifDropdownMenu) return;

    const csrfToken = window.getCsrfToken ? window.getCsrfToken() : "";

    const updateNotifBadge = (unreadCount) => {
      if (!notifBadge) return;
      if (unreadCount > 0) {
        notifBadge.textContent = unreadCount > 99 ? "99+" : unreadCount;
        notifBadge.classList.remove("hidden");
      } else {
        notifBadge.classList.add("hidden");
      }
    };

    const loadNotifications = async () => {
      try {
        const data = await fetchJson("/api/notifications");
        if (!data.success) return;

        updateNotifBadge(data.unreadCount);

        if (!data.notifications || data.notifications.length === 0) {
          notifListContainer.innerHTML = [
            '<div class="py-8 text-center text-gray-400 text-sm">',
            '  <i class="fa-regular fa-bell-slash text-2xl mb-2 text-gray-300 block"></i>',
            "  Bạn chưa có thông báo nào",
            "</div>",
          ].join("\n");
          return;
        }

        notifListContainer.innerHTML = data.notifications.map(buildNotificationItemHtml).join("");
        notifListContainer.querySelectorAll(".notif-item").forEach((item) => {
          item.addEventListener("click", () => {
            markNotificationRead(item.getAttribute("data-id"), csrfToken);
          });
        });
      } catch (err) {
        console.warn("[Notifications] Failed to load:", err && err.message ? err.message : err);
      }
    };

    notifBellBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const isHidden = notifDropdownMenu.classList.contains("hidden");
      notifDropdownMenu.classList.toggle("hidden", !isHidden);
      if (isHidden) loadNotifications();
    });

    document.addEventListener("click", (e) => {
      if (!notifDropdownMenu.contains(e.target) && !notifBellBtn.contains(e.target)) {
        notifDropdownMenu.classList.add("hidden");
      }
    });

    if (notifMarkAllReadBtn) {
      notifMarkAllReadBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        try {
          await fetchJson("/api/notifications/read-all", {
            method: "POST",
            keepalive: true,
          });
          if (notifBadge) notifBadge.classList.add("hidden");
          loadNotifications();
        } catch (err) {
          console.warn("[Notifications] Failed to mark all read:", err && err.message ? err.message : err);
        }
      });
    }

    setInterval(() => {
      if (document.hidden) return;
      fetchJson("/api/notifications")
        .then((d) => {
          if (d && d.success) updateNotifBadge(d.unreadCount);
        })
        .catch((err) => {
          console.warn("[Notifications] Polling error:", err && err.message ? err.message : err);
        });
    }, 60000);
  }

  // =========================================================================
  // 7. Password Show/Hide Toggle & Signup Password Match
  // =========================================================================
  function handlePasswordToggleClick(e) {
    const btn = e.target.closest(".btn-toggle-password");
    if (!btn) return;
    e.preventDefault();

    const targetId = btn.getAttribute("data-target");
    const input = targetId ? $id(targetId) : null;
    if (!input) return;

    const icon = btn.querySelector("i");
    const showText = input.getAttribute("type") === "password";

    input.setAttribute("type", showText ? "text" : "password");
    if (icon) {
      icon.classList.toggle("fa-eye", showText);
      icon.classList.toggle("fa-eye-slash", !showText);
    }
    btn.setAttribute("title", showText ? "Ẩn mật khẩu" : "Hiện mật khẩu");
  }

  function bindSignupPasswordMatch(form) {
    const passwordInput = form.querySelector("#password");
    const confirmInput = form.querySelector("#confirmPassword");
    const errorBox = form.querySelector("#confirmPasswordClientError");

    function validateMatch() {
      if (!passwordInput || !confirmInput) return true;
      const isMismatch = Boolean(confirmInput.value && passwordInput.value !== confirmInput.value);
      if (errorBox) errorBox.classList.toggle("hidden", !isMismatch);
      confirmInput.classList.toggle("border-red-500", isMismatch);
      return !isMismatch;
    }

    if (confirmInput) {
      confirmInput.addEventListener("input", validateMatch);
    }
    if (passwordInput) {
      passwordInput.addEventListener("input", () => {
        if (confirmInput && confirmInput.value) validateMatch();
      });
    }

    form.addEventListener("submit", (e) => {
      if (!validateMatch()) {
        e.preventDefault();
        confirmInput.focus();
      }
    });
  }

  function initSignupPasswordValidation() {
    document
      .querySelectorAll('form[action="/candidate/signup"], form[action="/employer/signup"]')
      .forEach(bindSignupPasswordMatch);
  }

  // =========================================================================
  // 8. Quick-Apply Modal
  // =========================================================================
  function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  }

  function bindQuickApplyDropzone(cvInput) {
    const dropzone = $id("dropzoneCvQuickApply");
    const filePreview = $id("quickApplyFilePreview");
    const fileNameSpan = $id("quickApplyFileName");
    const fileSizeSpan = $id("quickApplyFileSize");
    const dropzonePrompt = $id("dropzonePrompt");

    function handleFile(file) {
      if (!file) return;
      if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
        showToast("Hệ thống chỉ chấp nhận file CV ở định dạng PDF.", "warning");
        if (cvInput) cvInput.value = "";
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        showToast("Kích thước file PDF không được vượt quá 5MB.", "error");
        if (cvInput) cvInput.value = "";
        return;
      }

      if (dropzonePrompt) dropzonePrompt.classList.add("hidden");
      if (filePreview) filePreview.classList.remove("hidden");
      if (fileNameSpan) fileNameSpan.textContent = file.name;
      if (fileSizeSpan) fileSizeSpan.textContent = formatFileSize(file.size);
    }

    if (cvInput) {
      cvInput.addEventListener("change", (e) => {
        if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]);
      });
    }

    if (!dropzone) return;

    ["dragenter", "dragover"].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.add("border-[#0088FF]", "bg-blue-50/50");
      });
    });

    ["dragleave", "drop"].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove("border-[#0088FF]", "bg-blue-50/50");
      });
    });

    dropzone.addEventListener("drop", (e) => {
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!file) return;
      if (cvInput) cvInput.files = e.dataTransfer.files;
      handleFile(file);
    });
  }

  function bindQuickApplyMethodToggle(cvInput) {
    const radioFile = $id("quickApplyTypeFile");
    const radioSavedCv = $id("quickApplyTypeSavedCv");
    const radioProfile = $id("quickApplyTypeProfile");
    const boxUploadCv = $id("boxQuickUploadCv");
    const boxSavedCv = $id("boxQuickSavedCv");
    const boxItProfile = $id("boxQuickItProfile");

    function updateMethod() {
      const useProfile = Boolean(radioProfile && radioProfile.checked);
      const useSavedCv = Boolean(radioSavedCv && radioSavedCv.checked);
      const hideUpload = useProfile || useSavedCv;

      if (boxUploadCv) boxUploadCv.classList.toggle("hidden", hideUpload);
      if (boxSavedCv) boxSavedCv.classList.toggle("hidden", !useSavedCv);
      if (boxItProfile) boxItProfile.classList.toggle("hidden", !useProfile);
      if (!cvInput) return;
      if (hideUpload) {
        cvInput.removeAttribute("required");
      } else {
        cvInput.setAttribute("required", "required");
      }
    }

    if (radioFile) radioFile.addEventListener("change", updateMethod);
    if (radioSavedCv) radioSavedCv.addEventListener("change", updateMethod);
    if (radioProfile) radioProfile.addEventListener("change", updateMethod);
    updateMethod();
  }

  function initReportJobModal() {
    const modal = $id("modalReportJob");
    const openBtn = $id("btnOpenReportJob");
    const closeBtn = $id("btnCloseReportJob");
    const cancelBtn = $id("btnCancelReportJob");
    if (!modal || !openBtn) return;

    if (modal.parentElement !== document.body) {
      document.body.appendChild(modal);
    }

    function openModal() {
      modal.classList.remove("hidden");
      modal.classList.add("flex");
      document.body.style.overflow = "hidden";
    }

    function closeModal() {
      modal.classList.add("hidden");
      modal.classList.remove("flex");
      document.body.style.overflow = "";
    }

    openBtn.addEventListener("click", openModal);
    if (closeBtn) closeBtn.addEventListener("click", closeModal);
    if (cancelBtn) cancelBtn.addEventListener("click", closeModal);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal.classList.contains("hidden")) {
        closeModal();
      }
    });
  }

  window.initQuickApplyModal = function () {
    const modal = $id("modalQuickApply");
    const container = $id("modalQuickApplyContainer");
    const openBtns = document.querySelectorAll(".btn-open-quick-apply");
    const closeBtn = $id("btnCloseQuickApply");
    const form = $id("formQuickApply");
    const submitBtn = $id("btnSubmitQuickApply");
    const cvInput = $id("quickApplyCvInput");

    if (!modal) return;
    if (modal.parentElement !== document.body) {
      document.body.appendChild(modal);
    }
    if (modal.dataset.bound === "true") return;
    modal.dataset.bound = "true";

    function openModal() {
      modal.classList.remove("hidden");
      modal.classList.add("flex");
      document.body.style.overflow = "hidden";
      requestAnimationFrame(() => {
        if (!container) return;
        container.classList.remove("scale-95", "opacity-0");
        container.classList.add("scale-100", "opacity-100");
      });
    }

    function closeModal() {
      if (container) {
        container.classList.remove("scale-100", "opacity-100");
        container.classList.add("scale-95", "opacity-0");
      }
      setTimeout(() => {
        modal.classList.add("hidden");
        modal.classList.remove("flex");
        document.body.style.overflow = "";
      }, 200);
    }

    openBtns.forEach((btn) => btn.addEventListener("click", openModal));
    if (closeBtn) closeBtn.addEventListener("click", closeModal);

    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal.classList.contains("hidden")) {
        closeModal();
      }
    });

    bindQuickApplyDropzone(cvInput);
    bindQuickApplyMethodToggle(cvInput);

    if (form && submitBtn) {
      form.addEventListener("submit", () => {
        submitBtn.disabled = true;
        submitBtn.classList.add("opacity-75", "cursor-not-allowed");
        submitBtn.innerHTML = [
          '<i class="fa-solid fa-circle-notch fa-spin mr-2"></i>',
          "<span>Đang gửi hồ sơ ứng tuyển...</span>",
        ].join("\n");
      });
    }
  };

  // =========================================================================
  // Bootstrap on DOMContentLoaded
  // =========================================================================
  document.addEventListener("DOMContentLoaded", () => {
    initPaginationSelects();
    initQuickFilters();
    initBookmarkButtons();
    initMobileMenu();
    initUserDropdowns();
    initLiveSearchSuggestions();
    initHeroCarousel();
    initNotifications();
    document.addEventListener("click", handlePasswordToggleClick);
    initSignupPasswordValidation();
    window.initQuickApplyModal();
    initReportJobModal();
  });
})();
