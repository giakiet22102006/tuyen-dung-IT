// public/assets/js/ai-features.js
// Quản lý tất cả tính năng AI (VN.ITJobs AI Suite)

(function () {
  "use strict";

  const $id = (id) => (window.$id ? window.$id(id) : document.getElementById(id));
  const esc = (str) => (window.escapeHtml ? window.escapeHtml(str) : String(str ?? ""));
  const toast = (msg, type = "info") => {
    if (typeof window.showToast === "function") {
      window.showToast(msg, type);
    }
  };
  const fetchJson = (url, opts) => window.itjFetchJson(url, opts);

  // =========================================================================
  // Shared Helpers & Template Builders
  // =========================================================================
  function ensureModalInBody(modal) {
    if (modal && modal.parentElement !== document.body) {
      document.body.appendChild(modal);
    }
  }

  function openFlexModal(modal, useInlineDisplay) {
    modal.classList.remove("hidden");
    modal.classList.add("flex");
    if (useInlineDisplay) {
      modal.style.display = "flex";
    } else {
      document.body.style.overflow = "hidden";
    }
  }

  function closeFlexModal(modal, useInlineDisplay) {
    modal.classList.add("hidden");
    modal.classList.remove("flex");
    if (useInlineDisplay) {
      modal.style.display = "none";
    } else {
      document.body.style.overflow = "";
    }
  }

  function formatAiFileSize(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  }

  function getScoreColorClass(score) {
    if (score >= 80) return "text-emerald-600";
    if (score >= 60) return "text-blue-600";
    return "text-amber-600";
  }

  function buildSkillPillHtml(skill, variant) {
    const isMatched = variant === "matched";
    const colorClass = isMatched
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : "bg-amber-50 text-amber-700 border-amber-200";
    const iconClass = isMatched ? "fa-check" : "fa-triangle-exclamation";
    return (
      `<span class="inline-flex items-center gap-1.5 px-3 py-1 ${colorClass} border rounded-full text-xs font-semibold">` +
      `<i class="fa-solid ${iconClass} text-[10px]"></i> ${esc(skill)}</span>`
    );
  }

  function buildStrengthItemHtml(strength) {
    return (
      '<li class="flex items-start gap-2 text-sm text-emerald-950">' +
      '<i class="fa-solid fa-circle-check text-emerald-600 mt-1 shrink-0"></i> ' +
      `<span>${esc(strength)}</span></li>`
    );
  }

  function buildAdviceItemHtml(advice) {
    return (
      '<li class="flex items-start gap-2 text-sm text-gray-700">' +
      '<i class="fa-solid fa-lightbulb text-amber-500 mt-1 shrink-0"></i> ' +
      `<span>${esc(advice)}</span></li>`
    );
  }

  function renderMatchStrengths(rawStrengths) {
    const strengthsBoxEl = $id("aiMatchStrengthsBox");
    const strengthsEl = $id("aiMatchStrengths");
    if (!strengthsBoxEl || !strengthsEl) return;
    const strengths = Array.isArray(rawStrengths) ? rawStrengths.filter(Boolean) : [];
    strengthsBoxEl.classList.toggle("hidden", strengths.length === 0);
    strengthsEl.innerHTML = strengths.map(buildStrengthItemHtml).join("");
  }

  function renderMatchResult(match) {
    const score = match.matchScore || 0;
    const scoreEl = $id("aiMatchScore");
    if (scoreEl) {
      scoreEl.innerText = score + "%";
      scoreEl.className = "text-4xl font-black " + getScoreColorClass(score);
    }

    const summaryEl = $id("aiMatchSummary");
    if (summaryEl) summaryEl.innerText = match.summary || "";

    const matchedSkillsEl = $id("aiMatchedSkills");
    if (matchedSkillsEl) {
      const matched = (match.matchedSkills || []).map((s) => buildSkillPillHtml(s, "matched")).join(" ");
      matchedSkillsEl.innerHTML = matched || '<span class="text-xs text-gray-500">Chưa ghi nhận kỹ năng khớp trực tiếp</span>';
    }

    const missingSkillsEl = $id("aiMissingSkills");
    if (missingSkillsEl) {
      const missing = (match.missingSkills || []).map((s) => buildSkillPillHtml(s, "missing")).join(" ");
      missingSkillsEl.innerHTML = missing || '<span class="text-xs text-gray-500">CV đáp ứng đầy đủ yêu cầu chính</span>';
    }

    renderMatchStrengths(match.strengths);

    const adviceEl = $id("aiMatchAdvice");
    if (adviceEl) {
      const list = Array.isArray(match.advice) ? match.advice : [];
      adviceEl.innerHTML = list.map(buildAdviceItemHtml).join("");
    }
  }

  function buildKeyPointsHtml(keyPoints) {
    if (!keyPoints || !keyPoints.length) return "";
    const items = keyPoints.map((kp) => `<li>${esc(kp)}</li>`).join("");
    return [
      '<p class="font-medium text-gray-900 text-xs mb-1">Các ý chính cần làm nổi bật:</p>',
      '<ul class="list-disc list-inside text-xs text-gray-600 space-y-1">',
      items,
      "</ul>",
    ].join("");
  }

  function buildInterviewQuestionCardHtml(item, index) {
    const isTech = (item.type || "").toLowerCase() === "technical";
    const badgeColor = isTech
      ? "bg-blue-50 text-[#0088FF] border-blue-200"
      : "bg-purple-50 text-purple-700 border-purple-200";
    const badgeLabel = isTech ? "Kỹ thuật (Technical)" : "Hành vi (Behavioral)";

    return [
      '<div class="border border-gray-200 rounded-lg p-4 bg-white shadow-xs">',
      '  <div class="flex items-center justify-between gap-2 mb-2">',
      `    <span class="text-xs font-bold text-gray-500 uppercase">Câu hỏi #${index + 1}</span>`,
      `    <span class="text-xs font-semibold px-2.5 py-0.5 rounded-full border ${badgeColor}">${badgeLabel}</span>`,
      "  </div>",
      `  <h4 class="font-bold text-gray-900 text-base mb-3 leading-snug">${esc(item.question)}</h4>`,
      '  <details class="group bg-gray-50 rounded-lg p-3 border border-gray-200/80 cursor-pointer">',
      '    <summary class="flex items-center justify-between font-semibold text-xs text-[#0088FF] select-none">',
      '      <span class="flex items-center gap-1.5"><i class="fa-solid fa-wand-magic-sparkles"></i> Gợi ý trả lời & Ý chính từ AI</span>',
      '      <i class="fa-solid fa-chevron-down group-open:rotate-180 transition-transform"></i>',
      "    </summary>",
      '    <div class="mt-3 pt-3 border-t border-gray-200 text-sm text-gray-700 leading-relaxed">',
      '      <p class="font-medium text-gray-900 mb-1.5">💡 Định hướng câu trả lời:</p>',
      `      <p class="text-gray-700 mb-3">${esc(item.suggestedAnswer || "")}</p>`,
      buildKeyPointsHtml(item.keyPoints),
      "    </div>",
      "  </details>",
      "</div>",
    ].join("\n");
  }

  function renderInterviewQuestions(container, questions) {
    if (!questions || !questions.length) {
      container.innerHTML = '<p class="text-sm text-gray-500">Chưa có câu hỏi phỏng vấn cho vị trí này.</p>';
      return;
    }
    container.innerHTML = questions.map(buildInterviewQuestionCardHtml).join("");
  }

  const RECOMMENDATION_BADGES = {
    hire_interview: {
      badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
      badgeText: "Khuyên nên phỏng vấn (Ưu tiên)",
    },
    consider: {
      badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
      badgeText: "Cân nhắc / Dự phòng",
    },
    reject: {
      badgeClass: "bg-red-50 text-red-700 border-red-200",
      badgeText: "Không phù hợp yêu cầu",
    },
    default: {
      badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
      badgeText: "Nên phỏng vấn",
    },
  };

  function buildScreenBulletHtml(text, variant) {
    const iconClass =
      variant === "strength"
        ? "fa-circle-check text-emerald-600"
        : "fa-circle-question text-amber-500";
    return (
      '<li class="flex items-start gap-2 text-sm text-gray-700">' +
      `<i class="fa-solid ${iconClass} mt-1 shrink-0 text-xs"></i>` +
      `<span>${esc(text)}</span></li>`
    );
  }

  function renderScreenResult(screen) {
    const score = screen.matchScore || 0;
    const scoreEl = $id("aiScreenScore");
    if (scoreEl) {
      scoreEl.innerText = score + "%";
      scoreEl.className = "text-3xl font-black " + getScoreColorClass(score);
    }

    const summaryEl = $id("aiScreenSummary");
    if (summaryEl) summaryEl.innerText = screen.executiveSummary || screen.candidateSummary || "";

    const strengthsEl = $id("aiScreenStrengths");
    if (strengthsEl) {
      strengthsEl.innerHTML = (screen.strengths || screen.pros || []).map((s) => buildScreenBulletHtml(s, "strength")).join("");
    }

    const concernsEl = $id("aiScreenConcerns");
    if (concernsEl) {
      concernsEl.innerHTML = (screen.concerns || screen.cons || []).map((c) => buildScreenBulletHtml(c, "concern")).join("");
    }

    const recBadge = $id("aiScreenRecommendation");
    if (recBadge) {
      const badge = RECOMMENDATION_BADGES[screen.recommendation] || RECOMMENDATION_BADGES.default;
      recBadge.className = `inline-flex items-center px-3 py-1 rounded-full text-xs font-bold border ${badge.badgeClass}`;
      recBadge.innerText = badge.badgeText;
    }
  }

  function buildHotSkillPillHtml(skill) {
    return (
      '<span class="px-3 py-1 rounded-full bg-blue-50 text-[#0088FF] border border-blue-200 text-xs font-bold inline-flex items-center gap-1.5">' +
      `<i class="fa-solid fa-fire text-amber-500"></i> ${esc(skill)}</span>`
    );
  }

  function renderMarketInsights(marketData) {
    const { insights } = marketData;
    const hotSkillsDiv = $id("aiMarketHotSkills");
    if (hotSkillsDiv) {
      const skills = Array.isArray(insights.hotSkills) ? insights.hotSkills : [];
      hotSkillsDiv.innerHTML = skills.map(buildHotSkillPillHtml).join(" ");
    }

    const fields = [
      ["aiMarketSalary", insights.salaryTrends],
      ["aiMarketDemand", insights.hiringDemand],
      ["aiMarketAdvice", insights.strategicAdvice],
    ];
    fields.forEach(([id, val]) => {
      const el = $id(id);
      if (el) el.innerText = val || "";
    });
  }

  // =========================================================================
  // 1. Candidate: AI CV Match & Gap Analysis
  // =========================================================================
  function getCvMaxMb() {
    const raw = Number(document.body && document.body.dataset ? document.body.dataset.cvMaxMb : 0);
    return Number.isFinite(raw) && raw > 0 ? raw : 4;
  }

  function validatePdfUpload(file, fileInputEl) {
    if (!file) return false;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      toast("Hệ thống chỉ chấp nhận file CV ở định dạng PDF.", "warning");
      if (fileInputEl) fileInputEl.value = "";
      return false;
    }
    const maxMb = getCvMaxMb();
    if (file.size > maxMb * 1024 * 1024) {
      toast(`Kích thước file PDF không được vượt quá ${maxMb}MB.`, "error");
      if (fileInputEl) fileInputEl.value = "";
      return false;
    }
    return true;
  }

  function bindAiCvDropzone() {
    const dropzone = $id("dropzoneAiCvMatch");
    const fileInputEl = $id("aiCvFileInput");
    const dropzonePrompt = $id("aiDropzonePrompt");
    const filePreview = $id("aiCvFilePreview");
    const fileNameSpan = $id("aiCvFileName");
    const fileSizeSpan = $id("aiCvFileSize");

    function handleAiCvFile(file) {
      if (!validatePdfUpload(file, fileInputEl)) return;
      if (dropzonePrompt) dropzonePrompt.classList.add("hidden");
      if (filePreview) filePreview.classList.remove("hidden");
      if (fileNameSpan) fileNameSpan.textContent = file.name;
      if (fileSizeSpan) fileSizeSpan.textContent = formatAiFileSize(file.size);
    }

    if (fileInputEl) {
      fileInputEl.addEventListener("change", (e) => {
        if (e.target.files && e.target.files[0]) handleAiCvFile(e.target.files[0]);
      });
    }

    if (!dropzone) return;

    dropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropzone.classList.add("border-emerald-500", "bg-emerald-50/60");
    });
    dropzone.addEventListener("dragleave", () => {
      dropzone.classList.remove("border-emerald-500", "bg-emerald-50/60");
    });
    dropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropzone.classList.remove("border-emerald-500", "bg-emerald-50/60");
      const droppedFile = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!droppedFile) return;
      if (fileInputEl) fileInputEl.files = e.dataTransfer.files;
      handleAiCvFile(droppedFile);
    });
  }

  function getSelectedCvSource(form) {
    if (!form) return "upload";
    const checked = form.querySelector('input[name="cvSource"]:checked');
    if (checked && checked.value) return checked.value;
    const hidden = form.querySelector('input[name="cvSource"][type="hidden"]');
    return hidden && hidden.value ? hidden.value : "upload";
  }

  function syncAiCvSourcePanels(form) {
    const source = getSelectedCvSource(form);
    const uploadBox = $id("aiBoxUploadCv");
    const defaultCvBox = $id("aiBoxDefaultCv");
    const itProfileBox = $id("aiBoxItProfile");
    if (uploadBox) uploadBox.classList.toggle("hidden", source !== "upload");
    if (defaultCvBox) defaultCvBox.classList.toggle("hidden", source !== "default_cv");
    if (itProfileBox) itProfileBox.classList.toggle("hidden", source !== "it_profile");
  }

  function bindAiCvSourceSelector(form) {
    if (!form) return;
    const radios = form.querySelectorAll('input[name="cvSource"][type="radio"]');
    radios.forEach((radio) => {
      radio.addEventListener("change", () => syncAiCvSourcePanels(form));
    });
    syncAiCvSourcePanels(form);
  }

  function buildCvMatchFormData(jobId, form) {
    const cvSource = getSelectedCvSource(form);
    const formData = new FormData();
    formData.append("jobId", jobId);
    formData.append("cvSource", cvSource);

    if (cvSource === "default_cv" || cvSource === "it_profile") {
      return formData;
    }

    const fileInput = $id("aiCvFileInput");
    const cvTextInput = $id("aiCvTextInput");
    if (fileInput && fileInput.files && fileInput.files[0]) {
      formData.append("cv", fileInput.files[0]);
      return formData;
    }
    if (cvTextInput && cvTextInput.value.trim()) {
      formData.append("cvText", cvTextInput.value.trim());
      return formData;
    }
    return null;
  }

  async function handleAiCvMatchSubmit(e, jobId, form, loading, resultDiv) {
    e.preventDefault();
    const formData = buildCvMatchFormData(jobId, form);
    if (!formData) {
      toast("Vui lòng chọn 1 file PDF CV hoặc dán văn bản tóm tắt CV của bạn.", "warning");
      return;
    }

    form.classList.add("hidden");
    if (loading) loading.classList.remove("hidden");
    if (resultDiv) resultDiv.classList.add("hidden");

    try {
      const data = await fetchJson("/api/ai/match-cv", { method: "POST", body: formData });
      if (loading) loading.classList.add("hidden");

      if (!data.success) {
        toast(data.message || "Không thể phân tích CV lúc này. Vui lòng thử lại.", "error");
        form.classList.remove("hidden");
        return;
      }

      renderMatchResult(data.data);
      if (resultDiv) resultDiv.classList.remove("hidden");
    } catch (err) {
      if (loading) loading.classList.add("hidden");
      toast((err && err.message) || "Lỗi kết nối máy chủ khi phân tích AI. Vui lòng thử lại.", "error");
      form.classList.remove("hidden");
    }
  }

  window.initAiCvMatch = function (jobId) {
    const modal = $id("modalAiCvMatch");
    const openBtn = $id("btnOpenAiCvMatch");
    const closeBtn = $id("btnCloseAiCvMatch");
    const form = $id("formAiCvMatch");
    const loading = $id("aiCvMatchLoading");
    const resultDiv = $id("aiCvMatchResult");

    if (!modal || !openBtn) return;
    ensureModalInBody(modal);
    if (openBtn.dataset.boundAi === "true") return;
    openBtn.dataset.boundAi = "true";

    openBtn.addEventListener("click", () => openFlexModal(modal, false));
    if (closeBtn) closeBtn.addEventListener("click", () => closeFlexModal(modal, false));
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeFlexModal(modal, false);
    });

    bindAiCvDropzone();
    bindAiCvSourceSelector(form);

    if (form) {
      form.addEventListener("submit", (e) => handleAiCvMatchSubmit(e, jobId, form, loading, resultDiv));
    }

    const resetBtn = $id("btnResetAiCvMatch");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        const fileInput = $id("aiCvFileInput");
        const dropzonePrompt = $id("aiDropzonePrompt");
        const filePreview = $id("aiCvFilePreview");
        if (fileInput) fileInput.value = "";
        if (filePreview) filePreview.classList.add("hidden");
        if (dropzonePrompt) dropzonePrompt.classList.remove("hidden");
        if (resultDiv) resultDiv.classList.add("hidden");
        if (form) form.classList.remove("hidden");
      });
    }
  };

  // =========================================================================
  // 2. Candidate: AI Interview Prep
  // =========================================================================
  window.initAiInterviewPrep = function (jobId) {
    const modal = $id("modalAiInterview");
    const openBtn = $id("btnOpenAiInterview");
    const closeBtn = $id("btnCloseAiInterview");
    const loading = $id("aiInterviewLoading");
    const container = $id("aiInterviewQuestions");

    if (!modal || !openBtn) return;
    ensureModalInBody(modal);
    if (openBtn.dataset.boundAi === "true") return;
    openBtn.dataset.boundAi = "true";

    function closeInterviewModal() {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
      document.body.style.overflow = '';
    }

    openBtn.addEventListener("click", async () => {
      openFlexModal(modal, false);
      if (container && container.dataset.loaded !== "true") {
        await loadQuestions(jobId, loading, container);
      }
    });

    if (closeBtn) {
      closeBtn.addEventListener('click', closeInterviewModal);
    }

    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeInterviewModal();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
        closeInterviewModal();
      }
    });
  };

  async function loadQuestions(jobId, loading, container) {
    if (loading) loading.classList.remove("hidden");
    if (container) container.innerHTML = "";

    try {
      const data = await fetchJson("/api/ai/interview-prep", {
        method: "POST",
        body: JSON.stringify({ jobId }),
      });

      if (loading) loading.classList.add("hidden");
      if (!container) return;

      if (!data.success) {
        container.innerHTML = `<div class="p-4 bg-red-50 text-red-700 text-sm rounded">Không thể tải bộ câu hỏi lúc này: ${esc(data.message || "")}</div>`;
        return;
      }

      container.dataset.loaded = "true";
      const questions = Array.isArray(data.data) ? data.data : (data.data && data.data.questions) || [];
      renderInterviewQuestions(container, questions);
    } catch (err) {
      if (loading) loading.classList.add("hidden");
      if (container) {
        container.innerHTML = `<div class="p-4 bg-red-50 text-red-700 text-sm rounded">${esc((err && err.message) || "Lỗi kết nối khi tạo câu hỏi phỏng vấn.")}</div>`;
      }
    }
  }

  // =========================================================================
  // 3. Employer: AI Smart Job Description Generator
  // =========================================================================
  function extractGeneratedJdHtml(generated) {
    if (!generated) return "";
    if (typeof generated === "string") return generated;
    return generated.descriptionHtml || generated.text || "";
  }

  async function handleGenerateJdClick(triggerBtn, fields) {
    const { titleInput, positionSelect, skillsInput, workingFormSelect, descTextarea } = fields;
    const title = titleInput ? titleInput.value.trim() : "";
    if (!title) {
      toast('Vui lòng nhập "Tên công việc" trước khi nhờ AI tạo bản mô tả chi tiết.', "warning");
      if (titleInput) titleInput.focus();
      return;
    }

    const originalBtnHtml = triggerBtn.innerHTML;
    triggerBtn.disabled = true;
    triggerBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1.5"></i> AI đang soạn thảo JD...';

    try {
      const data = await fetchJson("/api/ai/generate-jd", {
        method: "POST",
        body: JSON.stringify({
          title,
          position: positionSelect ? positionSelect.value : "middle",
          skills: skillsInput ? skillsInput.value : "",
          workingForm: workingFormSelect ? workingFormSelect.value : "office",
        }),
      });

      if (!data.success) {
        toast(data.message || "Không thể tạo mô tả lúc này.", "error");
        return;
      }

      descTextarea.value = extractGeneratedJdHtml(data.data);
      toast(
        "✨ Đã sinh bản mô tả công việc (JD) chuyên nghiệp thành công! Bạn có thể chỉnh sửa lại trước khi lưu.",
        "success"
      );
      descTextarea.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (err) {
      toast((err && err.message) || "Lỗi kết nối khi gọi AI tạo mô tả.", "error");
    } finally {
      triggerBtn.disabled = false;
      triggerBtn.innerHTML = originalBtnHtml;
    }
  }

  window.initAiJdGenerator = function () {
    const triggerBtn = $id("btnAiGenerateJd");
    const descTextarea = $id("description");
    if (!triggerBtn || !descTextarea) return;
    if (triggerBtn.dataset.boundAi === "true") return;
    triggerBtn.dataset.boundAi = "true";

    const fields = {
      titleInput: $id("title"),
      positionSelect: $id("position"),
      skillsInput: $id("skills"),
      workingFormSelect: $id("workingForm"),
      descTextarea,
    };

    triggerBtn.addEventListener("click", () => handleGenerateJdClick(triggerBtn, fields));
  };

  // =========================================================================
  // 4. Employer: AI CV Screening & Executive Summary
  // =========================================================================
  async function handleScreenCvClick(btn, applicationId, resultCard, loading) {
    btn.disabled = true;
    btn.classList.add("opacity-75");
    if (loading) loading.classList.remove("hidden");
    resultCard.classList.add("hidden");

    try {
      const data = await fetchJson(`/api/ai/screen-cv/${encodeURIComponent(applicationId)}`, { method: "POST" });

      if (!data.success) {
        toast(data.message || "Không thể sàng lọc hồ sơ bằng AI.", "error");
        return;
      }

      renderScreenResult(data.data);
      resultCard.classList.remove("hidden");
      resultCard.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (err) {
      toast((err && err.message) || "Lỗi kết nối khi chạy AI sàng lọc CV.", "error");
    } finally {
      btn.disabled = false;
      btn.classList.remove("opacity-75");
      if (loading) loading.classList.add("hidden");
    }
  }

  window.initAiCvScreening = function (applicationId) {
    const btn = $id("btnAiScreenCv");
    const resultCard = $id("aiScreenResultCard");
    const loading = $id("aiScreenLoading");

    if (!btn || !resultCard) return;
    if (btn.dataset.boundAi === "true") return;
    btn.dataset.boundAi = "true";

    btn.addEventListener("click", () => handleScreenCvClick(btn, applicationId, resultCard, loading));
  };

  // =========================================================================
  // 5. Admin: AI Market Insights Report (GLOBAL)
  // =========================================================================
  function toggleHiddenEl(el, shouldHide) {
    if (el) el.classList.toggle("hidden", shouldHide);
  }

  window.openAiMarketInsights = async function () {
    const modal = $id("modalAiMarketInsights");
    if (!modal) {
      toast("Không tìm thấy giao diện báo cáo thị trường AI.", "error");
      return;
    }

    openFlexModal(modal, true);

    const content = $id("aiMarketContent");
    const loading = $id("aiMarketLoading");

    if ((content && content.dataset.loaded === "true") || window.__aiMarketInsightsLoading) return;
    window.__aiMarketInsightsLoading = true;

    toggleHiddenEl(loading, false);
    toggleHiddenEl(content, true);

    try {
      const data = await fetchJson("/api/ai/market-insights");
      toggleHiddenEl(loading, true);

      if (!data.success) {
        toast(data.message || "Không thể tải báo cáo thị trường lúc này.", "error");
        closeFlexModal(modal, true);
        return;
      }

      if (content) content.dataset.loaded = "true";
      renderMarketInsights(data.data);
      toggleHiddenEl(content, false);
    } catch (err) {
      toggleHiddenEl(loading, true);
      toast("Lỗi kết nối khi tải báo cáo thị trường AI: " + ((err && err.message) || ""), "error");
      closeFlexModal(modal, true);
    } finally {
      window.__aiMarketInsightsLoading = false;
    }
  };

  function bindMarketInsightsModal() {
    const modalMarket = $id("modalAiMarketInsights");
    const closeBtnMarket = $id("btnCloseAiMarketInsights");
    if (closeBtnMarket && modalMarket) {
      closeBtnMarket.addEventListener("click", () => closeFlexModal(modalMarket, true));
      modalMarket.addEventListener("click", (e) => {
        if (e.target === modalMarket) closeFlexModal(modalMarket, true);
      });
    }

    const btnOpenMarket = $id("btnAiMarketInsights");
    if (btnOpenMarket) {
      btnOpenMarket.addEventListener("click", () => window.openAiMarketInsights());
    }
  }

  function handleGlobalEscape(e) {
    if (e.key !== "Escape") return;
    const openModals = document.querySelectorAll(
      "#modalAiCvMatch.flex, #modalAiInterview.flex, #modalAiMarketInsights.flex, .fixed.inset-0.z-50.flex, [data-modal-flex].flex"
    );
    openModals.forEach((m) => {
      const isAiModal = m.id && m.id.startsWith("modalAi");
      if (!isAiModal && !m.hasAttribute("data-modal-flex")) {
        m.classList.add("hidden");
        return;
      }
      closeFlexModal(m, m.id === "modalAiMarketInsights");
    });
    document.body.style.overflow = "";
  }

  document.addEventListener("DOMContentLoaded", () => {
    bindMarketInsightsModal();
    if ($id("btnAiGenerateJd")) {
      window.initAiJdGenerator();
    }
    document.addEventListener("keydown", handleGlobalEscape);
  });
})();
