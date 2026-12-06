// public/assets/js/manage-cv.js
(function () {
  "use strict";

  const $id = (id) => (window.$id ? window.$id(id) : document.getElementById(id));
  const toast = (msg, type = "error") => {
    if (typeof window.showToast === "function") {
      window.showToast(msg, type);
    }
  };

  function bindReasonChips(chipButtons, reasonInput) {
    chipButtons.forEach((chip) => {
      chip.addEventListener("click", () => {
        const val = chip.getAttribute("data-reason");
        if (reasonInput) reasonInput.value = val;
        chipButtons.forEach((c) => {
          c.classList.remove("bg-[#FF5100]", "text-white", "border-[#FF5100]");
          c.classList.add("bg-gray-100", "text-gray-700", "border-gray-200");
        });
        chip.classList.remove("bg-gray-100", "text-gray-700", "border-gray-200");
        chip.classList.add("bg-[#FF5100]", "text-white", "border-[#FF5100]");
      });
    });
  }

  function initRejectModal() {
    const modal = $id("modalRejectCv");
    const form = $id("formRejectCv");
    const info = $id("rejectModalCandidateInfo");
    const emailNotice = $id("rejectEmailNoticeLabel");
    const reasonInput = $id("rejectReason");
    const noteTextarea = $id("rejectNote");
    const btnClose = $id("btnCloseRejectModal");
    const btnCancel = $id("btnCancelRejectModal");
    const btnAiDraft = $id("btnAiDraftReject");
    const aiSpin = $id("aiDraftRejectSpin");
    const chipButtons = document.querySelectorAll("#rejectReasonChips .chip-reason");
    let currentAppId = "";

    function readRejectData(btn) {
      return {
        id: btn.getAttribute("data-id") || "",
        name: btn.getAttribute("data-name") || "Ứng viên",
        email: btn.getAttribute("data-email") || "",
        job: btn.getAttribute("data-job") || "",
        reason: btn.getAttribute("data-reason") || "Chưa đáp ứng đủ số năm kinh nghiệm theo yêu cầu",
        note: btn.getAttribute("data-note") || "",
      };
    }

    function openModal(btn) {
      const d = readRejectData(btn);
      currentAppId = d.id;
      const emailPart = d.email ? " (" + d.email + ")" : "";
      const jobPart = d.job ? " - " + d.job : "";

      if (form) form.action = "/employer/cvs/" + encodeURIComponent(currentAppId) + "/status";
      if (info) info.textContent = "Ứng viên: " + d.name + emailPart + jobPart;
      if (emailNotice) emailNotice.textContent = "Gửi email thông báo kết quả & lý do từ chối đến ứng viên" + emailPart;
      if (reasonInput) reasonInput.value = d.reason;
      if (noteTextarea) noteTextarea.value = d.note;

      if (modal) {
        modal.classList.remove("hidden");
        modal.classList.add("flex");
      }
    }

    function closeModal() {
      if (!modal) return;
      modal.classList.add("hidden");
      modal.classList.remove("flex");
    }

    document.querySelectorAll(".btn-open-reject").forEach((btn) => {
      btn.addEventListener("click", () => openModal(btn));
    });
    if (btnClose) btnClose.addEventListener("click", closeModal);
    if (btnCancel) btnCancel.addEventListener("click", closeModal);
    bindReasonChips(chipButtons, reasonInput);

    if (!btnAiDraft) return;
    btnAiDraft.addEventListener("click", async () => {
      if (!currentAppId) return;
      btnAiDraft.disabled = true;
      if (aiSpin) aiSpin.classList.remove("hidden");

      try {
        const data = await window.itjFetchJson(
          "/employer/cvs/" + encodeURIComponent(currentAppId) + "/ai-draft-rejection",
          {
            method: "POST",
            body: JSON.stringify({
              reasonType: reasonInput ? reasonInput.value : "",
              customNote: noteTextarea ? noteTextarea.value : "",
            }),
          }
        );
        if (data.success) {
          if (data.reason && reasonInput) reasonInput.value = data.reason;
          if (data.content && noteTextarea) noteTextarea.value = data.content;
          toast("Đã soạn lời nhắn từ chối lịch sự bằng AI.", "success");
        } else {
          toast(data.message || "Không thể tạo lời nhắn bằng AI.", "error");
        }
      } catch (err) {
        toast((err && err.message) || "Có lỗi xảy ra khi tạo lời nhắn bằng AI.", "error");
      } finally {
        btnAiDraft.disabled = false;
        if (aiSpin) aiSpin.classList.add("hidden");
      }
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
