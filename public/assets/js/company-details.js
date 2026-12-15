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

  function isAuthFetchError(err) {
    return Boolean(err && (err.status === 401 || err.status === 403 || err.redirected || err.isJson === false));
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

      try {
        followBtn.disabled = true;
        const data = await window.itjFetchJson(`/companies/${encodeURIComponent(companyId)}/follow`, {
          method: "POST",
        });
        if (data && data.success) {
          updateFollowUi(followBtn, data.followed, data.followersCount);
        } else if (window.showToast) {
          window.showToast((data && data.message) || "Lỗi thao tác", "error");
        }
      } catch (err) {
        if (isAuthFetchError(err)) {
          redirectToLogin("Bạn cần đăng nhập tài khoản Ứng viên để theo dõi công ty.");
          return;
        }
        if (window.showToast) window.showToast((err && err.message) || "Lỗi kết nối máy chủ", "error");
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
