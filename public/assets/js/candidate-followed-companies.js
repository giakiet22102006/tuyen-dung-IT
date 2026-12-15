/**
 * Candidate Followed Companies Page — AJAX unfollow company handler.
 */
(function () {
  "use strict";

  function initFollowedCompanies() {
    document.querySelectorAll(".unfollow-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const companyId = btn.getAttribute("data-id");
        const companyName = btn.getAttribute("data-name");
        if (!window.confirm(`Bạn có chắc muốn bỏ theo dõi ${companyName}?`)) return;

        try {
          const data = await window.itjFetchJson(`/companies/${encodeURIComponent(companyId)}/follow`, {
            method: "POST",
          });
          if (data && data.success) {
            const card = document.getElementById(`company-card-${companyId}`);
            if (card) {
              card.style.opacity = "0";
              setTimeout(() => card.remove(), 300);
            }
          } else if (window.showToast) {
            window.showToast((data && data.message) || "Lỗi xử lý", "error");
          }
        } catch (err) {
          if (err && err.status === 401) {
            window.location.href = "/candidate/login?next=" + encodeURIComponent(window.location.pathname);
            return;
          }
          if (window.showToast) {
            window.showToast((err && err.message) || "Không thể kết nối đến máy chủ.", "error");
          }
        }
      });
    });
  }

  document.addEventListener("DOMContentLoaded", initFollowedCompanies);
})();
