// public/assets/js/admin-employer-detail.js
(function () {
  "use strict";

  function renderModerationSuccess(box, d) {
    const { isSafe, score, flags, assessment } = window.itjNormalizeModerationVerdict(d);
    const flagsText = flags.length ? " • Cảnh báo: " + flags.join(", ") : "";
    box.className = isSafe
      ? "mt-[8px] p-[10px] rounded-[6px] text-[12.5px] border bg-emerald-50 border-emerald-200 text-emerald-900"
      : "mt-[8px] p-[10px] rounded-[6px] text-[12.5px] border bg-rose-50 border-rose-200 text-rose-900";
    box.textContent =
      (isSafe ? "✅ An toàn" : "⚠️ Nghi vấn rủi ro") +
      " (Điểm: " +
      score +
      "/100)" +
      flagsText +
      " — " +
      assessment;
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
          const verdict = await window.itjRequestJobModeration(jobId);
          renderModerationSuccess(box, verdict);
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
