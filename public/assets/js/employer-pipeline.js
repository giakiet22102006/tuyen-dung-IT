/**
 * Employer Hiring Pipeline (Kanban ATS) — Drag & Drop + Quick Select with rollback & rejection modal.
 */
(function () {
  "use strict";

  const STATUS_KEYS = ["pending", "approved", "interviewing", "offered", "hired", "rejected"];
  const STATUS_LABELS = {
    pending: "Chờ duyệt",
    approved: "Phù hợp",
    interviewing: "Phỏng vấn",
    offered: "Offer",
    hired: "Đã tuyển",
    rejected: "Từ chối",
  };
  const DEFAULT_REJECT_REASON = "Chưa phù hợp với yêu cầu vị trí tại thời điểm này";

  function notify(message, type) {
    if (typeof window.showToast === "function") {
      window.showToast(message, type);
    }
  }

  function updateCounters() {
    STATUS_KEYS.forEach((st) => {
      const countEl = document.getElementById(`count-${st}`);
      const cards = document.querySelectorAll(`.kanban-col[data-status="${st}"] .kanban-card`);
      if (countEl) countEl.textContent = cards.length;
    });
  }

  function snapshotCard(card) {
    return {
      parent: card.parentElement,
      next: card.nextElementSibling,
      status: card.closest(".kanban-col")?.getAttribute("data-status") || "pending",
    };
  }

  function rollbackCard(card, snap) {
    if (!snap || !snap.parent) return;
    if (snap.next && snap.next.parentElement === snap.parent) {
      snap.parent.insertBefore(card, snap.next);
    } else {
      snap.parent.appendChild(card);
    }
    const sel = card.querySelector(".status-quick-select");
    if (sel) sel.value = snap.status;
    updateCounters();
  }

  function askRejectionReason() {
    return new Promise((resolve) => {
      const modal = document.getElementById("pipelineRejectModal");
      const input = document.getElementById("pipelineRejectReasonInput");
      const btnCancel = document.getElementById("btnCancelPipelineReject");
      const btnConfirm = document.getElementById("btnConfirmPipelineReject");
      if (!modal || !input || !btnCancel || !btnConfirm) {
        resolve(null);
        return;
      }

      input.value = DEFAULT_REJECT_REASON;
      modal.classList.remove("hidden");
      modal.classList.add("flex");
      input.focus();

      function cleanup(result) {
        modal.classList.add("hidden");
        modal.classList.remove("flex");
        btnCancel.removeEventListener("click", onCancel);
        btnConfirm.removeEventListener("click", onConfirm);
        resolve(result);
      }

      function onCancel() {
        cleanup(null);
      }

      function onConfirm() {
        const trimmed = input.value.trim();
        if (!trimmed) {
          notify("Vui lòng nhập lý do từ chối.", "warning");
          input.focus();
          return;
        }
        cleanup(trimmed);
      }

      btnCancel.addEventListener("click", onCancel);
      btnConfirm.addEventListener("click", onConfirm);
    });
  }

  async function sendStatusUpdate(appId, status, extra, csrfToken) {
    try {
      const res = await fetch(`/employer/cvs/${appId}/status`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "X-Requested-With": "XMLHttpRequest",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify(Object.assign({ status }, extra || {})),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        notify(data.message || "Lỗi cập nhật trạng thái, đã hoàn tác thao tác.", "error");
        return false;
      }
      notify(data.message || `Đã chuyển sang vòng: ${STATUS_LABELS[status] || status}`, "success");
      return true;
    } catch {
      notify("Mất kết nối máy chủ, đã hoàn tác thao tác.", "error");
      return false;
    }
  }

  function isCardLocked(card) {
    if (!card) return true;
    return (
      card.getAttribute("draggable") === "false" ||
      card.getAttribute("data-locked") === "true" ||
      card.closest(".kanban-col")?.getAttribute("data-status") === "hired"
    );
  }

  async function moveCard(card, targetStatus, csrfToken) {
    const snap = snapshotCard(card);
    if (snap.status === "hired" || isCardLocked(card)) {
      notify("Hồ sơ đã ở trạng thái Đã tuyển nên không thể chuyển sang vòng khác.", "warning");
      rollbackCard(card, snap);
      return;
    }
    if (snap.status === targetStatus) return;
    const targetContainer = document.querySelector(`.kanban-col[data-status="${targetStatus}"] .cards-container`);
    if (!targetContainer) return;

    let extra = {};
    if (targetStatus === "rejected") {
      const reason = await askRejectionReason();
      if (!reason) {
        rollbackCard(card, snap);
        return;
      }
      extra = { rejectionReason: reason, sendEmail: "true" };
    }

    targetContainer.prepend(card);
    const sel = card.querySelector(".status-quick-select");
    if (sel) sel.value = targetStatus;
    updateCounters();

    const ok = await sendStatusUpdate(card.getAttribute("data-id"), targetStatus, extra, csrfToken);
    if (!ok) rollbackCard(card, snap);
  }

  function initEmployerPipeline() {
    const csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute("content");
    let draggedCard = null;

    document.querySelectorAll(".kanban-card").forEach((card) => {
      card.addEventListener("dragstart", (e) => {
        if (isCardLocked(card)) {
          e.preventDefault();
          return;
        }
        draggedCard = card;
        card.classList.add("opacity-50");
        e.dataTransfer.setData("text/plain", card.getAttribute("data-id"));
      });
      card.addEventListener("dragend", () => {
        card.classList.remove("opacity-50");
        draggedCard = null;
      });
    });

    document.querySelectorAll(".kanban-col").forEach((col) => {
      col.addEventListener("dragover", (e) => {
        e.preventDefault();
        col.classList.add("ring-2", "ring-[#0088FF]", "bg-blue-50/50");
      });
      col.addEventListener("dragleave", () => {
        col.classList.remove("ring-2", "ring-[#0088FF]", "bg-blue-50/50");
      });
      col.addEventListener("drop", async (e) => {
        e.preventDefault();
        col.classList.remove("ring-2", "ring-[#0088FF]", "bg-blue-50/50");
        if (!draggedCard) return;
        const card = draggedCard;
        await moveCard(card, col.getAttribute("data-status"), csrfToken);
      });
    });

    document.querySelectorAll(".status-quick-select").forEach((sel) => {
      sel.addEventListener("focus", () => {
        sel.dataset.prev = sel.value;
      });
      sel.addEventListener("change", async (e) => {
        const card = document.getElementById(`card-${sel.getAttribute("data-id")}`);
        const targetStatus = e.target.value;
        if (!card) return;
        sel.value = card.closest(".kanban-col")?.getAttribute("data-status") || sel.dataset.prev || "pending";
        await moveCard(card, targetStatus, csrfToken);
      });
    });
  }

  document.addEventListener("DOMContentLoaded", initEmployerPipeline);
})();
