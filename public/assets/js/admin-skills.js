/**
 * Admin Skills Taxonomy Management — Rename & Merge skill modals.
 */
(function () {
  "use strict";

  function initAdminSkills() {
    const editModal = document.getElementById("editSkillModal");
    const editForm = document.getElementById("editSkillForm");
    const editInput = document.getElementById("editSkillNameInput");
    const mergeModal = document.getElementById("mergeSkillModal");
    const mergeForm = document.getElementById("mergeSkillForm");
    const mergeSourceLabel = document.getElementById("mergeSourceSkillName");
    const mergeSelect = document.getElementById("mergeTargetSkillSelect");

    const adminBase = editModal?.getAttribute("data-admin-base") || "";
    if (!adminBase) return;

    document.querySelectorAll(".btn-edit-skill").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-skill-id");
        const name = btn.getAttribute("data-skill-name") || "";
        if (!id || !editForm || !editInput || !editModal) return;
        editForm.action = `${adminBase}/skills/${encodeURIComponent(id)}/edit`;
        editInput.value = name;
        editModal.classList.remove("hidden");
        editModal.classList.add("flex");
        editInput.focus();
      });
    });

    document.querySelectorAll(".btn-merge-skill").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-skill-id");
        const name = btn.getAttribute("data-skill-name") || "";
        if (!id || !mergeForm || !mergeSelect || !mergeModal) return;
        mergeForm.action = `${adminBase}/skills/${encodeURIComponent(id)}/merge`;
        if (mergeSourceLabel) mergeSourceLabel.textContent = name;
        Array.from(mergeSelect.options).forEach((opt) => {
          opt.disabled = opt.value === id;
        });
        mergeSelect.value = "";
        mergeModal.classList.remove("hidden");
        mergeModal.classList.add("flex");
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAdminSkills);
  } else {
    initAdminSkills();
  }
})();
