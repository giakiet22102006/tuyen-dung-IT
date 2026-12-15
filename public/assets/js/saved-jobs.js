/**
 * Saved Jobs Page — AJAX remove saved job with graceful form fallback.
 */
(function () {
  "use strict";

  function removeCardWithTransition(savedId) {
    const card = document.getElementById(`saved-job-card-${savedId}`);
    if (!card) return;
    card.style.opacity = "0";
    setTimeout(() => {
      card.remove();
      const grid = document.getElementById("savedJobsGrid");
      if (grid && grid.children.length === 0) {
        window.location.reload();
      }
    }, 250);
  }

  function initSavedJobs() {
    document.querySelectorAll(".form-remove-saved").forEach((form) => {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const savedId = form.getAttribute("data-saved-id");
        try {
          const data = await window.itjFetchJson(form.action, {
            method: "POST",
          });
          if (data && data.success) {
            removeCardWithTransition(savedId);
          } else {
            form.submit();
          }
        } catch (err) {
          if (err && err.status === 401) {
            window.location.href = "/candidate/login?next=" + encodeURIComponent(window.location.pathname);
            return;
          }
          form.submit();
        }
      });
    });
  }

  document.addEventListener("DOMContentLoaded", initSavedJobs);
})();
