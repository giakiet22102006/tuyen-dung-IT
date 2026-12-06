// public/assets/js/admin-employer-detail.js
(function () {
  "use strict";

  function renderModerationSuccess(box, d) {
    const isSafe = Boolean(d.isSafe);
    const defaultScore = isSafe ? 95 : 30;
    const score = typeof d.score === "number" ? d.score : defaultScore;
    const flags = Array.isArray(d.flags) && d.flags.length ? " • Cảnh báo: " + d.flags.join(", ") : "";
    box.className = isSafe
      ? "mt-[8px] p-[10px] rounded-[6px] text-[12.5px] border bg-emerald-50 border-emerald-200 text-emerald-900"
      : "mt-[8px] p-[10px] rounded-[6px] text-[12.5px] border bg-rose-50 border-rose-200 text-rose-900";
    box.textContent =
      (isSafe ? "✅ An toàn" : "⚠️ Nghi vấn rủi ro") +
      " (Điểm: " +
      score +
      "/100)" +
      flags +
      " — " +
      (d.assessment || "");
  }

  function initAdminEmployerDetail() {
    const $id = (id) => (window.$id ? window.$id(id) : document.getElementById(id));

    document.querySelectorAll(".btn-ai-moderate-job").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const jobId = btn.getAttribute("data-job-id");
        const box = $id("aiModResult-" + jobId);
        if (!jobId || !box) return;

        btn.disabled = true;
        box.className =
          "mt-[8px] p-[10px] rounded-[6px] text-[12.5px] border bg-blue-50 border-blue-200 text-blue-800";
        box.textContent = "🤖 AI đang phân tích mức độ an toàn của tin tuyển dụng...";

        try {
          const json = await window.itjFetchJson("/api/ai/moderate-job/" + encodeURIComponent(jobId), {
            method: "POST",
            body: JSON.stringify({}),
          });

          if (!json.success || !json.data) {
            throw new Error((json && json.message) || "Không thể kiểm duyệt tin tuyển dụng lúc này.");
          }

          renderModerationSuccess(box, json.data);
        } catch (err) {
          box.className =
            "mt-[8px] p-[10px] rounded-[6px] text-[12.5px] border bg-amber-50 border-amber-200 text-amber-900";
          box.textContent = "Lỗi AI Kiểm duyệt: " + ((err && err.message) || "Vui lòng thử lại sau.");
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAdminEmployerDetail);
  } else {
    initAdminEmployerDetail();
  }
})();
