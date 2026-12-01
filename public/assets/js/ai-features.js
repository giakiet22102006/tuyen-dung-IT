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
  // 1. Candidate: AI CV Match & Gap Analysis
  // =========================================================================
  window.initAiCvMatch = function (jobId) {
    const modal = $id("modalAiCvMatch");
    const openBtn = $id("btnOpenAiCvMatch");
    const closeBtn = $id("btnCloseAiCvMatch");
    const form = $id("formAiCvMatch");
    const loading = $id("aiCvMatchLoading");
    const resultDiv = $id("aiCvMatchResult");

    if (!modal || !openBtn) return;
    if (modal.parentElement !== document.body) {
      document.body.appendChild(modal);
    }
    if (openBtn.dataset.boundAi === "true") return;
    openBtn.dataset.boundAi = "true";

    function openAiMatchModal() {
      modal.classList.remove("hidden");
      modal.classList.add("flex");
      document.body.style.overflow = "hidden";
    }

    function closeAiMatchModal() {
      modal.classList.add("hidden");
      modal.classList.remove("flex");
      document.body.style.overflow = "";
    }

    openBtn.addEventListener("click", openAiMatchModal);

    if (closeBtn) {
      closeBtn.addEventListener("click", closeAiMatchModal);
    }

    modal.addEventListener("click", (e) => {
      if (e.target === modal) {
        closeAiMatchModal();
      }
    });

    const dropzone = $id("dropzoneAiCvMatch");
    const fileInputEl = $id("aiCvFileInput");
    const dropzonePrompt = $id("aiDropzonePrompt");
    const filePreview = $id("aiCvFilePreview");
    const fileNameSpan = $id("aiCvFileName");
    const fileSizeSpan = $id("aiCvFileSize");

    function formatAiFileSize(bytes) {
      if (bytes < 1024) return bytes + " B";
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
      return (bytes / (1024 * 1024)).toFixed(2) + " MB";
    }

    function handleAiCvFile(file) {
      if (!file) return;
      if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
        toast("Hệ thống chỉ chấp nhận file CV ở định dạng PDF.", "warning");
        if (fileInputEl) fileInputEl.value = "";
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        toast("Kích thước file PDF không được vượt quá 5MB.", "error");
        if (fileInputEl) fileInputEl.value = "";
        return;
      }
      if (dropzonePrompt) dropzonePrompt.classList.add("hidden");
      if (filePreview) filePreview.classList.remove("hidden");
      if (fileNameSpan) fileNameSpan.textContent = file.name;
      if (fileSizeSpan) fileSizeSpan.textContent = formatAiFileSize(file.size);
    }

    if (fileInputEl) {
      fileInputEl.addEventListener("change", (e) => {
        if (e.target.files && e.target.files[0]) {
          handleAiCvFile(e.target.files[0]);
        }
      });
    }

    if (dropzone) {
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
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
          if (fileInputEl) fileInputEl.files = e.dataTransfer.files;
          handleAiCvFile(e.dataTransfer.files[0]);
        }
      });
    }

    if (form) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const fileInput = $id("aiCvFileInput");
        const cvTextInput = $id("aiCvTextInput");

        const formData = new FormData();
        formData.append("jobId", jobId);

        if (fileInput && fileInput.files && fileInput.files[0]) {
          formData.append("cv", fileInput.files[0]);
        } else if (cvTextInput && cvTextInput.value.trim()) {
          formData.append("cvText", cvTextInput.value.trim());
        } else {
          toast("Vui lòng chọn 1 file PDF CV hoặc dán văn bản tóm tắt CV của bạn.", "warning");
          return;
        }

        form.classList.add("hidden");
        if (loading) loading.classList.remove("hidden");
        if (resultDiv) resultDiv.classList.add("hidden");

        try {
          const data = await fetchJson("/api/ai/match-cv", {
            method: "POST",
            body: formData,
          });
          if (loading) loading.classList.add("hidden");

          if (!data.success) {
            toast(data.message || "Không thể phân tích CV lúc này. Vui lòng thử lại.", "error");
            form.classList.remove("hidden");
            return;
          }

          renderMatchResult(data.data);
          if (resultDiv) resultDiv.classList.remove("hidden");
        } catch (err) {
          console.error(err);
          if (loading) loading.classList.add("hidden");
          toast((err && err.message) || "Lỗi kết nối máy chủ khi phân tích AI. Vui lòng thử lại.", "error");
          form.classList.remove("hidden");
        }
      });
    }

    function renderMatchResult(match) {
      const scoreEl = $id("aiMatchScore");
      const summaryEl = $id("aiMatchSummary");
      const matchedSkillsEl = $id("aiMatchedSkills");
      const missingSkillsEl = $id("aiMissingSkills");
      const adviceEl = $id("aiMatchAdvice");

      const score = match.matchScore || 0;
      if (scoreEl) {
        scoreEl.innerText = score + "%";
        scoreEl.className =
          "text-4xl font-black " +
          (score >= 80 ? "text-emerald-600" : score >= 60 ? "text-blue-600" : "text-amber-600");
      }

      if (summaryEl) summaryEl.innerText = match.summary || "";

      if (matchedSkillsEl) {
        matchedSkillsEl.innerHTML =
          (match.matchedSkills || [])
            .map(
              (s) =>
                `<span class="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full text-xs font-semibold"><i class="fa-solid fa-check text-[10px]"></i> ${esc(s)}</span>`
            )
            .join(" ") || '<span class="text-xs text-gray-500">Chưa ghi nhận kỹ năng khớp trực tiếp</span>';
      }

      if (missingSkillsEl) {
        missingSkillsEl.innerHTML =
          (match.missingSkills || [])
            .map(
              (s) =>
                `<span class="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-50 text-amber-700 border border-amber-200 rounded-full text-xs font-semibold"><i class="fa-solid fa-triangle-exclamation text-[10px]"></i> ${esc(s)}</span>`
            )
            .join(" ") || '<span class="text-xs text-gray-500">CV đáp ứng đầy đủ yêu cầu chính</span>';
      }

      if (adviceEl) {
        const list = Array.isArray(match.advice) ? match.advice : [];
        adviceEl.innerHTML = list
          .map(
            (adv) =>
              `<li class="flex items-start gap-2 text-sm text-gray-700"><i class="fa-solid fa-lightbulb text-amber-500 mt-1 shrink-0"></i> <span>${esc(adv)}</span></li>`
          )
          .join("");
      }
    }

    const resetBtn = $id("btnResetAiCvMatch");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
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
    if (modal.parentElement !== document.body) {
      document.body.appendChild(modal);
    }
    if (openBtn.dataset.boundAi === "true") return;
    openBtn.dataset.boundAi = "true";

    function closeInterviewModal() {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
      document.body.style.overflow = '';
    }

    openBtn.addEventListener("click", async () => {
      modal.classList.remove("hidden");
      modal.classList.add("flex");
      document.body.style.overflow = "hidden";

      if (container && container.dataset.loaded !== "true") {
        await loadQuestions();
      }
    });

    if (closeBtn) {
      closeBtn.addEventListener('click', closeInterviewModal);
    }

    modal.addEventListener("click", (e) => {
      if (e.target === modal) {
        closeInterviewModal();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
        closeInterviewModal();
      }
    });

    async function loadQuestions() {
      if (loading) loading.classList.remove("hidden");
      if (container) container.innerHTML = "";

      try {
        const data = await fetchJson("/api/ai/interview-prep", {
          method: "POST",
          body: JSON.stringify({ jobId }),
        });

        if (loading) loading.classList.add("hidden");

        if (!data.success) {
          if (container) {
            container.innerHTML = `<div class="p-4 bg-red-50 text-red-700 text-sm rounded">Không thể tải bộ câu hỏi lúc này: ${esc(data.message || "")}</div>`;
          }
          return;
        }

        if (container) {
          container.dataset.loaded = "true";
          const questions = Array.isArray(data.data) ? data.data : (data.data && data.data.questions) || [];
          renderQuestions(questions);
        }
      } catch (err) {
        console.error(err);
        if (loading) loading.classList.add("hidden");
        if (container) {
          container.innerHTML = `<div class="p-4 bg-red-50 text-red-700 text-sm rounded">${esc((err && err.message) || "Lỗi kết nối khi tạo câu hỏi phỏng vấn.")}</div>`;
        }
      }
    }

    function renderQuestions(questions) {
      if (!questions || !questions.length) {
        container.innerHTML = `<p class="text-sm text-gray-500">Chưa có câu hỏi phỏng vấn cho vị trí này.</p>`;
        return;
      }

      container.innerHTML = questions
        .map((item, index) => {
          const isTech = (item.type || "").toLowerCase() === "technical";
          const badgeColor = isTech
            ? "bg-blue-50 text-[#0088FF] border-blue-200"
            : "bg-purple-50 text-purple-700 border-purple-200";
          const badgeLabel = isTech ? "Kỹ thuật (Technical)" : "Hành vi (Behavioral)";

          return `
            <div class="border border-gray-200 rounded-lg p-4 bg-white shadow-xs">
              <div class="flex items-center justify-between gap-2 mb-2">
                <span class="text-xs font-bold text-gray-500 uppercase">Câu hỏi #${index + 1}</span>
                <span class="text-xs font-semibold px-2.5 py-0.5 rounded-full border ${badgeColor}">${badgeLabel}</span>
              </div>
              <h4 class="font-bold text-gray-900 text-base mb-3 leading-snug">${esc(item.question)}</h4>
              
              <details class="group bg-gray-50 rounded-lg p-3 border border-gray-200/80 cursor-pointer">
                <summary class="flex items-center justify-between font-semibold text-xs text-[#0088FF] select-none">
                  <span class="flex items-center gap-1.5"><i class="fa-solid fa-sparkles"></i> Gợi ý trả lời & Ý chính từ AI</span>
                  <i class="fa-solid fa-chevron-down group-open:rotate-180 transition-transform"></i>
                </summary>
                <div class="mt-3 pt-3 border-t border-gray-200 text-sm text-gray-700 leading-relaxed">
                  <p class="font-medium text-gray-900 mb-1.5">💡 Định hướng câu trả lời:</p>
                  <p class="text-gray-700 mb-3">${esc(item.suggestedAnswer || "")}</p>
                  ${
                    item.keyPoints && item.keyPoints.length
                      ? `<p class="font-medium text-gray-900 text-xs mb-1">Các ý chính cần làm nổi bật:</p>
                         <ul class="list-disc list-inside text-xs text-gray-600 space-y-1">
                           ${item.keyPoints.map((kp) => `<li>${esc(kp)}</li>`).join("")}
                         </ul>`
                      : ""
                  }
                </div>
              </details>
            </div>
          `;
        })
        .join("");
    }
  };

  // =========================================================================
  // 3. Employer: AI Smart Job Description Generator
  // =========================================================================
  window.initAiJdGenerator = function () {
    const triggerBtn = $id("btnAiGenerateJd");
    const titleInput = $id("title");
    const positionSelect = $id("position");
    const skillsInput = $id("skills");
    const workingFormSelect = $id("workingForm");
    const descTextarea = $id("description");

    if (!triggerBtn || !descTextarea) return;
    if (triggerBtn.dataset.boundAi === "true") return;
    triggerBtn.dataset.boundAi = "true";

    triggerBtn.addEventListener("click", async () => {
      const title = titleInput ? titleInput.value.trim() : "";
      if (!title) {
        toast('Vui lòng nhập "Tên công việc" trước khi nhờ AI tạo bản mô tả chi tiết.', "warning");
        if (titleInput) titleInput.focus();
        return;
      }

      const position = positionSelect ? positionSelect.value : "middle";
      const skills = skillsInput ? skillsInput.value : "";
      const workingForm = workingFormSelect ? workingFormSelect.value : "office";

      const originalBtnHtml = triggerBtn.innerHTML;
      triggerBtn.disabled = true;
      triggerBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1.5"></i> AI đang soạn thảo JD...`;

      try {
        const data = await fetchJson("/api/ai/generate-jd", {
          method: "POST",
          body: JSON.stringify({ title, position, skills, workingForm }),
        });

        if (!data.success) {
          toast(data.message || "Không thể tạo mô tả lúc này.", "error");
          return;
        }

        const generated = data.data;
        const htmlContent =
          generated.descriptionHtml || generated.text || (typeof generated === "string" ? generated : "");

        descTextarea.value = htmlContent;
        toast(
          "✨ Đã sinh bản mô tả công việc (JD) chuyên nghiệp thành công! Bạn có thể chỉnh sửa lại trước khi lưu.",
          "success"
        );
        descTextarea.scrollIntoView({ behavior: "smooth", block: "center" });
      } catch (err) {
        console.error(err);
        toast((err && err.message) || "Lỗi kết nối khi gọi AI tạo mô tả.", "error");
      } finally {
        triggerBtn.disabled = false;
        triggerBtn.innerHTML = originalBtnHtml;
      }
    });
  };

  // =========================================================================
  // 4. Employer: AI CV Screening & Executive Summary
  // =========================================================================
  window.initAiCvScreening = function (applicationId) {
    const btn = $id("btnAiScreenCv");
    const resultCard = $id("aiScreenResultCard");
    const loading = $id("aiScreenLoading");

    if (!btn || !resultCard) return;
    if (btn.dataset.boundAi === "true") return;
    btn.dataset.boundAi = "true";

    btn.addEventListener("click", async () => {
      btn.disabled = true;
      btn.classList.add("opacity-75");
      if (loading) loading.classList.remove("hidden");
      resultCard.classList.add("hidden");

      try {
        const data = await fetchJson(`/api/ai/screen-cv/${encodeURIComponent(applicationId)}`, {
          method: "POST",
        });

        if (!data.success) {
          toast(data.message || "Không thể sàng lọc hồ sơ bằng AI.", "error");
          return;
        }

        renderScreenResult(data.data);
        resultCard.classList.remove("hidden");
        resultCard.scrollIntoView({ behavior: "smooth", block: "center" });
      } catch (err) {
        console.error(err);
        toast((err && err.message) || "Lỗi kết nối khi chạy AI sàng lọc CV.", "error");
      } finally {
        btn.disabled = false;
        btn.classList.remove("opacity-75");
        if (loading) loading.classList.add("hidden");
      }
    });

    function renderScreenResult(screen) {
      const scoreEl = $id("aiScreenScore");
      const summaryEl = $id("aiScreenSummary");
      const strengthsEl = $id("aiScreenStrengths");
      const concernsEl = $id("aiScreenConcerns");
      const recBadge = $id("aiScreenRecommendation");

      const score = screen.matchScore || 0;
      if (scoreEl) {
        scoreEl.innerText = score + "%";
        scoreEl.className =
          "text-3xl font-black " +
          (score >= 80 ? "text-emerald-600" : score >= 60 ? "text-blue-600" : "text-amber-600");
      }

      if (summaryEl) summaryEl.innerText = screen.executiveSummary || screen.candidateSummary || "";

      const strengthsList = screen.strengths || screen.pros || [];
      if (strengthsEl) {
        strengthsEl.innerHTML = strengthsList
          .map(
            (s) =>
              `<li class="flex items-start gap-2 text-sm text-gray-700"><i class="fa-solid fa-circle-check text-emerald-600 mt-1 shrink-0 text-xs"></i><span>${esc(s)}</span></li>`
          )
          .join("");
      }

      const concernsList = screen.concerns || screen.cons || [];
      if (concernsEl) {
        concernsEl.innerHTML = concernsList
          .map(
            (c) =>
              `<li class="flex items-start gap-2 text-sm text-gray-700"><i class="fa-solid fa-circle-question text-amber-500 mt-1 shrink-0 text-xs"></i><span>${esc(c)}</span></li>`
          )
          .join("");
      }

      if (recBadge) {
        const rec = screen.recommendation;
        let badgeClass = "bg-blue-50 text-blue-700 border-blue-200";
        let badgeText = "Nên phỏng vấn";
        if (rec === "hire_interview") {
          badgeClass = "bg-emerald-50 text-emerald-700 border-emerald-200";
          badgeText = "Khuyên nên phỏng vấn (Ưu tiên)";
        } else if (rec === "consider") {
          badgeClass = "bg-amber-50 text-amber-700 border-amber-200";
          badgeText = "Cân nhắc / Dự phòng";
        } else if (rec === "reject") {
          badgeClass = "bg-red-50 text-red-700 border-red-200";
          badgeText = "Không phù hợp yêu cầu";
        }
        recBadge.className = `inline-flex items-center px-3 py-1 rounded-full text-xs font-bold border ${badgeClass}`;
        recBadge.innerText = badgeText;
      }
    }
  };

  // =========================================================================
  // 5. Admin: AI Market Insights Report (GLOBAL)
  // =========================================================================
  window.openAiMarketInsights = async function () {
    const modal = $id("modalAiMarketInsights");
    if (!modal) {
      console.error("Không tìm thấy #modalAiMarketInsights");
      toast("Không tìm thấy giao diện báo cáo thị trường AI.", "error");
      return;
    }

    modal.classList.remove("hidden");
    modal.classList.add("flex");
    modal.style.display = "flex";

    const content = $id("aiMarketContent");
    const loading = $id("aiMarketLoading");

    if (content && content.dataset.loaded === "true") {
      return;
    }
    if (window.__aiMarketInsightsLoading) {
      return;
    }
    window.__aiMarketInsightsLoading = true;

    if (loading) loading.classList.remove("hidden");
    if (content) content.classList.add("hidden");

    try {
      const data = await fetchJson("/api/ai/market-insights");
      if (loading) loading.classList.add("hidden");

      if (!data.success) {
        toast(data.message || "Không thể tải báo cáo thị trường lúc này.", "error");
        modal.classList.add("hidden");
        modal.classList.remove("flex");
        modal.style.display = "none";
        return;
      }

      if (content) content.dataset.loaded = "true";
      renderInsights(data.data);
      if (content) content.classList.remove("hidden");
    } catch (err) {
      console.error(err);
      if (loading) loading.classList.add("hidden");
      toast("Lỗi kết nối khi tải báo cáo thị trường AI: " + ((err && err.message) || ""), "error");
      modal.classList.add("hidden");
      modal.classList.remove("flex");
      modal.style.display = "none";
    } finally {
      window.__aiMarketInsightsLoading = false;
    }

    function renderInsights(marketData) {
      const { insights } = marketData;

      const hotSkillsDiv = $id("aiMarketHotSkills");
      const salaryEl = $id("aiMarketSalary");
      const demandEl = $id("aiMarketDemand");
      const adviceEl = $id("aiMarketAdvice");

      if (hotSkillsDiv) {
        const skills = Array.isArray(insights.hotSkills) ? insights.hotSkills : [];
        hotSkillsDiv.innerHTML = skills
          .map(
            (sk) =>
              `<span class="px-3 py-1 rounded-full bg-blue-50 text-[#0088FF] border border-blue-200 text-xs font-bold inline-flex items-center gap-1.5"><i class="fa-solid fa-fire text-amber-500"></i> ${esc(sk)}</span>`
          )
          .join(" ");
      }

      if (salaryEl) salaryEl.innerText = insights.salaryTrends || "";
      if (demandEl) demandEl.innerText = insights.hiringDemand || "";
      if (adviceEl) adviceEl.innerText = insights.strategicAdvice || "";
    }
  };

  document.addEventListener("DOMContentLoaded", () => {
    const modalMarket = $id("modalAiMarketInsights");
    const closeBtnMarket = $id("btnCloseAiMarketInsights");
    if (closeBtnMarket && modalMarket) {
      closeBtnMarket.addEventListener("click", () => {
        modalMarket.classList.add("hidden");
        modalMarket.classList.remove("flex");
        modalMarket.style.display = "none";
      });
      modalMarket.addEventListener("click", (e) => {
        if (e.target === modalMarket) {
          modalMarket.classList.add("hidden");
          modalMarket.classList.remove("flex");
          modalMarket.style.display = "none";
        }
      });
    }

    const btnOpenMarket = $id("btnAiMarketInsights");
    if (btnOpenMarket) {
      btnOpenMarket.addEventListener("click", () => {
        window.openAiMarketInsights();
      });
    }

    if ($id("btnAiGenerateJd")) {
      window.initAiJdGenerator();
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        document
          .querySelectorAll("#modalAiCvMatch.flex, #modalAiInterview.flex, #modalAiMarketInsights.flex, .fixed.inset-0.z-50.flex")
          .forEach((m) => {
            m.classList.add("hidden");
            m.classList.remove("flex");
            if (m.id === "modalAiMarketInsights") {
              m.style.display = "none";
            }
          });
        document.body.style.overflow = "";
      }
    });
  });
})();
