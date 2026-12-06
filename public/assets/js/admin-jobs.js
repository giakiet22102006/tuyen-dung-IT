// public/assets/js/admin-jobs.js
(function () {
  "use strict";

  const BULK_ACTION_LABELS = {
    delete: "xóa mềm",
    hide: "ẩn",
  };

  function getCsrfHeaderToken() {
    const meta = document.querySelector('meta[name="csrf-token"]');
    if (meta && meta.getAttribute("content")) {
      return meta.getAttribute("content");
    }
    return typeof window.getCsrfToken === "function" ? window.getCsrfToken() : "";
  }

  function notifyUser(message, type) {
    if (typeof window.showToast === "function") {
      window.showToast(message, type);
    } else if (type === "warning") {
      window.alert(message);
    }
  }

  function confirmBulkJobSubmit(selected, clickedAction) {
    if (selected.length === 0) {
      notifyUser("Vui lòng chọn ít nhất một tin tuyển dụng.", "warning");
      return false;
    }
    if (selected.length > 50) {
      notifyUser("Chỉ cho phép thao tác hàng loạt tối đa 50 tin mỗi lần.", "warning");
      return false;
    }
    const actionLabel = BULK_ACTION_LABELS[clickedAction] || "hiển thị lại";
    return window.confirm("Bạn có chắc chắn muốn " + actionLabel + " " + selected.length + " tin tuyển dụng đã chọn?");
  }

  function initBulkSelection() {
    const selectAll = document.getElementById("selectAllJobs");
    const bulkForm = document.getElementById("bulkJobsForm");
    const bulkIdsInput = document.getElementById("bulkJobIdsInput");
    const countBadge = document.getElementById("selectedJobsCount");
    const checkboxes = Array.from(document.querySelectorAll(".job-item-checkbox"));
    if (!bulkForm || !bulkIdsInput) return;

    const getSelectedIds = () => checkboxes.filter((cb) => cb.checked).map((cb) => cb.value);

    function syncSelectedUi() {
      const selected = getSelectedIds();
      bulkIdsInput.value = selected.join(",");
      if (countBadge) {
        countBadge.textContent = selected.length + " tin đã chọn";
        countBadge.classList.toggle("hidden", selected.length === 0);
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
    checkboxes.forEach((cb) => cb.addEventListener("change", syncSelectedUi));

    let clickedAction = "";
    bulkForm.querySelectorAll("button[data-bulk-action]").forEach((btn) => {
      btn.addEventListener("click", () => {
        clickedAction = btn.getAttribute("data-bulk-action") || "";
      });
    });

    bulkForm.addEventListener("submit", (e) => {
      const selected = getSelectedIds();
      if (!confirmBulkJobSubmit(selected, clickedAction)) {
        e.preventDefault();
        return;
      }
      bulkIdsInput.value = selected.join(",");
    });
  }

  function renderModLoading(modalBody) {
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

  function buildFlagsBox(flags) {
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
    return flagsBox;
  }

  function renderModVerdict(modalBody, data) {
    if (!modalBody) return;
    const isSafe = Boolean(data && data.isSafe);
    const defaultScore = isSafe ? 95 : 30;
    const score = typeof data.score === "number" ? data.score : defaultScore;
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
      modalBody.appendChild(buildFlagsBox(flags));
    }

    const detail = document.createElement("div");
    detail.className = "p-[12px] rounded-[8px] bg-gray-50 border border-gray-200 text-[13.5px] leading-relaxed text-[#374151]";
    detail.textContent = assessment;
    modalBody.appendChild(detail);

    notifyUser((isSafe ? "AI: Tin an toàn (" : "AI: Nghi vấn rủi ro (") + score + "/100)", isSafe ? "success" : "warning");
  }

  function renderModError(modalBody, message) {
    if (!modalBody) return;
    modalBody.textContent = "";
    const box = document.createElement("div");
    box.className = "p-[14px] rounded-[8px] border bg-amber-50 border-amber-200 text-amber-900 text-[13.5px]";
    box.textContent = "Lỗi AI Kiểm duyệt: " + (message || "Vui lòng thử lại sau.");
    modalBody.appendChild(box);
    notifyUser("Lỗi AI Kiểm duyệt: " + (message || "Vui lòng thử lại."), "error");
  }

  async function requestJobModeration(jobId) {
    const res = await fetch("/api/ai/moderate-job/" + encodeURIComponent(jobId), {
      method: "POST",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Requested-With": "XMLHttpRequest",
        "x-csrf-token": getCsrfHeaderToken(),
      },
      body: JSON.stringify({}),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json || !json.success || !json.data) {
      throw new Error((json && json.message) || "Không thể kiểm duyệt tin tuyển dụng lúc này.");
    }
    return json.data;
  }

  function initAiModeration() {
    const modal = document.getElementById("aiJobModerationModal");
    const modalTitle = document.getElementById("aiModModalJobTitle");
    const modalBody = document.getElementById("aiModModalBody");
    const closeBtn = document.getElementById("btnCloseAiModModal");
    const dismissBtn = document.getElementById("btnDismissAiModModal");

    const openModal = (titleText) => {
      if (!modal) return;
      if (modalTitle) modalTitle.textContent = titleText || "";
      modal.classList.remove("hidden");
      modal.classList.add("flex");
    };

    const closeModal = () => {
      if (!modal) return;
      modal.classList.add("hidden");
      modal.classList.remove("flex");
    };

    if (closeBtn) closeBtn.addEventListener("click", closeModal);
    if (dismissBtn) dismissBtn.addEventListener("click", closeModal);
    if (modal) {
      modal.addEventListener("click", (e) => {
        if (e.target === modal) closeModal();
      });
    }

    document.querySelectorAll(".btn-ai-moderate-job").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const jobId = btn.getAttribute("data-job-id");
        if (!jobId) return;

        btn.disabled = true;
        openModal(btn.getAttribute("data-job-title") || "");
        renderModLoading(modalBody);

        try {
          const verdict = await requestJobModeration(jobId);
          renderModVerdict(modalBody, verdict);
        } catch (err) {
          renderModError(modalBody, err && err.message);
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
