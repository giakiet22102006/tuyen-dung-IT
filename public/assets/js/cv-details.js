// public/assets/js/cv-details.js
(function () {
  "use strict";

  const $id = (id) => (window.$id ? window.$id(id) : document.getElementById(id));
  const toast = (msg, type = "error") => {
    if (typeof window.showToast === "function") {
      window.showToast(msg, type);
    }
  };

  function toggleModal(modalEl, open) {
    if (!modalEl) return;
    modalEl.classList.toggle("hidden", !open);
    modalEl.classList.toggle("flex", open);
  }

  function toLocalYmd(d) {
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + m + "-" + day;
  }

  function initScheduleModal() {
    const modalSchedule = $id("scheduleInterviewModal");
    const schedLocationType = $id("schedLocationType");
    const schedOnlineGroup = $id("schedOnlineGroup");
    const schedOfflineGroup = $id("schedOfflineGroup");
    const schedDateInput = $id("schedDateInput");
    const schedMeetingLink = $id("schedMeetingLink");

    if (schedDateInput && !schedDateInput.value) {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      schedDateInput.value = toLocalYmd(tomorrow);
    }
    if (schedDateInput && !schedDateInput.min) {
      schedDateInput.min = toLocalYmd(new Date());
    }

    ["btnOpenScheduleModal", "btnOpenScheduleAgain", "btnOpenScheduleFromLegacy"].forEach((id) => {
      const btn = $id(id);
      if (btn) btn.addEventListener("click", () => toggleModal(modalSchedule, true));
    });
    ["btnCloseScheduleModal", "btnCancelScheduleModal"].forEach((id) => {
      const btn = $id(id);
      if (btn) btn.addEventListener("click", () => toggleModal(modalSchedule, false));
    });

    if (!schedLocationType) return;
    schedLocationType.addEventListener("change", () => {
      const isOnline = schedLocationType.value === "online";
      if (schedOnlineGroup) schedOnlineGroup.classList.toggle("hidden", !isOnline);
      if (schedOfflineGroup) schedOfflineGroup.classList.toggle("hidden", isOnline);
      if (!isOnline && schedMeetingLink) schedMeetingLink.value = "";
    });
  }

  function initScorecardRating(applicationId) {
    const starContainer = $id("starRatingContainer");
    const ratingText = $id("ratingText");
    const ratingStatus = $id("ratingStatus");
    if (!starContainer || !applicationId) return;

    function notify(message, type) {
      toast(message, type);
      if (!ratingStatus) return;
      ratingStatus.textContent = message;
      ratingStatus.classList.remove("hidden", "text-emerald-600", "text-red-600");
      ratingStatus.classList.add(type === "success" ? "text-emerald-600" : "text-red-600");
    }

    const stars = starContainer.querySelectorAll(".star-btn");
    const paintStars = (val) => {
      stars.forEach((starEl) => {
        const starVal = parseInt(starEl.getAttribute("data-value"), 10);
        const on = starVal <= val;
        starEl.classList.toggle("text-amber-400", on);
        starEl.classList.toggle("text-gray-300", !on);
        starEl.setAttribute("aria-checked", starVal === val ? "true" : "false");
      });
    };

    const submitRating = async (s) => {
      const val = parseInt(s.getAttribute("data-value"), 10);
      if (!Number.isInteger(val) || val < 1 || val > 5) {
        notify("Giá trị đánh giá không hợp lệ.", "error");
        return;
      }
      const previous = parseInt(starContainer.getAttribute("data-current-rating"), 10) || 0;
      paintStars(val);

      try {
        const data = await window.itjFetchJson(`/employer/cvs/${encodeURIComponent(applicationId)}/rating`, {
          method: "POST",
          body: JSON.stringify({ rating: val }),
        });
        if (data.success) {
          starContainer.setAttribute("data-current-rating", String(data.rating));
          if (ratingText) ratingText.textContent = data.rating + "/5 sao";
          notify(data.message || "Đã cập nhật đánh giá " + val + " sao.", "success");
        } else {
          paintStars(previous);
          notify(data.message || "Không thể lưu đánh giá.", "error");
        }
      } catch (err) {
        paintStars(previous);
        notify((err && err.message) || "Lỗi kết nối máy chủ, chưa lưu được đánh giá.", "error");
      }
    };

    stars.forEach((s) => {
      s.addEventListener("click", () => submitRating(s));
      s.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          submitRating(s);
        }
      });
    });
  }

  function buildAiInviteDraftPayload() {
    const schedLocationType = $id("schedLocationType");
    const schedDateInput = $id("schedDateInput");
    const schedTimeInput = $id("schedTimeInput");
    const schedMeetingLink = $id("schedMeetingLink");
    const schedLocationAddress = $id("schedLocationAddress");
    const schedNotesInput = $id("schedNotesInput");

    const isOnline = !schedLocationType || schedLocationType.value === "online";
    const formattedDate = [schedTimeInput ? schedTimeInput.value : "", schedDateInput ? schedDateInput.value : ""]
      .filter(Boolean)
      .join(" ngày ");
    const locationVal = isOnline
      ? (schedMeetingLink && schedMeetingLink.value.trim()) || "Phỏng vấn trực tuyến (Online Meeting)"
      : (schedLocationAddress && schedLocationAddress.value.trim()) || "Trực tiếp tại văn phòng công ty";

    return {
      interviewType: isOnline ? "Phỏng vấn trực tuyến (Online)" : "Phỏng vấn trực tiếp tại văn phòng",
      interviewDate: formattedDate,
      location: locationVal,
      notes: schedNotesInput ? schedNotesInput.value : "",
    };
  }

  function initAiInviteDraft(applicationId) {
    const btnAiDraft = $id("btnAiDraftInvite");
    const aiSpin = $id("aiDraftSpin");
    const textareaContent = $id("schedEmailContent");
    const inputSubject = $id("schedEmailSubject");
    if (!btnAiDraft || !applicationId) return;

    btnAiDraft.addEventListener("click", async () => {
      btnAiDraft.disabled = true;
      if (aiSpin) aiSpin.classList.remove("hidden");

      try {
        const data = await window.itjFetchJson(`/employer/cvs/${encodeURIComponent(applicationId)}/ai-draft-invite`, {
          method: "POST",
          body: JSON.stringify(buildAiInviteDraftPayload()),
        });
        if (data.success) {
          if (data.subject && inputSubject) inputSubject.value = data.subject;
          if (data.content && textareaContent) textareaContent.value = data.content;
          toast("Đã soạn thảo thư mời bằng AI.", "success");
        } else {
          toast(data.message || "Không thể tạo thư mời bằng AI.", "error");
        }
      } catch (err) {
        toast((err && err.message) || "Có lỗi xảy ra khi tạo thư mời bằng AI.", "error");
      } finally {
        btnAiDraft.disabled = false;
        if (aiSpin) aiSpin.classList.add("hidden");
      }
    });
  }

  function initRejectCvModal(applicationId) {
    const modalReject = $id("modalRejectCv");
    const rejectReasonInput = $id("rejectReason");
    const rejectNoteTextarea = $id("rejectNote");
    const btnAiDraftReject = $id("btnAiDraftReject");
    const aiDraftRejectSpin = $id("aiDraftRejectSpin");
    const chipButtons = document.querySelectorAll("#rejectReasonChips .chip-reason");

    ["btnOpenRejectModal", "btnOpenRejectModalAgain"].forEach((id) => {
      const btn = $id(id);
      if (btn) btn.addEventListener("click", () => toggleModal(modalReject, true));
    });
    ["btnCloseRejectModal", "btnCancelRejectModal"].forEach((id) => {
      const btn = $id(id);
      if (btn) btn.addEventListener("click", () => toggleModal(modalReject, false));
    });

    chipButtons.forEach((chip) => {
      chip.addEventListener("click", () => {
        if (rejectReasonInput) rejectReasonInput.value = chip.getAttribute("data-reason");
        chipButtons.forEach((c) => {
          c.classList.remove("bg-[#FF5100]", "text-white", "border-[#FF5100]");
          c.classList.add("bg-gray-100", "text-gray-700", "border-gray-200");
        });
        chip.classList.remove("bg-gray-100", "text-gray-700", "border-gray-200");
        chip.classList.add("bg-[#FF5100]", "text-white", "border-[#FF5100]");
      });
    });

    if (!btnAiDraftReject || !applicationId) return;
    btnAiDraftReject.addEventListener("click", async () => {
      btnAiDraftReject.disabled = true;
      if (aiDraftRejectSpin) aiDraftRejectSpin.classList.remove("hidden");

      try {
        const data = await window.itjFetchJson(`/employer/cvs/${encodeURIComponent(applicationId)}/ai-draft-rejection`, {
          method: "POST",
          body: JSON.stringify({
            reasonType: rejectReasonInput ? rejectReasonInput.value : "",
            customNote: rejectNoteTextarea ? rejectNoteTextarea.value : "",
          }),
        });
        if (data.success) {
          if (data.reason && rejectReasonInput) rejectReasonInput.value = data.reason;
          if (data.content && rejectNoteTextarea) rejectNoteTextarea.value = data.content;
          toast("Đã soạn lời nhắn từ chối lịch sự bằng AI.", "success");
        } else {
          toast(data.message || "Không thể tạo lời nhắn từ chối.", "error");
        }
      } catch (err) {
        toast((err && err.message) || "Có lỗi xảy ra khi tạo lời nhắn bằng AI.", "error");
      } finally {
        btnAiDraftReject.disabled = false;
        if (aiDraftRejectSpin) aiDraftRejectSpin.classList.add("hidden");
      }
    });
  }

  function initCvDetails() {
    const rootEl = $id("cvDetailsRoot");
    const starContainer = $id("starRatingContainer");
    const applicationId =
      (rootEl && rootEl.getAttribute("data-application-id")) ||
      (starContainer && starContainer.getAttribute("data-application-id")) ||
      "";

    if (applicationId && typeof window.initAiCvScreening === "function") {
      window.initAiCvScreening(applicationId);
    }

    initScheduleModal();
    initScorecardRating(applicationId);
    initAiInviteDraft(applicationId);
    initRejectCvModal(applicationId);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initCvDetails);
  } else {
    initCvDetails();
  }
})();
