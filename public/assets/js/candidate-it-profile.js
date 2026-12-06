// public/assets/js/candidate-it-profile.js
(function () {
  "use strict";

  const $id = (id) => (window.$id ? window.$id(id) : document.getElementById(id));
  const esc = (str) => (window.escapeHtml ? window.escapeHtml(str) : String(str ?? ""));

  function readJsonInput(id) {
    try {
      const el = $id(id);
      return JSON.parse((el && el.value) || "[]");
    } catch {
      return [];
    }
  }

  function initOpenToWorkToggle() {
    const checkbox = $id("openToWork");
    const label = $id("openToWorkLabel");
    if (!checkbox || !label) return;

    function syncLabel() {
      const active = checkbox.checked;
      label.textContent = active ? "Đang mở cơ hội" : "Đang ẩn hồ sơ";
      label.classList.toggle("text-emerald-900", active);
      label.classList.toggle("text-gray-500", !active);
    }

    checkbox.addEventListener("change", syncLabel);
    syncLabel();
  }

  function buildWorkCardHtml(w, idx) {
    return `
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
  }

  function buildProjectCardHtml(p, idx) {
    return `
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
  }

  function buildEduCardHtml(e, idx) {
    return `
      <div class="grid sm:grid-cols-3 grid-cols-1 gap-[8px] flex-1">
        <input type="text" class="border border-gray-300 rounded-[4px] px-[8px] py-[5px] text-[13px] bg-white inp-edu-school" value="${esc(e.school || "")}" placeholder="Trường ĐH / Học viện">
        <input type="text" class="border border-gray-300 rounded-[4px] px-[8px] py-[5px] text-[13px] bg-white inp-edu-major" value="${esc(e.major || "")}" placeholder="Chuyên ngành (CNTT, HTTT...)">
        <input type="text" class="border border-gray-300 rounded-[4px] px-[8px] py-[5px] text-[13px] bg-white inp-edu-year" value="${esc(e.gradYear || "")}" placeholder="Năm tốt nghiệp (VD: 2024)">
      </div>
      <button type="button" class="btn-del-edu text-red-500 hover:text-red-700 text-[14px] p-[4px] cursor-pointer" data-idx="${idx}" title="Xóa">
        <i class="fa-solid fa-trash-can"></i>
      </button>
    `;
  }

  function buildCertCardHtml(c, idx) {
    return `
      <div class="grid sm:grid-cols-3 grid-cols-1 gap-[8px] flex-1">
        <input type="text" class="border border-gray-300 rounded-[4px] px-[8px] py-[5px] text-[13px] bg-white inp-cert-name" value="${esc(c.name || "")}" placeholder="Tên chứng chỉ (VD: AWS Solutions Architect)">
        <input type="text" class="border border-gray-300 rounded-[4px] px-[8px] py-[5px] text-[13px] bg-white inp-cert-org" value="${esc(c.organization || "")}" placeholder="Tổ chức cấp (VD: Amazon Web Services)">
        <input type="text" class="border border-gray-300 rounded-[4px] px-[8px] py-[5px] text-[13px] bg-white inp-cert-year" value="${esc(c.year || "")}" placeholder="Năm cấp (VD: 2025)">
      </div>
      <button type="button" class="btn-del-cert text-red-500 hover:text-red-700 text-[14px] p-[4px] cursor-pointer" data-idx="${idx}" title="Xóa chứng chỉ">
        <i class="fa-solid fa-trash-can"></i>
      </button>
    `;
  }

  function buildLangCardHtml(l, idx) {
    return `
      <div class="grid sm:grid-cols-2 grid-cols-1 gap-[8px] flex-1">
        <input type="text" class="border border-gray-300 rounded-[4px] px-[8px] py-[5px] text-[13px] bg-white inp-lang-name" value="${esc(l.name || "")}" placeholder="Ngôn ngữ (VD: Tiếng Anh, Tiếng Nhật)">
        <input type="text" class="border border-gray-300 rounded-[4px] px-[8px] py-[5px] text-[13px] bg-white inp-lang-level" value="${esc(l.level || "")}" placeholder="Trình độ (VD: IELTS 7.0, JLPT N2, Giao tiếp tốt)">
      </div>
      <button type="button" class="btn-del-lang text-red-500 hover:text-red-700 text-[14px] p-[4px] cursor-pointer" data-idx="${idx}" title="Xóa ngoại ngữ">
        <i class="fa-solid fa-trash-can"></i>
      </button>
    `;
  }

  function createListSectionController(cfg) {
    const container = $id(cfg.containerId);
    const addBtn = $id(cfg.addBtnId);
    let data = readJsonInput(cfg.inputId);

    function sync() {
      if (!container) return;
      data = Array.from(container.querySelectorAll(cfg.cardSelector)).map(cfg.readCard);
      const hidden = $id(cfg.inputId);
      if (hidden) hidden.value = JSON.stringify(data);
    }

    function render() {
      if (!container) return;
      container.innerHTML = "";
      if (data.length === 0) {
        container.innerHTML = `<div class='${cfg.emptyClass}'>${cfg.emptyMessage}</div>`;
        return;
      }
      data.forEach((item, idx) => {
        const card = document.createElement("div");
        card.className = cfg.cardClass;
        card.innerHTML = cfg.buildCardHtml(item, idx);
        container.appendChild(card);
      });
      container.querySelectorAll(cfg.deleteSelector).forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = parseInt(btn.getAttribute("data-idx"), 10);
          sync();
          data.splice(idx, 1);
          render();
        });
      });
    }

    if (addBtn) {
      addBtn.addEventListener("click", () => {
        sync();
        data.push(cfg.createEmptyItem());
        render();
      });
    }

    render();
    return { sync };
  }

  const PROFILE_SECTION_CONFIGS = [
    {
      containerId: "workListContainer",
      inputId: "workExperienceJson",
      addBtnId: "btnAddWork",
      cardSelector: ".work-card",
      deleteSelector: ".btn-del-work",
      cardClass: "work-card p-[14px] bg-gray-50 border border-gray-200 rounded-[8px] space-y-[10px] relative",
      emptyClass: "text-[13px] text-gray-400 italic py-[10px]",
      emptyMessage: "Chưa có thông tin kinh nghiệm làm việc. Bấm '+ Thêm kinh nghiệm' để bổ sung.",
      buildCardHtml: buildWorkCardHtml,
      createEmptyItem: () => ({ company: "", position: "", startDate: "", endDate: "", isCurrent: false, description: "" }),
      readCard: (card) => ({
        company: card.querySelector(".inp-work-company").value.trim(),
        position: card.querySelector(".inp-work-pos").value.trim(),
        startDate: card.querySelector(".inp-work-start").value.trim(),
        endDate: card.querySelector(".inp-work-end").value.trim(),
        isCurrent: card.querySelector(".inp-work-curr").checked,
        description: card.querySelector(".inp-work-desc").value.trim(),
      }),
    },
    {
      containerId: "projectListContainer",
      inputId: "projectsJson",
      addBtnId: "btnAddProject",
      cardSelector: ".project-card",
      deleteSelector: ".btn-del-project",
      cardClass: "project-card p-[14px] bg-gray-50 border border-gray-200 rounded-[8px] space-y-[10px] relative",
      emptyClass: "text-[13px] text-gray-400 italic py-[10px]",
      emptyMessage: "Chưa có dự án nào. Bấm '+ Thêm dự án' để khoe các sản phẩm bạn đã làm.",
      buildCardHtml: buildProjectCardHtml,
      createEmptyItem: () => ({ name: "", role: "", techStack: "", link: "", description: "" }),
      readCard: (card) => ({
        name: card.querySelector(".inp-proj-name").value.trim(),
        role: card.querySelector(".inp-proj-role").value.trim(),
        techStack: card.querySelector(".inp-proj-stack").value.trim(),
        link: card.querySelector(".inp-proj-link").value.trim(),
        description: card.querySelector(".inp-proj-desc").value.trim(),
      }),
    },
    {
      containerId: "eduListContainer",
      inputId: "educationJson",
      addBtnId: "btnAddEdu",
      cardSelector: ".edu-card",
      deleteSelector: ".btn-del-edu",
      cardClass: "edu-card p-[12px] bg-gray-50 border border-gray-200 rounded-[8px] flex items-center justify-between gap-[10px]",
      emptyClass: "text-[13px] text-gray-400 italic py-[10px]",
      emptyMessage: "Chưa có thông tin học vấn. Bấm '+ Thêm học vấn' để bổ sung.",
      buildCardHtml: buildEduCardHtml,
      createEmptyItem: () => ({ school: "", major: "", gradYear: "" }),
      readCard: (card) => ({
        school: card.querySelector(".inp-edu-school").value.trim(),
        major: card.querySelector(".inp-edu-major").value.trim(),
        gradYear: card.querySelector(".inp-edu-year").value.trim(),
      }),
    },
    {
      containerId: "certificatesList",
      inputId: "certificatesJson",
      addBtnId: "btnAddCert",
      cardSelector: ".cert-card",
      deleteSelector: ".btn-del-cert",
      cardClass: "cert-card p-[12px] bg-amber-50/40 border border-amber-200/70 rounded-[8px] flex items-center justify-between gap-[10px]",
      emptyClass: "text-[13px] text-gray-400 italic py-[8px]",
      emptyMessage: "Chưa có chứng chỉ nào. Bấm '+ Thêm chứng chỉ' để bổ sung (AWS, IELTS, CKA, TOEIC...).",
      buildCardHtml: buildCertCardHtml,
      createEmptyItem: () => ({ name: "", organization: "", year: "" }),
      readCard: (card) => ({
        name: card.querySelector(".inp-cert-name").value.trim(),
        organization: card.querySelector(".inp-cert-org").value.trim(),
        year: card.querySelector(".inp-cert-year").value.trim(),
      }),
    },
    {
      containerId: "languagesList",
      inputId: "languagesJson",
      addBtnId: "btnAddLang",
      cardSelector: ".lang-card",
      deleteSelector: ".btn-del-lang",
      cardClass: "lang-card p-[12px] bg-blue-50/40 border border-blue-200/70 rounded-[8px] flex items-center justify-between gap-[10px]",
      emptyClass: "text-[13px] text-gray-400 italic py-[8px]",
      emptyMessage: "Chưa có thông tin ngoại ngữ. Bấm '+ Thêm ngoại ngữ' để bổ sung (Tiếng Anh - IELTS 7.0, Tiếng Nhật - JLPT N2...).",
      buildCardHtml: buildLangCardHtml,
      createEmptyItem: () => ({ name: "", level: "" }),
      readCard: (card) => ({
        name: card.querySelector(".inp-lang-name").value.trim(),
        level: card.querySelector(".inp-lang-level").value.trim(),
      }),
    },
  ];

  function initCandidateItProfile() {
    initOpenToWorkToggle();

    const sections = PROFILE_SECTION_CONFIGS.map(createListSectionController);

    const formItProfile = $id("formItProfile");
    if (formItProfile) {
      formItProfile.addEventListener("submit", () => {
        sections.forEach((s) => s.sync());
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initCandidateItProfile);
  } else {
    initCandidateItProfile();
  }
})();
