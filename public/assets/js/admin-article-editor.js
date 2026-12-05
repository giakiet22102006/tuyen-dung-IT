// public/assets/js/admin-article-editor.js
(function () {
  "use strict";

  const $id = (id) => (window.$id ? window.$id(id) : document.getElementById(id));
  const toast = (msg, type = "warning") => {
    if (typeof window.showToast === "function") {
      window.showToast(msg, type);
    }
  };

  const SIMPLE_FIELD_MAP = [
    ["title", "formTitle"],
    ["slug", "formSlug"],
    ["category", "formCategory"],
    ["targetAudience", "formTargetAudience"],
    ["summary", "formSummary"],
    ["content", "formContent"],
    ["readingTime", "formReadingTime"],
  ];

  const SOURCE_FIELD_MAP = [
    ["sourceName", "formSourceName"],
    ["sourceUrl", "formSourceUrl"],
    ["originalAuthor", "formOriginalAuthor"],
  ];

  function assignFields(data, mappings) {
    mappings.forEach(([key, elId]) => {
      const el = $id(elId);
      if (data[key] && el) el.value = data[key];
    });
  }

  function bindThumbnailPreview(fileInputId, previewId, urlInputId, fileNameId) {
    const fileInput = $id(fileInputId);
    const preview = $id(previewId);
    const urlInput = $id(urlInputId);
    const fileNameEl = $id(fileNameId);

    if (fileInput && preview) {
      fileInput.addEventListener("change", () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) {
          if (fileNameEl) fileNameEl.textContent = "Chưa chọn tệp";
          return;
        }
        if (fileNameEl) fileNameEl.textContent = file.name;
        const reader = new FileReader();
        reader.onload = (e) => {
          preview.src = e.target.result;
        };
        reader.readAsDataURL(file);
      });
    }

    if (urlInput && preview) {
      urlInput.addEventListener("input", () => {
        const val = urlInput.value.trim();
        if (val) preview.src = val;
      });
    }
  }

  function bindOriginalSourceToggle(trueId, falseId, groupId) {
    const radioTrue = $id(trueId);
    const radioFalse = $id(falseId);
    const group = $id(groupId);
    if (!radioTrue || !radioFalse || !group) return null;

    const toggle = () => group.classList.toggle("hidden", !radioFalse.checked);
    radioTrue.addEventListener("change", toggle);
    radioFalse.addEventListener("change", toggle);
    return toggle;
  }

  function bindGatedVisibility(audienceId, groupId, targetTextId, isGatedId, runInitially) {
    const audienceEl = $id(audienceId);
    const groupEl = $id(groupId);
    const targetTextEl = $id(targetTextId);
    const isGatedEl = $id(isGatedId);
    if (!audienceEl || !groupEl) return null;

    function update() {
      const val = audienceEl.value;
      const isAll = val === "all";
      groupEl.classList.toggle("hidden", isAll);
      if (isAll && isGatedEl) isGatedEl.checked = false;
      if (!isAll && targetTextEl) {
        targetTextEl.textContent = val === "employer" ? "Nhà tuyển dụng" : "Ứng viên IT";
      }
    }

    audienceEl.addEventListener("change", update);
    if (runInitially) update();
    return update;
  }

  function bindAiTabs() {
    const tabCreate = $id("tabAiCreateBtn");
    const tabCurate = $id("tabAiCurateBtn");
    const panelCreate = $id("panelAiCreate");
    const panelCurate = $id("panelAiCurate");
    if (!tabCreate || !tabCurate || !panelCreate || !panelCurate) return;

    const inactiveCls = "px-[12px] py-[5px] rounded-[6px] text-gray-600 hover:text-gray-900 transition cursor-pointer";
    tabCreate.addEventListener("click", () => {
      tabCreate.className = "px-[12px] py-[5px] rounded-[6px] bg-[#0088FF] text-white transition cursor-pointer";
      tabCurate.className = inactiveCls;
      panelCreate.classList.remove("hidden");
      panelCurate.classList.add("hidden");
    });

    tabCurate.addEventListener("click", () => {
      tabCurate.className = "px-[12px] py-[5px] rounded-[6px] bg-indigo-700 text-white transition cursor-pointer";
      tabCreate.className = inactiveCls;
      panelCurate.classList.remove("hidden");
      panelCreate.classList.add("hidden");
    });
  }

  function populateArticleForm(data, updateGated, toggleSourceFields) {
    assignFields(data, SIMPLE_FIELD_MAP);

    const gatedEl = $id("formIsGated");
    if (data.isGated !== undefined && gatedEl) gatedEl.checked = Boolean(data.isGated);

    if (data.thumbnail) {
      const thumbInput = $id("formThumbnail");
      const thumbPreview = $id("thumbnailPreview");
      if (thumbInput) thumbInput.value = data.thumbnail;
      if (thumbPreview) thumbPreview.src = data.thumbnail;
    }

    if (updateGated) updateGated();

    const tagsEl = $id("formTags");
    if (Array.isArray(data.tags) && tagsEl) tagsEl.value = data.tags.join(", ");

    const radio = $id(data.isOriginal === false ? "radioOriginalFalse" : "radioOriginalTrue");
    if (radio) radio.checked = true;
    if (toggleSourceFields) toggleSourceFields();
    if (data.isOriginal === false) assignFields(data, SOURCE_FIELD_MAP);

    const titleEl = $id("formTitle");
    if (titleEl) titleEl.scrollIntoView({ behavior: "smooth" });
  }

  async function runAiArticleAction(opts) {
    const aiStatusAlert = $id("aiStatusAlert");
    const aiStatusText = $id("aiStatusText");

    opts.btn.disabled = true;
    opts.btn.innerHTML = opts.loadingHtml;
    if (aiStatusAlert) {
      aiStatusAlert.classList.remove("hidden");
      aiStatusAlert.classList.add("flex");
    }
    if (aiStatusText) aiStatusText.textContent = opts.statusPending;

    try {
      const resData = await window.itjFetchJson(opts.endpoint, {
        method: "POST",
        body: JSON.stringify(opts.payload),
      });
      if (resData.success && resData.data) {
        opts.onSuccess(resData.data);
        if (aiStatusText) aiStatusText.textContent = opts.statusSuccess;
      } else {
        toast(resData.message || opts.errorFallback, "error");
        if (aiStatusAlert) aiStatusAlert.classList.add("hidden");
      }
    } catch (err) {
      toast("Lỗi kết nối AI: " + ((err && err.message) || "Vui lòng thử lại."), "error");
      if (aiStatusAlert) aiStatusAlert.classList.add("hidden");
    } finally {
      opts.btn.disabled = false;
      opts.btn.innerHTML = opts.defaultHtml;
    }
  }

  function bindAiActions(adminPath, onPopulate) {
    const btnCreate = $id("btnExecuteAiCreate");
    if (btnCreate) {
      btnCreate.addEventListener("click", () => {
        const topicInput = $id("aiTopicInput");
        const audienceSelect = $id("aiAudienceSelect");
        const topic = topicInput ? topicInput.value.trim() : "";
        if (!topic) {
          toast("Vui lòng nhập chủ đề / ý tưởng bài viết để AI soạn thảo.", "warning");
          if (topicInput) topicInput.focus();
          return;
        }
        runAiArticleAction({
          btn: btnCreate,
          loadingHtml: '<i class="fa-solid fa-circle-notch fa-spin"></i> Đang viết bài...',
          defaultHtml: '<i class="fa-solid fa-bolt text-yellow-400"></i> Tự Động Viết Bằng AI',
          endpoint: `/${encodeURIComponent(adminPath)}/articles/ai-generate`,
          payload: { topic, targetAudience: audienceSelect ? audienceSelect.value : "candidate" },
          statusPending: "🤖 AI Gemini đang nghiên cứu chủ đề và soạn thảo cẩm nang IT... Vui lòng đợi trong giây lát!",
          statusSuccess: "✅ Đã soạn thảo cẩm nang IT thành công! Vui lòng rà soát lại và bấm Lưu.",
          errorFallback: "Lỗi khi gọi AI",
          onSuccess: onPopulate,
        });
      });
    }

    const btnCurate = $id("btnExecuteAiCurate");
    if (btnCurate) {
      btnCurate.addEventListener("click", () => {
        const urlInput = $id("aiSourceUrlInput");
        const rawInput = $id("aiRawContentInput");
        const audienceSelect = $id("aiCurateAudienceSelect");
        const sourceUrl = urlInput ? urlInput.value.trim() : "";
        const rawContent = rawInput ? rawInput.value.trim() : "";
        if (!sourceUrl && !rawContent) {
          toast("Vui lòng nhập link bài viết gốc hoặc dán nội dung thô cần biên tập.", "warning");
          if (urlInput) urlInput.focus();
          return;
        }
        runAiArticleAction({
          btn: btnCurate,
          loadingHtml: '<i class="fa-solid fa-circle-notch fa-spin"></i> Đang trích xuất & biên tập...',
          defaultHtml: '<i class="fa-solid fa-wand-magic-sparkles text-amber-300"></i> AI Trích Xuất & Biên Tập Lại',
          endpoint: `/${encodeURIComponent(adminPath)}/articles/ai-curate`,
          payload: { sourceUrl, rawContent, targetAudience: audienceSelect ? audienceSelect.value : "candidate" },
          statusPending: "🌐 AI Gemini đang phân tích nguồn bài viết và biên tập lại thành cẩm nang chuẩn mực...",
          statusSuccess: "✅ Đã trích xuất nguồn và biên tập thành công! Vui lòng rà soát lại và bấm Lưu.",
          errorFallback: "Lỗi khi gọi AI trích nguồn",
          onSuccess: onPopulate,
        });
      });
    }
  }

  function initAdminArticleEditor() {
    const articleForm = $id("articleForm");
    const adminPath = (articleForm && articleForm.getAttribute("data-admin-path")) || "admin";

    bindThumbnailPreview("inputThumbnailFile", "thumbnailPreview", "formThumbnail", "selectedFileName");
    const toggleCreateSource = bindOriginalSourceToggle("radioOriginalTrue", "radioOriginalFalse", "sourceFieldsGroup");
    const updateCreateGated = bindGatedVisibility("formTargetAudience", "gatedControlGroup", "gatedTargetText", "formIsGated", true);

    bindThumbnailPreview("inputEditThumbnailFile", "editThumbnailPreview", "editFormThumbnail", "selectedEditFileName");
    bindOriginalSourceToggle("radioEditOriginalTrue", "radioEditOriginalFalse", "editSourceFieldsGroup");
    bindGatedVisibility("editFormTargetAudience", "editGatedControlGroup", "editGatedTargetText", "editFormIsGated", false);

    bindAiTabs();
    bindAiActions(adminPath, (data) => populateArticleForm(data, updateCreateGated, toggleCreateSource));
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAdminArticleEditor);
  } else {
    initAdminArticleEditor();
  }
})();
