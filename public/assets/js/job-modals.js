// public/assets/js/job-modals.js
// Quick-Apply Modal & Report Job Modal subsystems (extracted from main.js)

(function () {
  "use strict";

  const $id = (id) => (window.$id ? window.$id(id) : document.getElementById(id));

  function bindQuickApplyDropzone() {
    if (typeof window.itjBindPdfDropzone === "function") {
      window.itjBindPdfDropzone({
        dropzoneId: "dropzoneCvQuickApply",
        inputId: "quickApplyCvInput",
        promptId: "dropzonePrompt",
        previewId: "quickApplyFilePreview",
        fileNameId: "quickApplyFileName",
        fileSizeId: "quickApplyFileSize",
        dragClasses: ["border-[#0088FF]", "bg-blue-50/50"],
      });
    }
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

    bindQuickApplyDropzone();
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
