/**
 * Company Details Page — Follow company toggle & copy office address.
 */
(function () {
  "use strict";

  function redirectToLogin(message) {
    if (window.itjRedirectToCandidateLogin) {
      window.itjRedirectToCandidateLogin(message);
    } else {
      window.location.href = "/candidate/login?next=" + encodeURIComponent(window.location.pathname);
    }
  }

  function updateFollowUi(followBtn, followed, followersCount) {
    const icon = document.getElementById("followIcon");
    const text = document.getElementById("followBtnText");
    const badge = document.getElementById("followersCountBadge");

    if (followed) {
      followBtn.classList.remove("bg-white", "border-gray-300", "text-gray-700");
      followBtn.classList.add("bg-red-50", "border-red-300", "text-red-600");
      if (icon) {
        icon.classList.remove("text-gray-400");
        icon.classList.add("text-red-500");
      }
      if (text) text.textContent = "Đang theo dõi";
    } else {
      followBtn.classList.add("bg-white", "border-gray-300", "text-gray-700");
      followBtn.classList.remove("bg-red-50", "border-red-300", "text-red-600");
      if (icon) {
        icon.classList.add("text-gray-400");
        icon.classList.remove("text-red-500");
      }
      if (text) text.textContent = "Theo dõi";
    }

    if (badge && followersCount !== undefined) {
      badge.textContent = followersCount;
    }
  }

  function initFollowButton() {
    const followBtn = document.getElementById("followCompanyBtn");
    if (!followBtn) return;

    followBtn.addEventListener("click", async () => {
      if (followBtn.getAttribute("data-logged-in") !== "true") {
        redirectToLogin("Vui lòng đăng nhập tài khoản Ứng viên để theo dõi công ty này.");
        return;
      }

      const companyId = followBtn.getAttribute("data-id");
      const csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute("content");

      try {
        followBtn.disabled = true;
        const res = await fetch(`/companies/${companyId}/follow`, {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "X-Requested-With": "XMLHttpRequest",
            "x-csrf-token": csrfToken,
          },
        });
        const contentType = res.headers.get("content-type") || "";
        if (res.status === 401 || res.status === 403 || res.redirected || !contentType.includes("application/json")) {
          redirectToLogin("Bạn cần đăng nhập tài khoản Ứng viên để theo dõi công ty.");
          return;
        }
        const data = await res.json();
        if (data.success) {
          updateFollowUi(followBtn, data.followed, data.followersCount);
        } else if (window.showToast) {
          window.showToast(data.message || "Lỗi thao tác", "error");
        }
      } catch {
        if (window.showToast) window.showToast("Lỗi kết nối máy chủ", "error");
      } finally {
        followBtn.disabled = false;
      }
    });
  }

  function initCopyAddress() {
    const copyBtn = document.getElementById("btnCopyAddress");
    if (!copyBtn) return;

    copyBtn.addEventListener("click", () => {
      const addr = copyBtn.getAttribute("data-address");
      if (!addr || !navigator.clipboard) return;
      navigator.clipboard.writeText(addr).then(() => {
        const txt = document.getElementById("copyAddressText");
        if (!txt) return;
        const oldText = txt.textContent;
        txt.textContent = "Đã sao chép!";
        setTimeout(() => {
          txt.textContent = oldText;
        }, 2000);
      });
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    initFollowButton();
    initCopyAddress();
  });
})();
