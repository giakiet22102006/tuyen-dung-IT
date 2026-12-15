// public/assets/js/manage-cv.js
(function () {
  "use strict";

  const $id = (id) => (window.$id ? window.$id(id) : document.getElementById(id));
  const toast = (msg, type = "error") => {
    if (typeof window.showToast === "function") {
      window.showToast(msg, type);
    }
  };

  function initRejectModal() {
    if (typeof window.itjInitRejectCvModal !== "function") return;
    const form = $id("formRejectCv");
    const info = $id("rejectModalCandidateInfo");
    const emailNotice = $id("rejectEmailNoticeLabel");
    const reasonInput = $id("rejectReason");
    const noteTextarea = $id("rejectNote");
    let currentAppId = "";

    const ctrl = window.itjInitRejectCvModal({ getApplicationId: () => currentAppId });

    function openModal(btn) {
      currentAppId = btn.getAttribute("data-id") || "";
      const name = btn.getAttribute("data-name") || "Ứng viên";
      const email = btn.getAttribute("data-email") || "";
      const job = btn.getAttribute("data-job") || "";
      const emailPart = email ? " (" + email + ")" : "";
      const jobPart = job ? " - " + job : "";

      if (form) form.action = "/employer/cvs/" + encodeURIComponent(currentAppId) + "/status";
      if (info) info.textContent = "Ứng viên: " + name + emailPart + jobPart;
      if (emailNotice) emailNotice.textContent = "Gửi email thông báo kết quả & lý do từ chối đến ứng viên" + emailPart;
      if (reasonInput) reasonInput.value = btn.getAttribute("data-reason") || "Chưa đáp ứng đủ số năm kinh nghiệm theo yêu cầu";
      if (noteTextarea) noteTextarea.value = btn.getAttribute("data-note") || "";
      ctrl.open();
    }

    document.querySelectorAll(".btn-open-reject").forEach((btn) => {
      btn.addEventListener("click", () => openModal(btn));
    });
  }

  function initBulkCvSelection() {
    const selectAllCheckbox = $id("cvSelectAll");
    const cardCheckboxes = Array.from(document.querySelectorAll(".cv-select-checkbox"));
    const selectedCountBadge = $id("cvSelectedCount");
    const bulkIdsInput = $id("bulkApplicationIds");
    const bulkSubmitBtn = $id("btnBulkStatusSubmit");
    const bulkForm = $id("formBulkCvStatus");

    function syncBulkSelection() {
      const selectedIds = cardCheckboxes
        .filter((cb) => cb.checked)
        .map((cb) => cb.value)
        .filter(Boolean);

      if (selectedCountBadge) selectedCountBadge.textContent = selectedIds.length + " đã chọn";
      if (bulkIdsInput) bulkIdsInput.value = selectedIds.join(",");
      if (bulkSubmitBtn) bulkSubmitBtn.disabled = selectedIds.length === 0;
      if (selectAllCheckbox) {
        selectAllCheckbox.checked = cardCheckboxes.length > 0 && selectedIds.length === cardCheckboxes.length;
        selectAllCheckbox.indeterminate = selectedIds.length > 0 && selectedIds.length < cardCheckboxes.length;
      }
    }

    if (selectAllCheckbox) {
      selectAllCheckbox.addEventListener("change", () => {
        const checked = selectAllCheckbox.checked;
        cardCheckboxes.forEach((cb) => {
          cb.checked = checked;
        });
        syncBulkSelection();
      });
    }

    cardCheckboxes.forEach((cb) => cb.addEventListener("change", syncBulkSelection));

    if (bulkForm) {
      bulkForm.addEventListener("submit", (e) => {
        syncBulkSelection();
        if (!bulkIdsInput || !bulkIdsInput.value) {
          e.preventDefault();
          toast("Vui lòng chọn ít nhất 1 hồ sơ ứng viên.", "error");
        }
      });
    }

    syncBulkSelection();
  }

  function initManageCv() {
    initRejectModal();
    initBulkCvSelection();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initManageCv);
  } else {
    initManageCv();
  }
})();
