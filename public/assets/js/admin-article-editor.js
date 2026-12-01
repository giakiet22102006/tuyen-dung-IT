// public/assets/js/admin-article-editor.js
(function () {
  "use strict";

  function initAdminArticleEditor() {
    const $id = (id) => (window.$id ? window.$id(id) : document.getElementById(id));
    const toast = (msg, type = "warning") => {
      if (typeof window.showToast === "function") {
        window.showToast(msg, type);
      }
    };

    const articleForm = $id("articleForm");
    const adminPath = (articleForm && articleForm.getAttribute("data-admin-path")) || "admin";

    // Helper: Bind thumbnail file + URL preview for create or edit IDs
    function bindThumbnailPreview(fileInputId, previewId, urlInputId, fileNameId) {
      const fileInput = $id(fileInputId);
      const preview = $id(previewId);
      const urlInput = $id(urlInputId);
      const fileNameEl = $id(fileNameId);

      if (fileInput && preview) {
        fileInput.addEventListener("change", () => {
          const file = fileInput.files && fileInput.files[0];
          if (file) {
            if (fileNameEl) fileNameEl.textContent = file.name;
            const reader = new FileReader();
            reader.onload = (e) => {
              preview.src = e.target.result;
            };
            reader.readAsDataURL(file);
          } else if (fileNameEl) {
            fileNameEl.textContent = "Chưa chọn tệp";
          }
        });
      }

      if (urlInput && preview) {
        urlInput.addEventListener("input", () => {
          const val = urlInput.value.trim();
          if (val) {
            preview.src = val;
          }
        });
      }
    }

    function bindOriginalSourceToggle(trueId, falseId, groupId) {
      const radioTrue = $id(trueId);
      const radioFalse = $id(falseId);
      const group = $id(groupId);
      if (!radioTrue || !radioFalse || !group) return null;

      function toggle() {
        group.classList.toggle("hidden", !radioFalse.checked);
      }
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
        if (val === "all") {
          groupEl.classList.add("hidden");
          if (isGatedEl) isGatedEl.checked = false;
        } else {
          groupEl.classList.remove("hidden");
          if (targetTextEl) {
            targetTextEl.textContent = val === "employer" ? "Nhà tuyển dụng" : "Ứng viên IT";
          }
        }
      }
      audienceEl.addEventListener("change", update);
      if (runInitially) update();
      return update;
    }

    // Create page bindings
    bindThumbnailPreview("inputThumbnailFile", "thumbnailPreview", "formThumbnail", "selectedFileName");
    const toggleCreateSourceFields = bindOriginalSourceToggle(
      "radioOriginalTrue",
      "radioOriginalFalse",
      "sourceFieldsGroup"
    );
    const updateCreateGatedVisibility = bindGatedVisibility(
      "formTargetAudience",
      "gatedControlGroup",
      "gatedTargetText",
      "formIsGated",
      true
    );

    // Edit page bindings
    bindThumbnailPreview(
      "inputEditThumbnailFile",
      "editThumbnailPreview",
      "editFormThumbnail",
      "selectedEditFileName"
    );
    bindOriginalSourceToggle("radioEditOriginalTrue", "radioEditOriginalFalse", "editSourceFieldsGroup");
    bindGatedVisibility(
      "editFormTargetAudience",
      "editGatedControlGroup",
      "editGatedTargetText",
      "editFormIsGated",
      false
    );

    // AI Tab & Generation (Create page)
    const tabAiCreateBtn = $id("tabAiCreateBtn");
    const tabAiCurateBtn = $id("tabAiCurateBtn");
    const panelAiCreate = $id("panelAiCreate");
    const panelAiCurate = $id("panelAiCurate");
    const aiStatusAlert = $id("aiStatusAlert");
    const aiStatusText = $id("aiStatusText");

    if (tabAiCreateBtn && tabAiCurateBtn && panelAiCreate && panelAiCurate) {
      tabAiCreateBtn.addEventListener("click", () => {
        tabAiCreateBtn.className = "px-[12px] py-[5px] rounded-[6px] bg-[#0088FF] text-white transition cursor-pointer";
        tabAiCurateBtn.className =
          "px-[12px] py-[5px] rounded-[6px] text-gray-600 hover:text-gray-900 transition cursor-pointer";
        panelAiCreate.classList.remove("hidden");
        panelAiCurate.classList.add("hidden");
      });

      tabAiCurateBtn.addEventListener("click", () => {
        tabAiCurateBtn.className =
          "px-[12px] py-[5px] rounded-[6px] bg-indigo-700 text-white transition cursor-pointer";
        tabAiCreateBtn.className =
          "px-[12px] py-[5px] rounded-[6px] text-gray-600 hover:text-gray-900 transition cursor-pointer";
        panelAiCurate.classList.remove("hidden");
        panelAiCreate.classList.add("hidden");
      });
    }

    function populateForm(data) {
      if (data.title && $id("formTitle")) $id("formTitle").value = data.title;
      if (data.slug && $id("formSlug")) $id("formSlug").value = data.slug;
      if (data.category && $id("formCategory")) $id("formCategory").value = data.category;
      if (data.targetAudience && $id("formTargetAudience")) {
        $id("formTargetAudience").value = data.targetAudience;
      }
      if (data.summary && $id("formSummary")) $id("formSummary").value = data.summary;
      if (data.content && $id("formContent")) $id("formContent").value = data.content;
      if (data.readingTime && $id("formReadingTime")) $id("formReadingTime").value = data.readingTime;
      if (data.isGated !== undefined && $id("formIsGated")) $id("formIsGated").checked = Boolean(data.isGated);
      if (data.thumbnail) {
        if ($id("formThumbnail")) $id("formThumbnail").value = data.thumbnail;
        if ($id("thumbnailPreview")) $id("thumbnailPreview").src = data.thumbnail;
      }
      if (updateCreateGatedVisibility) updateCreateGatedVisibility();
      if (data.tags && Array.isArray(data.tags) && $id("formTags")) {
        $id("formTags").value = data.tags.join(", ");
      }

      const radioTrue = $id("radioOriginalTrue");
      const radioFalse = $id("radioOriginalFalse");
      if (data.isOriginal === false) {
        if (radioFalse) radioFalse.checked = true;
        if (toggleCreateSourceFields) toggleCreateSourceFields();
        if (data.sourceName && $id("formSourceName")) $id("formSourceName").value = data.sourceName;
        if (data.sourceUrl && $id("formSourceUrl")) $id("formSourceUrl").value = data.sourceUrl;
        if (data.originalAuthor && $id("formOriginalAuthor")) {
          $id("formOriginalAuthor").value = data.originalAuthor;
        }
      } else {
        if (radioTrue) radioTrue.checked = true;
        if (toggleCreateSourceFields) toggleCreateSourceFields();
      }

      if ($id("formTitle")) {
        $id("formTitle").scrollIntoView({ behavior: "smooth" });
      }
    }

    const btnExecuteAiCreate = $id("btnExecuteAiCreate");
    if (btnExecuteAiCreate) {
      btnExecuteAiCreate.addEventListener("click", async () => {
        const topicInput = $id("aiTopicInput");
        const audienceSelect = $id("aiAudienceSelect");
        const topic = topicInput ? topicInput.value.trim() : "";
        const targetAudience = audienceSelect ? audienceSelect.value : "candidate";

        if (!topic) {
          toast("Vui lòng nhập chủ đề / ý tưởng bài viết để AI soạn thảo.", "warning");
          if (topicInput) topicInput.focus();
          return;
        }

        btnExecuteAiCreate.disabled = true;
        btnExecuteAiCreate.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Đang viết bài...';
        if (aiStatusAlert) {
          aiStatusAlert.classList.remove("hidden");
          aiStatusAlert.classList.add("flex");
        }
        if (aiStatusText) {
          aiStatusText.textContent =
            "🤖 AI Gemini đang nghiên cứu chủ đề và soạn thảo cẩm nang IT... Vui lòng đợi trong giây lát!";
        }

        try {
          const resData = await window.itjFetchJson(`/${encodeURIComponent(adminPath)}/articles/ai-generate`, {
            method: "POST",
            body: JSON.stringify({ topic, targetAudience }),
          });
          if (resData.success && resData.data) {
            populateForm(resData.data);
            if (aiStatusText) {
              aiStatusText.textContent = "✅ Đã soạn thảo cẩm nang IT thành công! Vui lòng rà soát lại và bấm Lưu.";
            }
          } else {
            toast(resData.message || "Lỗi khi gọi AI", "error");
            if (aiStatusAlert) aiStatusAlert.classList.add("hidden");
          }
        } catch (err) {
          toast("Lỗi kết nối AI: " + ((err && err.message) || "Vui lòng thử lại."), "error");
          if (aiStatusAlert) aiStatusAlert.classList.add("hidden");
        } finally {
          btnExecuteAiCreate.disabled = false;
          btnExecuteAiCreate.innerHTML = '<i class="fa-solid fa-bolt text-yellow-400"></i> Tự Động Viết Bằng AI';
        }
      });
    }

    const btnExecuteAiCurate = $id("btnExecuteAiCurate");
    if (btnExecuteAiCurate) {
      btnExecuteAiCurate.addEventListener("click", async () => {
        const urlInput = $id("aiSourceUrlInput");
        const rawInput = $id("aiRawContentInput");
        const audienceSelect = $id("aiCurateAudienceSelect");
        const sourceUrl = urlInput ? urlInput.value.trim() : "";
        const rawContent = rawInput ? rawInput.value.trim() : "";
        const targetAudience = audienceSelect ? audienceSelect.value : "candidate";

        if (!sourceUrl && !rawContent) {
          toast("Vui lòng nhập link bài viết gốc hoặc dán nội dung thô cần biên tập.", "warning");
          if (urlInput) urlInput.focus();
          return;
        }

        btnExecuteAiCurate.disabled = true;
        btnExecuteAiCurate.innerHTML =
          '<i class="fa-solid fa-circle-notch fa-spin"></i> Đang trích xuất & biên tập...';
        if (aiStatusAlert) {
          aiStatusAlert.classList.remove("hidden");
          aiStatusAlert.classList.add("flex");
        }
        if (aiStatusText) {
          aiStatusText.textContent =
            "🌐 AI Gemini đang phân tích nguồn bài viết và biên tập lại thành cẩm nang chuẩn mực...";
        }

        try {
          const resData = await window.itjFetchJson(`/${encodeURIComponent(adminPath)}/articles/ai-curate`, {
            method: "POST",
            body: JSON.stringify({ sourceUrl, rawContent, targetAudience }),
          });
          if (resData.success && resData.data) {
            populateForm(resData.data);
            if (aiStatusText) {
              aiStatusText.textContent =
                "✅ Đã trích xuất nguồn và biên tập thành công! Vui lòng rà soát lại và bấm Lưu.";
            }
          } else {
            toast(resData.message || "Lỗi khi gọi AI trích nguồn", "error");
            if (aiStatusAlert) aiStatusAlert.classList.add("hidden");
          }
        } catch (err) {
          toast("Lỗi kết nối AI: " + ((err && err.message) || "Vui lòng thử lại."), "error");
          if (aiStatusAlert) aiStatusAlert.classList.add("hidden");
        } finally {
          btnExecuteAiCurate.disabled = false;
          btnExecuteAiCurate.innerHTML =
            '<i class="fa-solid fa-wand-magic-sparkles text-amber-300"></i> AI Trích Xuất & Biên Tập Lại';
        }
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAdminArticleEditor);
  } else {
    initAdminArticleEditor();
  }
})();
