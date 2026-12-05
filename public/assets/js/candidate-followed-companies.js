/**
 * Candidate Followed Companies Page — AJAX unfollow company handler.
 */
(function () {
  "use strict";

  function initFollowedCompanies() {
    const csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute("content") || "";
    document.querySelectorAll(".unfollow-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const companyId = btn.getAttribute("data-id");
        const companyName = btn.getAttribute("data-name");
        if (!window.confirm(`Bạn có chắc muốn bỏ theo dõi ${companyName}?`)) return;

        try {
          const res = await fetch(`/companies/${companyId}/follow`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
              "X-Requested-With": "XMLHttpRequest",
              "x-csrf-token": csrfToken,
            },
          });
          if (res.status === 401) {
            window.location.href = "/candidate/login?next=" + encodeURIComponent(window.location.pathname);
            return;
          }
          const isJson = (res.headers.get("content-type") || "").includes("application/json");
          const data = isJson ? await res.json() : { success: false, message: "Phiên đăng nhập không hợp lệ." };
          if (data.success) {
            const card = document.getElementById(`company-card-${companyId}`);
            if (card) {
              card.style.opacity = "0";
              setTimeout(() => card.remove(), 300);
            }
          } else if (window.showToast) {
            window.showToast(data.message || "Lỗi xử lý", "error");
          }
        } catch {
          if (window.showToast) window.showToast("Không thể kết nối đến máy chủ.", "error");
        }
      });
    });
  }

  document.addEventListener("DOMContentLoaded", initFollowedCompanies);
})();
