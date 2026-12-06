// public/assets/js/job-modals.js
// Quick-Apply Modal & Report Job Modal subsystems (extracted from main.js)

(function () {
  "use strict";

  const $id = (id) => (window.$id ? window.$id(id) : document.getElementById(id));
  const showToast = (msg, type) => {
    if (typeof window.showToast === "function") {
      window.showToast(msg, type);
    }
  };

  function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  }

  function bindQuickApplyDropzone(cvInput) {
    const dropzone = $id("dropzoneCvQuickApply");
    const filePreview = $id("quickApplyFilePreview");
    const fileNameSpan = $id("quickApplyFileName");
    const fileSizeSpan = $id("quickApplyFileSize");
    const dropzonePrompt = $id("dropzonePrompt");

    function handleFile(file) {
      if (!file) return;
      if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
        showToast("Hệ thống chỉ chấp nhận file CV ở định dạng PDF.", "warning");
        if (cvInput) cvInput.value = "";
        return;
      }
      const maxMb = Number(document.body && document.body.dataset ? document.body.dataset.cvMaxMb : 0) || 4;
      if (file.size > maxMb * 1024 * 1024) {
        showToast(`Kích thước file PDF không được vượt quá ${maxMb}MB.`, "error");
        if (cvInput) cvInput.value = "";
        return;
      }

      if (dropzonePrompt) dropzonePrompt.classList.add("hidden");
      if (filePreview) filePreview.classList.remove("hidden");
      if (fileNameSpan) fileNameSpan.textContent = file.name;
      if (fileSizeSpan) fileSizeSpan.textContent = formatFileSize(file.size);
    }

    if (cvInput) {
      cvInput.addEventListener("change", (e) => {
        if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]);
      });
    }

    if (!dropzone) return;

    ["dragenter", "dragover"].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.add("border-[#0088FF]", "bg-blue-50/50");
      });
    });

    ["dragleave", "drop"].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove("border-[#0088FF]", "bg-blue-50/50");
      });
    });

    dropzone.addEventListener("drop", (e) => {
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!file) return;
      if (cvInput) cvInput.files = e.dataTransfer.files;
      handleFile(file);
    });
  }

  function bindQuickApplyMethodToggle(cvInput) {
    const radioFile = $id("quickApplyTypeFile");
    const radioSavedCv = $id("quickApplyTypeSavedCv");
    const radioProfile = $id("quickApplyTypeProfile");
    const boxUploadCv = $id("boxQuickUploadCv");
    const boxSavedCv = $id("boxQuickSavedCv");
    const boxItProfile = $id("boxQuickItProfile");

    function updateMethod() {
      const useProfile = Boolean(radioProfile && radioProfile.checked);
      const useSavedCv = Boolean(radioSavedCv && radioSavedCv.checked);
      const hideUpload = useProfile || useSavedCv;

      if (boxUploadCv) boxUploadCv.classList.toggle("hidden", hideUpload);
      if (boxSavedCv) boxSavedCv.classList.toggle("hidden", !useSavedCv);
      if (boxItProfile) boxItProfile.classList.toggle("hidden", !useProfile);
      if (!cvInput) return;
      if (hideUpload) {
        cvInput.removeAttribute("required");
      } else {
        cvInput.setAttribute("required", "required");
      }
    }

    if (radioFile) radioFile.addEventListener("change", updateMethod);
    if (radioSavedCv) radioSavedCv.addEventListener("change", updateMethod);
    if (radioProfile) radioProfile.addEventListener("change", updateMethod);
    updateMethod();
  }

  function initReportJobModal() {
    const modal = $id("modalReportJob");
    const openBtn = $id("btnOpenReportJob");
    const closeBtn = $id("btnCloseReportJob");
    const cancelBtn = $id("btnCancelReportJob");
    if (!modal || !openBtn) return;

    if (modal.parentElement !== document.body) {
      document.body.appendChild(modal);
    }

    const openModal = () => {
      modal.classList.remove("hidden");
      modal.classList.add("flex");
      document.body.style.overflow = "hidden";
    };

    const closeModal = () => {
      modal.classList.add("hidden");
      modal.classList.remove("flex");
      document.body.style.overflow = "";
    };

    openBtn.addEventListener("click", openModal);
    if (closeBtn) closeBtn.addEventListener("click", closeModal);
    if (cancelBtn) cancelBtn.addEventListener("click", closeModal);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal.classList.contains("hidden")) {
        closeModal();
      }
    });
  }

  window.initQuickApplyModal = function () {
    const modal = $id("modalQuickApply");
    const container = $id("modalQuickApplyContainer");
    const openBtns = document.querySelectorAll(".btn-open-quick-apply");
    const closeBtn = $id("btnCloseQuickApply");
    const form = $id("formQuickApply");
    const submitBtn = $id("btnSubmitQuickApply");
    const cvInput = $id("quickApplyCvInput");

    if (!modal) return;
    if (modal.parentElement !== document.body) {
      document.body.appendChild(modal);
    }
    if (modal.dataset.bound === "true") return;
    modal.dataset.bound = "true";

    const openModal = () => {
      modal.classList.remove("hidden");
      modal.classList.add("flex");
      document.body.style.overflow = "hidden";
      requestAnimationFrame(() => {
        if (!container) return;
        container.classList.remove("scale-95", "opacity-0");
        container.classList.add("scale-100", "opacity-100");
      });
    };

    const closeModal = () => {
      if (container) {
        container.classList.remove("scale-100", "opacity-100");
        container.classList.add("scale-95", "opacity-0");
      }
      setTimeout(() => {
        modal.classList.add("hidden");
        modal.classList.remove("flex");
        document.body.style.overflow = "";
      }, 200);
    };

    openBtns.forEach((btn) => btn.addEventListener("click", openModal));
    if (closeBtn) closeBtn.addEventListener("click", closeModal);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal.classList.contains("hidden")) {
        closeModal();
      }
    });

    bindQuickApplyDropzone(cvInput);
    bindQuickApplyMethodToggle(cvInput);

    if (form && submitBtn) {
      form.addEventListener("submit", () => {
        submitBtn.disabled = true;
        submitBtn.classList.add("opacity-75", "cursor-not-allowed");
        submitBtn.innerHTML = [
          '<i class="fa-solid fa-circle-notch fa-spin mr-2"></i>',
          "<span>Đang gửi hồ sơ ứng tuyển...</span>",
        ].join("\n");
      });
    }
  };

  document.addEventListener("DOMContentLoaded", () => {
    window.initQuickApplyModal();
    initReportJobModal();
  });
})();
