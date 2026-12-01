// public/assets/js/candidate-it-profile.js
(function () {
  "use strict";

  function initCandidateItProfile() {
    const $id = (id) => (window.$id ? window.$id(id) : document.getElementById(id));
    const esc = (str) => (window.escapeHtml ? window.escapeHtml(str) : String(str ?? ""));

    const openToWorkCheckbox = $id("openToWork");
    const openToWorkLabel = $id("openToWorkLabel");
    function syncOpenToWorkLabel() {
      if (!openToWorkCheckbox || !openToWorkLabel) return;
      if (openToWorkCheckbox.checked) {
        openToWorkLabel.textContent = "Đang mở cơ hội";
        openToWorkLabel.classList.remove("text-gray-500");
        openToWorkLabel.classList.add("text-emerald-900");
      } else {
        openToWorkLabel.textContent = "Đang ẩn hồ sơ";
        openToWorkLabel.classList.remove("text-emerald-900");
        openToWorkLabel.classList.add("text-gray-500");
      }
    }
    if (openToWorkCheckbox) {
      openToWorkCheckbox.addEventListener("change", syncOpenToWorkLabel);
      syncOpenToWorkLabel();
    }

    function readJsonInput(id) {
      try {
        const el = $id(id);
        return JSON.parse((el && el.value) || "[]");
      } catch {
        return [];
      }
    }

    let workData = readJsonInput("workExperienceJson");
    let projectData = readJsonInput("projectsJson");
    let eduData = readJsonInput("educationJson");
    let certData = readJsonInput("certificatesJson");

    const workContainer = $id("workListContainer");
    const projectContainer = $id("projectListContainer");
    const eduContainer = $id("eduListContainer");
    const certContainer = $id("certificatesList");

    function bindDeleteButtons(container, selector, syncFn, dataArr, renderFn) {
      if (!container) return;
      container.querySelectorAll(selector).forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = parseInt(btn.getAttribute("data-idx"), 10);
          syncFn();
          dataArr.splice(idx, 1);
          renderFn();
        });
      });
    }

    function renderWorks() {
      if (!workContainer) return;
      workContainer.innerHTML = "";
      if (workData.length === 0) {
        workContainer.innerHTML =
          "<div class='text-[13px] text-gray-400 italic py-[10px]'>Chưa có thông tin kinh nghiệm làm việc. Bấm '+ Thêm kinh nghiệm' để bổ sung.</div>";
        return;
      }
      workData.forEach((w, idx) => {
        const card = document.createElement("div");
        card.className =
          "work-card p-[14px] bg-gray-50 border border-gray-200 rounded-[8px] space-y-[10px] relative";
        card.innerHTML = `
          <button type="button" class="btn-del-work absolute top-[10px] right-[10px] text-red-500 hover:text-red-700 text-[14px] cursor-pointer p-[4px]" data-idx="${idx}" title="Xóa">
            <i class="fa-solid fa-trash-can"></i>
          </button>
          <div class="grid sm:grid-cols-2 grid-cols-1 gap-[10px]">
            <div>
              <label class="block text-[12px] font-[600] text-gray-600 mb-[2px]">Tên Công ty</label>
              <input type="text" class="w-full border border-gray-300 rounded-[4px] px-[10px] py-[6px] text-[13px] bg-white inp-work-company" value="${esc(w.company || "")}" placeholder="FPT Software, VNG, VNPT...">
            </div>
            <div>
              <label class="block text-[12px] font-[600] text-gray-600 mb-[2px]">Vị trí / Chức danh</label>
              <input type="text" class="w-full border border-gray-300 rounded-[4px] px-[10px] py-[6px] text-[13px] bg-white inp-work-pos" value="${esc(w.position || "")}" placeholder="Frontend Developer, QA...">
            </div>
          </div>
          <div class="grid sm:grid-cols-3 grid-cols-1 gap-[10px]">
            <div>
              <label class="block text-[12px] font-[600] text-gray-600 mb-[2px]">Bắt đầu</label>
              <input type="text" class="w-full border border-gray-300 rounded-[4px] px-[10px] py-[6px] text-[13px] bg-white inp-work-start" value="${esc(w.startDate || "")}" placeholder="06/2023">
            </div>
            <div>
              <label class="block text-[12px] font-[600] text-gray-600 mb-[2px]">Kết thúc</label>
              <input type="text" class="w-full border border-gray-300 rounded-[4px] px-[10px] py-[6px] text-[13px] bg-white inp-work-end" value="${esc(w.endDate || "")}" placeholder="Hiện tại hoặc 08/2025">
            </div>
            <div class="flex items-center pt-[18px]">
              <label class="flex items-center gap-[6px] text-[12px] text-gray-700 cursor-pointer select-none">
                <input type="checkbox" class="inp-work-curr cursor-pointer" ${w.isCurrent ? "checked" : ""}> Đang làm việc tại đây
              </label>
            </div>
          </div>
          <div>
            <label class="block text-[12px] font-[600] text-gray-600 mb-[2px]">Mô tả công việc & Thành tích</label>
            <textarea class="w-full border border-gray-300 rounded-[4px] px-[10px] py-[6px] text-[13px] bg-white inp-work-desc" rows="2" placeholder="Xây dựng giao diện Web App, tối ưu hiệu năng Lighthouse, tham gia sprint Scrum...">${esc(w.description || "")}</textarea>
          </div>
        `;
        workContainer.appendChild(card);
      });
      bindDeleteButtons(workContainer, ".btn-del-work", syncWorksFromDOM, workData, renderWorks);
    }

    function syncWorksFromDOM() {
      if (!workContainer) return;
      workData = Array.from(workContainer.querySelectorAll(".work-card")).map((card) => ({
        company: card.querySelector(".inp-work-company").value.trim(),
        position: card.querySelector(".inp-work-pos").value.trim(),
        startDate: card.querySelector(".inp-work-start").value.trim(),
        endDate: card.querySelector(".inp-work-end").value.trim(),
        isCurrent: card.querySelector(".inp-work-curr").checked,
        description: card.querySelector(".inp-work-desc").value.trim(),
      }));
      const hidden = $id("workExperienceJson");
      if (hidden) hidden.value = JSON.stringify(workData);
    }

    function renderProjects() {
      if (!projectContainer) return;
      projectContainer.innerHTML = "";
      if (projectData.length === 0) {
        projectContainer.innerHTML =
          "<div class='text-[13px] text-gray-400 italic py-[10px]'>Chưa có dự án nào. Bấm '+ Thêm dự án' để khoe các sản phẩm bạn đã làm.</div>";
        return;
      }
      projectData.forEach((p, idx) => {
        const card = document.createElement("div");
        card.className =
          "project-card p-[14px] bg-gray-50 border border-gray-200 rounded-[8px] space-y-[10px] relative";
        card.innerHTML = `
          <button type="button" class="btn-del-project absolute top-[10px] right-[10px] text-red-500 hover:text-red-700 text-[14px] cursor-pointer p-[4px]" data-idx="${idx}" title="Xóa">
            <i class="fa-solid fa-trash-can"></i>
          </button>
          <div class="grid sm:grid-cols-2 grid-cols-1 gap-[10px]">
            <div>
              <label class="block text-[12px] font-[600] text-gray-600 mb-[2px]">Tên Dự án</label>
              <input type="text" class="w-full border border-gray-300 rounded-[4px] px-[10px] py-[6px] text-[13px] bg-white inp-proj-name" value="${esc(p.name || "")}" placeholder="E-commerce Web App, Chatbot AI...">
            </div>
            <div>
              <label class="block text-[12px] font-[600] text-gray-600 mb-[2px]">Vai trò của bạn</label>
              <input type="text" class="w-full border border-gray-300 rounded-[4px] px-[10px] py-[6px] text-[13px] bg-white inp-proj-role" value="${esc(p.role || "")}" placeholder="Team Leader, Frontend Developer...">
            </div>
          </div>
          <div class="grid sm:grid-cols-2 grid-cols-1 gap-[10px]">
            <div>
              <label class="block text-[12px] font-[600] text-gray-600 mb-[2px]">Tech Stack sử dụng</label>
              <input type="text" class="w-full border border-gray-300 rounded-[4px] px-[10px] py-[6px] text-[13px] bg-white inp-proj-stack" value="${esc(p.techStack || "")}" placeholder="React, Node.js, Tailwind, MongoDB...">
            </div>
            <div>
              <label class="block text-[12px] font-[600] text-gray-600 mb-[2px]">Link Demo / GitHub</label>
              <input type="text" class="w-full border border-gray-300 rounded-[4px] px-[10px] py-[6px] text-[13px] bg-white inp-proj-link" value="${esc(p.link || "")}" placeholder="https://github.com/my-repo">
            </div>
          </div>
          <div>
            <label class="block text-[12px] font-[600] text-gray-600 mb-[2px]">Mô tả tóm tắt tính năng</label>
            <textarea class="w-full border border-gray-300 rounded-[4px] px-[10px] py-[6px] text-[13px] bg-white inp-proj-desc" rows="2" placeholder="Hệ thống phục vụ 5.000 người dùng hàng ngày, tích hợp thanh toán VnPay...">${esc(p.description || "")}</textarea>
          </div>
        `;
        projectContainer.appendChild(card);
      });
      bindDeleteButtons(projectContainer, ".btn-del-project", syncProjectsFromDOM, projectData, renderProjects);
    }

    function syncProjectsFromDOM() {
      if (!projectContainer) return;
      projectData = Array.from(projectContainer.querySelectorAll(".project-card")).map((card) => ({
        name: card.querySelector(".inp-proj-name").value.trim(),
        role: card.querySelector(".inp-proj-role").value.trim(),
        techStack: card.querySelector(".inp-proj-stack").value.trim(),
        link: card.querySelector(".inp-proj-link").value.trim(),
        description: card.querySelector(".inp-proj-desc").value.trim(),
      }));
      const hidden = $id("projectsJson");
      if (hidden) hidden.value = JSON.stringify(projectData);
    }

    function renderEdu() {
      if (!eduContainer) return;
      eduContainer.innerHTML = "";
      if (eduData.length === 0) {
        eduContainer.innerHTML =
          "<div class='text-[13px] text-gray-400 italic py-[10px]'>Chưa có thông tin học vấn. Bấm '+ Thêm học vấn' để bổ sung.</div>";
        return;
      }
      eduData.forEach((e, idx) => {
        const card = document.createElement("div");
        card.className =
          "edu-card p-[12px] bg-gray-50 border border-gray-200 rounded-[8px] flex items-center justify-between gap-[10px]";
        card.innerHTML = `
          <div class="grid sm:grid-cols-3 grid-cols-1 gap-[8px] flex-1">
            <input type="text" class="border border-gray-300 rounded-[4px] px-[8px] py-[5px] text-[13px] bg-white inp-edu-school" value="${esc(e.school || "")}" placeholder="Trường ĐH / Học viện">
            <input type="text" class="border border-gray-300 rounded-[4px] px-[8px] py-[5px] text-[13px] bg-white inp-edu-major" value="${esc(e.major || "")}" placeholder="Chuyên ngành (CNTT, HTTT...)">
            <input type="text" class="border border-gray-300 rounded-[4px] px-[8px] py-[5px] text-[13px] bg-white inp-edu-year" value="${esc(e.gradYear || "")}" placeholder="Năm tốt nghiệp (VD: 2024)">
          </div>
          <button type="button" class="btn-del-edu text-red-500 hover:text-red-700 text-[14px] p-[4px] cursor-pointer" data-idx="${idx}" title="Xóa">
            <i class="fa-solid fa-trash-can"></i>
          </button>
        `;
        eduContainer.appendChild(card);
      });
      bindDeleteButtons(eduContainer, ".btn-del-edu", syncEduFromDOM, eduData, renderEdu);
    }

    function syncEduFromDOM() {
      if (!eduContainer) return;
      eduData = Array.from(eduContainer.querySelectorAll(".edu-card")).map((card) => ({
        school: card.querySelector(".inp-edu-school").value.trim(),
        major: card.querySelector(".inp-edu-major").value.trim(),
        gradYear: card.querySelector(".inp-edu-year").value.trim(),
      }));
      const hidden = $id("educationJson");
      if (hidden) hidden.value = JSON.stringify(eduData);
    }

    function renderCerts() {
      if (!certContainer) return;
      certContainer.innerHTML = "";
      if (certData.length === 0) {
        certContainer.innerHTML =
          "<div class='text-[13px] text-gray-400 italic py-[8px]'>Chưa có chứng chỉ nào. Bấm '+ Thêm chứng chỉ' để bổ sung (AWS, IELTS, CKA, TOEIC...).</div>";
        return;
      }
      certData.forEach((c, idx) => {
        const card = document.createElement("div");
        card.className =
          "cert-card p-[12px] bg-amber-50/40 border border-amber-200/70 rounded-[8px] flex items-center justify-between gap-[10px]";
        card.innerHTML = `
          <div class="grid sm:grid-cols-3 grid-cols-1 gap-[8px] flex-1">
            <input type="text" class="border border-gray-300 rounded-[4px] px-[8px] py-[5px] text-[13px] bg-white inp-cert-name" value="${esc(c.name || "")}" placeholder="Tên chứng chỉ (VD: AWS Solutions Architect)">
            <input type="text" class="border border-gray-300 rounded-[4px] px-[8px] py-[5px] text-[13px] bg-white inp-cert-org" value="${esc(c.organization || "")}" placeholder="Tổ chức cấp (VD: Amazon Web Services)">
            <input type="text" class="border border-gray-300 rounded-[4px] px-[8px] py-[5px] text-[13px] bg-white inp-cert-year" value="${esc(c.year || "")}" placeholder="Năm cấp (VD: 2025)">
          </div>
          <button type="button" class="btn-del-cert text-red-500 hover:text-red-700 text-[14px] p-[4px] cursor-pointer" data-idx="${idx}" title="Xóa chứng chỉ">
            <i class="fa-solid fa-trash-can"></i>
          </button>
        `;
        certContainer.appendChild(card);
      });
      bindDeleteButtons(certContainer, ".btn-del-cert", syncCertsFromDOM, certData, renderCerts);
    }

    function syncCertsFromDOM() {
      if (!certContainer) return;
      certData = Array.from(certContainer.querySelectorAll(".cert-card")).map((card) => ({
        name: card.querySelector(".inp-cert-name").value.trim(),
        organization: card.querySelector(".inp-cert-org").value.trim(),
        year: card.querySelector(".inp-cert-year").value.trim(),
      }));
      const hidden = $id("certificatesJson");
      if (hidden) hidden.value = JSON.stringify(certData);
    }

    const btnAddWork = $id("btnAddWork");
    if (btnAddWork) {
      btnAddWork.addEventListener("click", () => {
        syncWorksFromDOM();
        workData.push({ company: "", position: "", startDate: "", endDate: "", isCurrent: false, description: "" });
        renderWorks();
      });
    }

    const btnAddProject = $id("btnAddProject");
    if (btnAddProject) {
      btnAddProject.addEventListener("click", () => {
        syncProjectsFromDOM();
        projectData.push({ name: "", role: "", techStack: "", link: "", description: "" });
        renderProjects();
      });
    }

    const btnAddEdu = $id("btnAddEdu");
    if (btnAddEdu) {
      btnAddEdu.addEventListener("click", () => {
        syncEduFromDOM();
        eduData.push({ school: "", major: "", gradYear: "" });
        renderEdu();
      });
    }

    const btnAddCert = $id("btnAddCert");
    if (btnAddCert) {
      btnAddCert.addEventListener("click", () => {
        syncCertsFromDOM();
        certData.push({ name: "", organization: "", year: "" });
        renderCerts();
      });
    }

    const formItProfile = $id("formItProfile");
    if (formItProfile) {
      formItProfile.addEventListener("submit", () => {
        syncWorksFromDOM();
        syncProjectsFromDOM();
        syncEduFromDOM();
        syncCertsFromDOM();
      });
    }

    renderWorks();
    renderProjects();
    renderEdu();
    renderCerts();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initCandidateItProfile);
  } else {
    initCandidateItProfile();
  }
})();
