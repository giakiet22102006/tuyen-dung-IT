// public/assets/js/main.js

document.addEventListener("DOMContentLoaded", () => {
  const $id = window.$id || ((id) => document.getElementById(id));
  const esc = window.escapeHtml || ((str) => String(str ?? ""));
  const safeHref = window.itjSafeHref || ((url) => url || "#");
  const fetchJson = window.itjFetchJson;

  // 1. Đồng bộ phân trang (pagination-select)
  document.querySelectorAll(".pagination-select").forEach((select) => {
    select.addEventListener("change", (e) => {
      const page = e.target.value;
      if (!page) return;
      const url = new URL(window.location.href);
      url.searchParams.set("page", page);
      window.location.href = url.toString();
    });
  });

  // 2. Bộ lọc tìm kiếm nhanh Cấp bậc, Hình thức làm việc & Đãi ngộ IT
  [
    { id: "filterPosition", param: "position" },
    { id: "filterWorkingForm", param: "workingForm" },
    { id: "filterBenefit", param: "benefit" },
  ].forEach(({ id, param }) => {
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

  // 2.1 Xử lý Bookmark / Lưu việc làm yêu thích (AJAX Toggle + đồng bộ mọi nút cùng job)
  const applyBookmarkState = (jobId, saved) => {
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
  };

  const redirectToCandidateLogin = (message) => {
    if (typeof window.showToast === "function") {
      window.showToast(message, "warning");
    }
    const next = encodeURIComponent(window.location.pathname + window.location.search);
    setTimeout(() => {
      window.location.href = "/candidate/login?next=" + next;
    }, 1200);
  };
  window.itjRedirectToCandidateLogin = redirectToCandidateLogin;

  document.querySelectorAll(".btn-bookmark-job").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();

      const jobId = btn.getAttribute("data-job-id");
      if (!jobId) return;

      try {
        btn.disabled = true;
        const data = await fetchJson(`/candidate/saved-jobs/${encodeURIComponent(jobId)}/toggle`, {
          method: "POST",
        });

        if (data.success) {
          applyBookmarkState(jobId, Boolean(data.saved));
          if (typeof window.showToast === "function") {
            window.showToast(
              data.saved
                ? "⭐ Đã lưu việc làm vào danh sách yêu thích của bạn!"
                : "Đã xóa việc làm khỏi danh sách đã lưu.",
              data.saved ? "success" : "info"
            );
          }
        } else if (typeof window.showToast === "function") {
          window.showToast(data.message || "Không thể thực hiện thao tác lúc này.", "error");
        }
      } catch (err) {
        if (err && (err.status === 401 || err.status === 403 || err.redirected || err.isJson === false)) {
          redirectToCandidateLogin("Bạn cần đăng nhập tài khoản Ứng viên để lưu việc làm.");
          return;
        }
        console.error("Lỗi khi lưu việc làm:", err);
        if (typeof window.showToast === "function") {
          window.showToast((err && err.message) || "Mất kết nối mạng, vui lòng thử lại.", "error");
        }
      } finally {
        btn.disabled = false;
      }
    });
  });

  // 3. Mobile navigation menu toggle
  const mobileMenuBtn = $id("mobileMenuBtn");
  const mobileNav = $id("mobileNav");
  if (mobileMenuBtn && mobileNav) {
    mobileMenuBtn.addEventListener("click", () => {
      const isHidden = mobileNav.classList.toggle("hidden");
      const icon = mobileMenuBtn.querySelector("i");
      if (icon) {
        icon.className = isHidden ? "fa-solid fa-bars" : "fa-solid fa-xmark";
      }
    });
  }

  // 3.1 User dropdown (desktop): click để mở/đóng, Escape & click ngoài để đóng; :focus-within lo phần bàn phím
  document.querySelectorAll(".user-dropdown-trigger").forEach((trigger) => {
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
  });

  // 4. Live Search Suggestions & Typo Tolerance ("Có phải bạn muốn tìm...")
  const searchInput = $id("searchKeywordInput");
  const suggestionsBox = $id("searchSuggestionsDropdown");
  const searchForm = $id("headerSearchForm");

  if (searchInput && suggestionsBox) {
    let debounceTimer = null;

    searchInput.addEventListener("input", (e) => {
      clearTimeout(debounceTimer);
      const query = e.target.value.trim();

      if (query.length < 2) {
        suggestionsBox.innerHTML = "";
        suggestionsBox.classList.add("hidden");
        return;
      }

      debounceTimer = setTimeout(async () => {
        try {
          const data = await fetchJson(`/api/search/suggestions?q=${encodeURIComponent(query)}`);
          const hasSuggestions = data.suggestions && data.suggestions.length > 0;
          const hasDidYouMean = data.didYouMean && data.didYouMean.displayText;

          if (!hasSuggestions && !hasDidYouMean) {
            suggestionsBox.innerHTML = "";
            suggestionsBox.classList.add("hidden");
            return;
          }

          let html = "";

          if (hasDidYouMean) {
            const safeSug = esc(data.didYouMean.suggestion);
            const safeDisp = esc(data.didYouMean.displayText);
            html += `
              <div class="px-4 py-2.5 bg-amber-50 hover:bg-amber-100 cursor-pointer border-b border-gray-100 flex items-center gap-2 suggestion-item" data-query="${safeSug}">
                <i class="fa-regular fa-lightbulb text-amber-500 text-sm"></i>
                <div class="text-sm text-gray-700">
                  <span>Có phải bạn muốn tìm: </span>
                  <strong class="text-[#0088FF] font-semibold">${safeDisp}</strong>?
                </div>
              </div>
            `;
          }

          if (hasSuggestions) {
            html += `<div class="py-1">`;
            data.suggestions.forEach((item) => {
              const safeText = esc(item.text);
              html += `
                <div class="px-4 py-2.5 hover:bg-blue-50 cursor-pointer flex items-center justify-between text-sm text-gray-800 suggestion-item transition-colors" data-query="${safeText}">
                  <div class="flex items-center gap-2.5">
                    <i class="fa-solid fa-magnifying-glass text-gray-400 text-xs"></i>
                    <span>${safeText}</span>
                  </div>
                  <span class="text-xs text-gray-400">Tìm việc làm</span>
                </div>
              `;
            });
            html += `</div>`;
          }

          suggestionsBox.innerHTML = html;
          suggestionsBox.classList.remove("hidden");

          suggestionsBox.querySelectorAll(".suggestion-item").forEach((el) => {
            el.addEventListener("click", () => {
              const selectedQuery = el.getAttribute("data-query");
              searchInput.value = selectedQuery;
              suggestionsBox.classList.add("hidden");
              if (searchForm) {
                searchForm.submit();
              }
            });
          });
        } catch {
          // im lặng khi có lỗi mạng
        }
      }, 200);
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

  // 6. Interactive Hero Feature Carousel
  const heroCarousel = $id("heroCarousel");
  if (heroCarousel) {
    const slides = heroCarousel.querySelectorAll(".hero-carousel-slide");
    const dots = heroCarousel.querySelectorAll(".carousel-dot");
    const prevBtn = $id("carouselPrevBtn");
    const nextBtn = $id("carouselNextBtn");
    let currentIndex = 0;
    let autoPlayTimer = null;
    const totalSlides = slides.length;

    const showSlide = (index) => {
      if (index < 0) {
        currentIndex = totalSlides - 1;
      } else if (index >= totalSlides) {
        currentIndex = 0;
      } else {
        currentIndex = index;
      }

      slides.forEach((slide, idx) => {
        slide.classList.toggle("active", idx === currentIndex);
      });

      dots.forEach((dot, idx) => {
        if (idx === currentIndex) {
          dot.classList.add("active");
          dot.classList.remove("bg-white/40");
          dot.setAttribute("aria-current", "true");
        } else {
          dot.classList.remove("active");
          dot.classList.add("bg-white/40");
          dot.removeAttribute("aria-current");
        }
      });
    };

    const nextSlide = () => showSlide(currentIndex + 1);
    const prevSlide = () => showSlide(currentIndex - 1);

    const stopAutoPlay = () => {
      if (autoPlayTimer) {
        clearInterval(autoPlayTimer);
        autoPlayTimer = null;
      }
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
        if (!isNaN(targetIndex)) {
          showSlide(targetIndex);
          startAutoPlay();
        }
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
          if (diffX > 0) {
            prevSlide();
          } else {
            nextSlide();
          }
        }
        startAutoPlay();
      },
      { passive: true }
    );

    startAutoPlay();
  }

  // 7. In-App Notification Bell System
  const notifBellBtn = $id("notifBellBtn");
  const notifDropdownMenu = $id("notifDropdownMenu");
  const notifBadge = $id("notifBadge");
  const notifListContainer = $id("notifListContainer");
  const notifMarkAllReadBtn = $id("notifMarkAllReadBtn");

  if (notifBellBtn && notifDropdownMenu) {
    const csrfToken = window.getCsrfToken ? window.getCsrfToken() : "";

    const formatRelativeTime = (dateStr) => {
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
    };

    const getIconForType = (type) => {
      switch (type) {
        case "application_new":
          return `<div class="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center shrink-0"><i class="fa-solid fa-file-circle-check text-xs"></i></div>`;
        case "interview_invite":
        case "interview_schedule":
          return `<div class="w-8 h-8 rounded-full bg-purple-100 text-purple-600 flex items-center justify-center shrink-0"><i class="fa-solid fa-calendar-check text-xs"></i></div>`;
        case "status_change":
          return `<div class="w-8 h-8 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0"><i class="fa-solid fa-bell text-xs"></i></div>`;
        case "talent_invite":
          return `<div class="w-8 h-8 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center shrink-0"><i class="fa-solid fa-handshake-angle text-xs"></i></div>`;
        default:
          return `<div class="w-8 h-8 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center shrink-0"><i class="fa-solid fa-circle-info text-xs"></i></div>`;
      }
    };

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
          notifListContainer.innerHTML = `
            <div class="py-8 text-center text-gray-400 text-sm">
              <i class="fa-regular fa-bell-slash text-2xl mb-2 text-gray-300 block"></i>
              Bạn chưa có thông báo nào
            </div>
          `;
          return;
        }

        notifListContainer.innerHTML = data.notifications
          .map((n) => {
            const safeLink = esc(safeHref(n.link || "#"));
            const safeId = esc(n._id || "");
            const safeTitle = esc(n.title || "");
            const safeMessage = esc(n.message || "");
            const safeTime = esc(formatRelativeTime(n.createdAt));
            return `
            <a href="${safeLink}" class="notif-item flex items-start gap-3 p-3.5 hover:bg-gray-50 transition-colors ${!n.isRead ? "bg-blue-50/50" : ""}" data-id="${safeId}">
              ${getIconForType(n.type)}
              <div class="flex-1 min-w-0">
                <div class="text-[13px] font-[600] text-gray-900 leading-snug flex items-center justify-between">
                  <span class="truncate">${safeTitle}</span>
                  ${!n.isRead ? '<span class="w-2 h-2 rounded-full bg-blue-600 shrink-0 ml-1"></span>' : ""}
                </div>
                <div class="text-[12px] text-gray-600 mt-0.5 line-clamp-2 leading-relaxed">${safeMessage}</div>
                <div class="text-[10.5px] text-gray-400 mt-1">${safeTime}</div>
              </div>
            </a>
          `;
          })
          .join("");

        notifListContainer.querySelectorAll(".notif-item").forEach((item) => {
          item.addEventListener("click", () => {
            const notifId = item.getAttribute("data-id");
            if (notifId) {
              fetch(`/api/notifications/${encodeURIComponent(notifId)}/read`, {
                method: "POST",
                keepalive: true,
                headers: {
                  "Content-Type": "application/json",
                  Accept: "application/json",
                  "X-Requested-With": "XMLHttpRequest",
                  "x-csrf-token": csrfToken,
                },
              }).catch(() => {});
            }
          });
        });
      } catch {
        // im lặng nếu có lỗi mạng
      }
    };

    notifBellBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const isHidden = notifDropdownMenu.classList.contains("hidden");
      if (isHidden) {
        notifDropdownMenu.classList.remove("hidden");
        loadNotifications();
      } else {
        notifDropdownMenu.classList.add("hidden");
      }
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
        } catch {
          // ignore
        }
      });
    }

    setInterval(() => {
      if (document.hidden) return;
      fetchJson("/api/notifications")
        .then((d) => {
          if (d && d.success) {
            updateNotifBadge(d.unreadCount);
          }
        })
        .catch(() => {});
    }, 60000);
  }

  // 12. Tính năng Ẩn / Hiện mật khẩu (Password Show/Hide Toggle)
  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".btn-toggle-password");
    if (!btn) return;
    e.preventDefault();

    const targetId = btn.getAttribute("data-target");
    if (!targetId) return;

    const input = $id(targetId);
    if (!input) return;

    const icon = btn.querySelector("i");
    const isPassword = input.getAttribute("type") === "password";

    if (isPassword) {
      input.setAttribute("type", "text");
      if (icon) {
        icon.classList.remove("fa-eye-slash");
        icon.classList.add("fa-eye");
      }
      btn.setAttribute("title", "Ẩn mật khẩu");
    } else {
      input.setAttribute("type", "password");
      if (icon) {
        icon.classList.remove("fa-eye");
        icon.classList.add("fa-eye-slash");
      }
      btn.setAttribute("title", "Hiện mật khẩu");
    }
  });

  // 13. Kiểm tra khớp mật khẩu tại Client cho Form Đăng ký (Signup Forms)
  document.querySelectorAll('form[action="/candidate/signup"], form[action="/employer/signup"]').forEach((form) => {
    const passwordInput = form.querySelector("#password");
    const confirmInput = form.querySelector("#confirmPassword");
    const errorBox = form.querySelector("#confirmPasswordClientError");

    function validateMatch() {
      if (!passwordInput || !confirmInput) return true;
      if (confirmInput.value && passwordInput.value !== confirmInput.value) {
        if (errorBox) errorBox.classList.remove("hidden");
        confirmInput.classList.add("border-red-500");
        return false;
      }
      if (errorBox) errorBox.classList.add("hidden");
      confirmInput.classList.remove("border-red-500");
      return true;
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
  });

  // 14. Quản lý Quick-Apply Modal (Modal Ứng tuyển nhanh mượt mà)
  window.initQuickApplyModal = function () {
    const modal = $id("modalQuickApply");
    const container = $id("modalQuickApplyContainer");
    const openBtns = document.querySelectorAll(".btn-open-quick-apply");
    const closeBtn = $id("btnCloseQuickApply");
    const form = $id("formQuickApply");
    const submitBtn = $id("btnSubmitQuickApply");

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
        if (container) {
          container.classList.remove("scale-95", "opacity-0");
          container.classList.add("scale-100", "opacity-100");
        }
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

    const dropzone = $id("dropzoneCvQuickApply");
    const cvInput = $id("quickApplyCvInput");
    const filePreview = $id("quickApplyFilePreview");
    const fileNameSpan = $id("quickApplyFileName");
    const fileSizeSpan = $id("quickApplyFileSize");
    const dropzonePrompt = $id("dropzonePrompt");

    function formatFileSize(bytes) {
      if (bytes < 1024) return bytes + " B";
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
      return (bytes / (1024 * 1024)).toFixed(2) + " MB";
    }

    function handleFile(file) {
      if (!file) return;
      if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
        if (typeof window.showToast === "function") {
          window.showToast("Hệ thống chỉ chấp nhận file CV ở định dạng PDF.", "warning");
        }
        if (cvInput) cvInput.value = "";
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        if (typeof window.showToast === "function") {
          window.showToast("Kích thước file PDF không được vượt quá 5MB.", "error");
        }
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
        if (e.target.files && e.target.files[0]) {
          handleFile(e.target.files[0]);
        }
      });
    }

    if (dropzone) {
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
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
          const file = e.dataTransfer.files[0];
          if (cvInput) {
            cvInput.files = e.dataTransfer.files;
          }
          handleFile(file);
        }
      });
    }

    const radioFile = $id("quickApplyTypeFile");
    const radioProfile = $id("quickApplyTypeProfile");
    const boxUploadCv = $id("boxQuickUploadCv");
    const boxItProfile = $id("boxQuickItProfile");

    function updateMethod() {
      if (radioProfile && radioProfile.checked) {
        if (boxUploadCv) boxUploadCv.classList.add("hidden");
        if (boxItProfile) boxItProfile.classList.remove("hidden");
        if (cvInput) cvInput.removeAttribute("required");
      } else {
        if (boxUploadCv) boxUploadCv.classList.remove("hidden");
        if (boxItProfile) boxItProfile.classList.add("hidden");
        if (cvInput) cvInput.setAttribute("required", "required");
      }
    }

    if (radioFile) radioFile.addEventListener("change", updateMethod);
    if (radioProfile) radioProfile.addEventListener("change", updateMethod);

    if (form && submitBtn) {
      form.addEventListener("submit", () => {
        submitBtn.disabled = true;
        submitBtn.classList.add("opacity-75", "cursor-not-allowed");
        submitBtn.innerHTML = `
          <i class="fa-solid fa-circle-notch fa-spin mr-2"></i>
          <span>Đang gửi hồ sơ ứng tuyển...</span>
        `;
      });
    }
  };

  if (typeof window.initQuickApplyModal === "function") {
    window.initQuickApplyModal();
  }
});
