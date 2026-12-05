// public/assets/js/admin-jobs.js
(function () {
  "use strict";

  function getCsrfHeaderToken() {
    const meta = document.querySelector('meta[name="csrf-token"]');
    if (meta && meta.getAttribute("content")) {
      return meta.getAttribute("content");
    }
    return typeof window.getCsrfToken === "function" ? window.getCsrfToken() : "";
  }

  function initBulkSelection() {
    const selectAll = document.getElementById("selectAllJobs");
    const bulkForm = document.getElementById("bulkJobsForm");
    const bulkIdsInput = document.getElementById("bulkJobIdsInput");
    const countBadge = document.getElementById("selectedJobsCount");
    const checkboxes = Array.from(document.querySelectorAll(".job-item-checkbox"));

    if (!bulkForm || !bulkIdsInput) return;

    function getSelectedIds() {
      return checkboxes.filter((cb) => cb.checked).map((cb) => cb.value);
    }

    function syncSelectedUi() {
      const selected = getSelectedIds();
      bulkIdsInput.value = selected.join(",");
      if (countBadge) {
        if (selected.length > 0) {
          countBadge.textContent = selected.length + " tin đã chọn";
          countBadge.classList.remove("hidden");
        } else {
          countBadge.classList.add("hidden");
        }
      }
      if (selectAll && checkboxes.length > 0) {
        selectAll.checked = selected.length === checkboxes.length;
      }
    }

    if (selectAll) {
      selectAll.addEventListener("change", () => {
        checkboxes.forEach((cb) => {
          cb.checked = selectAll.checked;
        });
        syncSelectedUi();
      });
    }

    checkboxes.forEach((cb) => {
      cb.addEventListener("change", syncSelectedUi);
    });

    let clickedAction = "";
    bulkForm.querySelectorAll("button[data-bulk-action]").forEach((btn) => {
      btn.addEventListener("click", () => {
        clickedAction = btn.getAttribute("data-bulk-action") || "";
      });
    });

    bulkForm.addEventListener("submit", (e) => {
      const selected = getSelectedIds();
      if (selected.length === 0) {
        e.preventDefault();
        if (typeof window.showToast === "function") {
          window.showToast("Vui lòng chọn ít nhất một tin tuyển dụng.", "warning");
        } else {
          window.alert("Vui lòng chọn ít nhất một tin tuyển dụng.");
        }
        return;
      }

      if (selected.length > 50) {
        e.preventDefault();
        if (typeof window.showToast === "function") {
          window.showToast("Chỉ cho phép thao tác hàng loạt tối đa 50 tin mỗi lần.", "warning");
        }
        return;
      }

      const actionLabel =
        clickedAction === "delete"
          ? "xóa mềm"
          : clickedAction === "hide"
            ? "ẩn"
            : "hiển thị lại";

      if (!window.confirm("Bạn có chắc chắn muốn " + actionLabel + " " + selected.length + " tin tuyển dụng đã chọn?")) {
        e.preventDefault();
        return;
      }

      bulkIdsInput.value = selected.join(",");
    });
  }

  function initAiModeration() {
    const modal = document.getElementById("aiJobModerationModal");
    const modalTitle = document.getElementById("aiModModalJobTitle");
    const modalBody = document.getElementById("aiModModalBody");
    const closeBtn = document.getElementById("btnCloseAiModModal");
    const dismissBtn = document.getElementById("btnDismissAiModModal");

    function openModal(titleText) {
      if (!modal) return;
      if (modalTitle) modalTitle.textContent = titleText || "";
      modal.classList.remove("hidden");
      modal.classList.add("flex");
    }

    function closeModal() {
      if (!modal) return;
      modal.classList.add("hidden");
      modal.classList.remove("flex");
    }

    if (closeBtn) closeBtn.addEventListener("click", closeModal);
    if (dismissBtn) dismissBtn.addEventListener("click", closeModal);
    if (modal) {
      modal.addEventListener("click", (e) => {
        if (e.target === modal) closeModal();
      });
    }

    function renderLoading() {
      if (!modalBody) return;
      modalBody.textContent = "";
      const wrapper = document.createElement("div");
      wrapper.className = "py-[24px] text-center space-y-[8px]";
      const spinner = document.createElement("i");
      spinner.className = "fa-solid fa-circle-notch fa-spin text-indigo-600 text-[28px]";
      const text = document.createElement("p");
      text.className = "text-[14px] font-[500] text-[#374151]";
      text.textContent = "🤖 AI đang phân tích nội dung và mức độ an toàn của tin tuyển dụng...";
      wrapper.appendChild(spinner);
      wrapper.appendChild(text);
      modalBody.appendChild(wrapper);
    }

    function renderVerdict(data) {
      if (!modalBody) return;
      const isSafe = Boolean(data && data.isSafe);
      const score = typeof data.score === "number" ? data.score : isSafe ? 95 : 30;
      const flags = Array.isArray(data.flags) ? data.flags : [];
      const assessment = (data && data.assessment) || "Không có nhận xét chi tiết.";

      modalBody.textContent = "";

      const banner = document.createElement("div");
      banner.className = isSafe
        ? "p-[14px] rounded-[8px] border bg-emerald-50 border-emerald-200 text-emerald-900 font-[600]"
        : "p-[14px] rounded-[8px] border bg-rose-50 border-rose-200 text-rose-900 font-[600]";
      banner.textContent =
        (isSafe ? "✅ Tin tuyển dụng an toàn" : "⚠️ Phát hiện dấu hiệu nghi vấn / vi phạm") +
        " — Điểm tin cậy: " +
        score +
        "/100";
      modalBody.appendChild(banner);

      if (flags.length > 0) {
        const flagsBox = document.createElement("div");
        flagsBox.className = "p-[12px] rounded-[8px] bg-amber-50 border border-amber-200";
        const flagsTitle = document.createElement("div");
        flagsTitle.className = "text-[12.5px] font-[700] text-amber-900 mb-[6px]";
        flagsTitle.textContent = "Cảnh báo phát hiện:";
        flagsBox.appendChild(flagsTitle);

        const ul = document.createElement("ul");
        ul.className = "list-disc pl-[18px] text-[13px] text-amber-900 space-y-[3px]";
        flags.forEach((f) => {
          const li = document.createElement("li");
          li.textContent = String(f);
          ul.appendChild(li);
        });
        flagsBox.appendChild(ul);
        modalBody.appendChild(flagsBox);
      }

      const detail = document.createElement("div");
      detail.className = "p-[12px] rounded-[8px] bg-gray-50 border border-gray-200 text-[13.5px] leading-relaxed text-[#374151]";
      detail.textContent = assessment;
      modalBody.appendChild(detail);

      if (typeof window.showToast === "function") {
        window.showToast(
          (isSafe ? "AI: Tin an toàn (" : "AI: Nghi vấn rủi ro (") + score + "/100)",
          isSafe ? "success" : "warning"
        );
      }
    }

    function renderError(message) {
      if (!modalBody) return;
      modalBody.textContent = "";
      const box = document.createElement("div");
      box.className = "p-[14px] rounded-[8px] border bg-amber-50 border-amber-200 text-amber-900 text-[13.5px]";
      box.textContent = "Lỗi AI Kiểm duyệt: " + (message || "Vui lòng thử lại sau.");
      modalBody.appendChild(box);
      if (typeof window.showToast === "function") {
        window.showToast("Lỗi AI Kiểm duyệt: " + (message || "Vui lòng thử lại."), "error");
      }
    }

    document.querySelectorAll(".btn-ai-moderate-job").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const jobId = btn.getAttribute("data-job-id");
        const jobTitle = btn.getAttribute("data-job-title") || "";
        if (!jobId) return;

        btn.disabled = true;
        openModal(jobTitle);
        renderLoading();

        try {
          const csrfToken = getCsrfHeaderToken();
          const res = await fetch("/api/ai/moderate-job/" + encodeURIComponent(jobId), {
            method: "POST",
            credentials: "same-origin",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              "X-Requested-With": "XMLHttpRequest",
              "x-csrf-token": csrfToken,
            },
            body: JSON.stringify({}),
          });

          const json = await res.json().catch(() => null);
          if (!res.ok || !json || !json.success || !json.data) {
            throw new Error((json && json.message) || "Không thể kiểm duyệt tin tuyển dụng lúc này.");
          }

          renderVerdict(json.data);
        } catch (err) {
          renderError(err && err.message);
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  function init() {
    initBulkSelection();
    initAiModeration();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
