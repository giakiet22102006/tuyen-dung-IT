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
    const csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute("content") || "";
    document.querySelectorAll(".form-remove-saved").forEach((form) => {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const savedId = form.getAttribute("data-saved-id");
        try {
          const res = await fetch(form.action, {
            method: "POST",
            headers: {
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
          const data = isJson ? await res.json() : null;
          if (data && data.success) {
            removeCardWithTransition(savedId);
          } else {
            form.submit();
          }
        } catch {
          form.submit();
        }
      });
    });
  }

  document.addEventListener("DOMContentLoaded", initSavedJobs);
})();
