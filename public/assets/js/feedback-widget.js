// public/assets/js/feedback-widget.js
(function () {
  "use strict";

  const CHAT_STORAGE_KEY = "itj_support_chat_v1";
  const MAX_CHAT_HISTORY = 12;
  const GREETING_TEXT =
    "Xin chào bạn! 👋 Tôi là Trợ lý AI của **VN.ITJobs**.\nTôi có thể hỗ trợ bạn tìm kiếm việc làm IT, mẹo tối ưu CV, quy trình đăng tin hoặc hướng dẫn sử dụng website. Bạn cần hỗ trợ gì hôm nay?";

  const INACTIVE_TAB_CLASS =
    "flex-1 py-[9px] text-center border-b-2 border-transparent text-gray-500 hover:text-gray-800 cursor-pointer transition-colors";
  const ACTIVE_TAB_CLASSES = {
    chat: "flex-1 py-[9px] text-center border-b-2 border-[#0088FF] text-[#0088FF] bg-white cursor-pointer transition-colors",
    bug: "flex-1 py-[9px] text-center border-b-2 border-[#0088FF] text-[#0088FF] bg-white cursor-pointer transition-colors",
    rating: "flex-1 py-[9px] text-center border-b-2 border-amber-500 text-amber-700 bg-white cursor-pointer transition-colors",
  };

  const $id = (id) => (window.$id ? window.$id(id) : document.getElementById(id));
  const esc = (str) => (window.escapeHtml ? window.escapeHtml(str) : String(str ?? ""));
  const toast = (msg, type = "error") => {
    if (typeof window.showToast === "function") {
      window.showToast(msg, type);
    }
  };

  // =========================================================================
  // Markdown & Message HTML Builders
  // =========================================================================
  function applyInlineFormatting(text) {
    return text
      .replace(
        /`([^`\n]+?)`/g,
        '<code class="px-[4px] py-[1px] rounded bg-slate-100 text-[#0055B3] font-mono text-[11.5px]">$1</code>'
      )
      .replace(/\*\*([^*\n]+?)\*\*/g, '<strong class="font-[700] text-slate-900">$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, "$1<em>$2</em>");
  }

  function formatInlineMarkdown(escapedLine) {
    const linkHtml = [];
    const cleanLine = String(escapedLine ?? "").split("\u0000").join("");
    const withPlaceholders = cleanLine.replace(
      /\[([^\]]+)\]\(((?:https?:\/\/|\/(?!\/|\\))[^\s)`*"'<>]+)\)/g,
      (_m, label, url) => {
        const safeUrl = url.replace(/"/g, "&quot;");
        const isExternal = /^https?:\/\//i.test(url);
        const targetAttr = isExternal ? ' target="_blank" rel="noopener noreferrer"' : "";
        const formattedLabel = applyInlineFormatting(label);
        const idx = linkHtml.length;
        linkHtml.push(
          '<a href="' +
            safeUrl +
            '"' +
            targetAttr +
            ' class="text-[#0066CC] hover:underline font-[600]">' +
            formattedLabel +
            "</a>"
        );
        return `\u0000LINK_${idx}\u0000`;
      }
    );

    let formatted = applyInlineFormatting(withPlaceholders);
    for (let i = 0; i < linkHtml.length; i++) {
      formatted = formatted.replace(`\u0000LINK_${i}\u0000`, () => linkHtml[i]);
    }
    return formatted;
  }

  function peekNextNonEmpty(lines, startIdx) {
    for (let j = startIdx + 1; j < lines.length; j++) {
      const trimmed = lines[j].trim();
      if (trimmed) return trimmed;
    }
    return "";
  }

  function createMarkdownState() {
    const html = [];
    const state = { html, inOl: false, olLiOpen: false, inSubUl: false, inUl: false };

    state.closeSubUl = () => {
      if (!state.inSubUl) return;
      html.push("</ul>");
      state.inSubUl = false;
    };

    state.closeOl = () => {
      state.closeSubUl();
      if (state.olLiOpen) {
        html.push("</li>");
        state.olLiOpen = false;
      }
      if (state.inOl) {
        html.push("</ol>");
        state.inOl = false;
      }
    };

    state.closeUl = () => {
      if (!state.inUl) return;
      html.push("</ul>");
      state.inUl = false;
    };

    state.closeAllLists = () => {
      state.closeOl();
      state.closeUl();
    };

    return state;
  }

  function appendOrderedListItem(state, olMatch) {
    state.closeUl();
    state.closeSubUl();
    if (state.olLiOpen) {
      state.html.push("</li>");
      state.olLiOpen = false;
    }
    if (!state.inOl) {
      const startNum = parseInt(olMatch[1], 10);
      const startAttr = startNum > 1 ? ' start="' + startNum + '"' : "";
      state.html.push("<ol" + startAttr + ' class="list-decimal pl-[18px] my-[4px] space-y-[4px]">');
      state.inOl = true;
    }
    state.html.push("<li>" + formatInlineMarkdown(olMatch[2]));
    state.olLiOpen = true;
  }

  function appendUnorderedListItem(state, itemText) {
    if (state.inOl && state.olLiOpen) {
      if (!state.inSubUl) {
        state.html.push('<ul class="list-disc pl-[16px] mt-[3px] mb-[2px] space-y-[2px]">');
        state.inSubUl = true;
      }
      state.html.push("<li>" + formatInlineMarkdown(itemText) + "</li>");
      return;
    }

    state.closeOl();
    if (!state.inUl) {
      state.html.push('<ul class="list-disc pl-[18px] my-[4px] space-y-[3px]">');
      state.inUl = true;
    }
    state.html.push("<li>" + formatInlineMarkdown(itemText) + "</li>");
  }

  function handleEmptyMarkdownLine(state, lines, idx) {
    const nextLine = peekNextNonEmpty(lines, idx);
    if (state.inOl && (/^\d+\.\s+/.test(nextLine) || /^(?:\*|-|•)\s+/.test(nextLine))) {
      return;
    }
    if (state.inUl && /^(?:\*|-|•)\s+/.test(nextLine)) {
      return;
    }
    state.closeAllLists();
    if (state.html.length > 0 && state.html[state.html.length - 1] !== '<div class="h-[6px]"></div>') {
      state.html.push('<div class="h-[6px]"></div>');
    }
  }

  function formatMarkdown(text) {
    const lines = esc(text || "").split(/\r?\n/);
    const state = createMarkdownState();

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) {
        handleEmptyMarkdownLine(state, lines, i);
        continue;
      }

      const olMatch = line.match(/^(\d+)\.\s+(.*)$/);
      if (olMatch) {
        appendOrderedListItem(state, olMatch);
        continue;
      }

      const ulMatch = line.match(/^(?:\*|-|•)\s+(.*)$/);
      if (ulMatch) {
        appendUnorderedListItem(state, ulMatch[1]);
        continue;
      }

      state.closeAllLists();

      const headingMatch = line.match(/^#{1,3}\s+(.*)$/);
      if (headingMatch) {
        state.html.push(
          '<div class="font-[700] text-slate-900 mt-[6px] mb-[2px]">' +
            formatInlineMarkdown(headingMatch[1]) +
            "</div>"
        );
        continue;
      }

      state.html.push('<p class="my-[2px]">' + formatInlineMarkdown(line) + "</p>");
    }

    state.closeAllLists();
    return state.html.join("");
  }

  function buildMessageHtml(role, text) {
    if (role === "assistant") {
      return [
        '<div class="w-[26px] h-[26px] rounded-full bg-gradient-to-tr from-[#000071] to-[#0088FF] text-white flex items-center justify-center text-[11px] shrink-0 mt-[2px] shadow-xs">',
        '  <i class="fa-solid fa-robot"></i>',
        "</div>",
        '<div class="max-w-[85%] bg-white border border-gray-200 rounded-[12px] rounded-tl-none p-[10px] text-gray-800 leading-relaxed shadow-xs text-[12.5px]">',
        `  ${formatMarkdown(text)}`,
        "</div>",
      ].join("\n");
    }

    return [
      '<div class="max-w-[85%] bg-[#0088FF] text-white rounded-[12px] rounded-tr-none p-[10px] leading-relaxed shadow-xs text-[12.5px]">',
      `  ${esc(text)}`,
      "</div>",
    ].join("\n");
  }

  function buildTypingIndicatorHtml() {
    return [
      '<div class="w-[26px] h-[26px] rounded-full bg-gradient-to-tr from-[#000071] to-[#0088FF] text-white flex items-center justify-center text-[11px] shrink-0 mt-[2px]">',
      '  <i class="fa-solid fa-robot"></i>',
      "</div>",
      '<div class="bg-white border border-gray-200 rounded-[12px] rounded-tl-none py-[8px] px-[12px] text-gray-400 shadow-xs flex items-center gap-[4px]">',
      '  <span class="w-[6px] h-[6px] rounded-full bg-blue-500 animate-bounce"></span>',
      '  <span class="w-[6px] h-[6px] rounded-full bg-blue-500 animate-bounce" style="animation-delay: 0.15s"></span>',
      '  <span class="w-[6px] h-[6px] rounded-full bg-blue-500 animate-bounce" style="animation-delay: 0.3s"></span>',
      "</div>",
    ].join("\n");
  }

  // =========================================================================
  // Storage & Page Context Helpers
  // =========================================================================
  function loadChatHistory() {
    try {
      const saved = sessionStorage.getItem(CHAT_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch (err) {
      console.warn("[FeedbackWidget] Unable to read chat history:", err && err.message ? err.message : err);
      return [];
    }
  }

  function saveChatHistory(history) {
    try {
      sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(history));
    } catch (err) {
      // sessionStorage may be unavailable in private browsing or quota exceeded
      console.warn("[FeedbackWidget] Unable to save chat history:", err && err.message ? err.message : err);
    }
  }

  function getCurrentPageContext() {
    const pathname = window.location.pathname || "/";
    const jobMatch = pathname.match(/^\/jobs\/([^/?#]+)/);
    const companyMatch = pathname.match(/^\/companies\/([^/?#]+)/);
    const params = new URLSearchParams(window.location.search || "");
    const query = {};
    ["keyword", "city", "position", "workingForm", "benefit", "skill"].forEach((k) => {
      const val = params.get(k);
      if (val) query[k] = val;
    });
    return {
      pathname,
      activeJobSlug: jobMatch ? decodeURIComponent(jobMatch[1]) : "",
      activeCompanySlug: companyMatch ? decodeURIComponent(companyMatch[1]) : "",
      query,
    };
  }

  function buildFeedbackPayload(inputType, inputRating) {
    const typeVal = inputType ? inputType.value : "bug";
    return {
      type: typeVal,
      rating: typeVal === "rating" && inputRating ? Number(inputRating.value) : null,
      title: ($id("fbTitle") && $id("fbTitle").value) || "",
      content: ($id("fbContent") && $id("fbContent").value) || "",
      contactName: ($id("fbContactName") && $id("fbContactName").value) || "",
      contactEmail: ($id("fbContactEmail") && $id("fbContactEmail").value) || "",
      url: window.location.href,
    };
  }

  function bindStarPicker(starPicker, inputRating) {
    if (!starPicker) return;
    const stars = starPicker.querySelectorAll(".star-btn");
    stars.forEach((starBtn) => {
      starBtn.addEventListener("click", () => {
        const val = parseInt(starBtn.getAttribute("data-val"), 10);
        if (inputRating) inputRating.value = String(val);
        stars.forEach((s, idx) => {
          const color = idx < val ? "text-amber-400" : "text-gray-300";
          s.className = "star-btn transition-colors cursor-pointer " + color;
        });
      });
    });
  }

  // =========================================================================
  // Main Widget Initialization
  // =========================================================================
  function initFeedbackWidget() {
    const btnOpen = $id("btnOpenFeedbackWidget");
    const modal = $id("modalFeedbackWidget");
    if (!btnOpen || !modal) return;

    const btnClose = $id("btnCloseFeedbackWidget");
    const tabChat = $id("tabFeedbackChat");
    const tabBug = $id("tabFeedbackBug");
    const tabRating = $id("tabFeedbackRating");
    const chatboxContainer = $id("chatboxContainer");
    const feedbackFormContainer = $id("feedbackFormContainer");
    const inputType = $id("fbType");
    const ratingBlock = $id("ratingBlock");
    const submitText = $id("fbSubmitText");
    const formFeedback = $id("formFeedbackWidget");
    const successMsg = $id("feedbackSuccessMsg");
    const spin = $id("fbSpin");
    const btnSubmit = $id("btnSubmitFeedback");
    const starPicker = $id("starPickerContainer");
    const inputRating = $id("fbRatingVal");
    const chatMessages = $id("chatMessages");
    const formChat = $id("formChatAssistant");
    const chatInput = $id("chatInputMessage");
    const btnSendChat = $id("btnSendChatMessage");
    const chatSendIcon = $id("chatSendIcon");
    const chatSendSpin = $id("chatSendSpin");
    const quickChips = document.querySelectorAll(".quick-chip-btn");
    const quickChipSwitchBug = $id("quickChipSwitchBug");

    let successTimer = null;
    let chatHistory = loadChatHistory();

    function scrollChatToBottom() {
      if (chatMessages) chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    function activateTab(tabName) {
      if (tabChat) tabChat.className = INACTIVE_TAB_CLASS;
      if (tabBug) tabBug.className = INACTIVE_TAB_CLASS;
      if (tabRating) tabRating.className = INACTIVE_TAB_CLASS;

      if (tabName === "chat") {
        if (tabChat) tabChat.className = ACTIVE_TAB_CLASSES.chat;
        if (chatboxContainer) chatboxContainer.classList.remove("hidden");
        if (feedbackFormContainer) feedbackFormContainer.classList.add("hidden");
        scrollChatToBottom();
        return;
      }

      const isRating = tabName === "rating";
      const activeTabEl = isRating ? tabRating : tabBug;
      if (activeTabEl) activeTabEl.className = ACTIVE_TAB_CLASSES[tabName];
      if (chatboxContainer) chatboxContainer.classList.add("hidden");
      if (feedbackFormContainer) feedbackFormContainer.classList.remove("hidden");
      if (inputType) inputType.value = tabName;
      if (ratingBlock) ratingBlock.classList.toggle("hidden", !isRating);
      if (submitText) {
        submitText.textContent = isRating ? "Gửi Đánh Giá Website" : "Gửi Báo Cáo Sự Cố";
      }
    }

    function resetStars() {
      if (!starPicker) return;
      if (inputRating) inputRating.value = "5";
      starPicker.querySelectorAll(".star-btn").forEach((s) => {
        s.className = "star-btn hover:scale-110 transition-transform cursor-pointer text-amber-400";
      });
    }

    function resetFeedbackForm() {
      if (formFeedback) {
        formFeedback.reset();
        formFeedback.classList.remove("hidden");
      }
      if (successMsg) successMsg.classList.add("hidden");
      resetStars();
    }

    function hideModal() {
      modal.classList.add("hidden");
      modal.classList.remove("flex");
      btnOpen.setAttribute("aria-expanded", "false");
    }

    function renderMessage(role, text) {
      if (!chatMessages) return;
      const wrapper = document.createElement("div");
      wrapper.className = role === "user" ? "flex justify-end" : "flex justify-start items-start gap-[8px]";
      wrapper.innerHTML = buildMessageHtml(role, text);
      chatMessages.appendChild(wrapper);
      scrollChatToBottom();
    }

    function showTypingIndicator() {
      if (!chatMessages) return;
      const indicator = document.createElement("div");
      indicator.id = "chatTypingBubble";
      indicator.className = "flex justify-start items-start gap-[8px]";
      indicator.innerHTML = buildTypingIndicatorHtml();
      chatMessages.appendChild(indicator);
      scrollChatToBottom();
    }

    function removeTypingIndicator() {
      const ind = $id("chatTypingBubble");
      if (ind) ind.remove();
    }

    function setChatSendingState(isSending) {
      if (btnSendChat) btnSendChat.disabled = isSending;
      if (chatSendIcon) chatSendIcon.classList.toggle("hidden", isSending);
      if (chatSendSpin) chatSendSpin.classList.toggle("hidden", !isSending);
    }

    function appendToChatHistory(role, text) {
      chatHistory.push({ role, text });
      if (chatHistory.length > MAX_CHAT_HISTORY) {
        chatHistory = chatHistory.slice(-MAX_CHAT_HISTORY);
      }
      saveChatHistory(chatHistory);
    }

    async function sendUserMessage(msgText) {
      const text = (msgText || "").trim();
      if (!text) return;

      renderMessage("user", text);
      appendToChatHistory("user", text);

      if (chatInput) {
        chatInput.value = "";
        chatInput.focus();
      }

      setChatSendingState(true);
      showTypingIndicator();

      try {
        const compactHistory = chatHistory.slice(-6).map((h) => ({
          role: h.role,
          text: String(h.text || "").slice(0, 900),
        }));
        const data = await window.itjFetchJson("/api/chat-assistant", {
          method: "POST",
          body: JSON.stringify({
            message: text,
            history: compactHistory,
            pageContext: getCurrentPageContext(),
          }),
        });
        removeTypingIndicator();

        if (data.success && data.reply) {
          renderMessage("assistant", data.reply);
          appendToChatHistory("assistant", data.reply);
          return;
        }

        renderMessage(
          "assistant",
          data.message || "Rất tiếc, hiện tại hệ thống đang bận. Bạn vui lòng thử lại sau giây lát nhé!"
        );
      } catch (err) {
        removeTypingIndicator();
        console.error("Lỗi chat:", err);
        const userMsg =
          err && err.status && err.message
            ? "⚠️ " + err.message
            : "⚠️ Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại!";
        renderMessage("assistant", userMsg);
      } finally {
        setChatSendingState(false);
      }
    }

    async function handleFeedbackSubmit(e) {
      e.preventDefault();
      if (btnSubmit) btnSubmit.disabled = true;
      if (spin) spin.classList.remove("hidden");

      try {
        const data = await window.itjFetchJson("/api/feedback", {
          method: "POST",
          body: JSON.stringify(buildFeedbackPayload(inputType, inputRating)),
        });

        if (!data.success) {
          toast(data.message || "Không thể gửi phản hồi.", "error");
          return;
        }

        formFeedback.classList.add("hidden");
        if (successMsg) successMsg.classList.remove("hidden");
        if (successTimer) clearTimeout(successTimer);
        successTimer = setTimeout(() => {
          successTimer = null;
          hideModal();
          resetFeedbackForm();
        }, 2200);
      } catch (err) {
        console.error(err);
        toast((err && err.message) || "Có lỗi kết nối khi gửi phản hồi.", "error");
      } finally {
        if (btnSubmit) btnSubmit.disabled = false;
        if (spin) spin.classList.add("hidden");
      }
    }

    // Bind tabs & modal controls
    if (tabChat) tabChat.addEventListener("click", () => activateTab("chat"));
    if (tabBug) tabBug.addEventListener("click", () => activateTab("bug"));
    if (tabRating) tabRating.addEventListener("click", () => activateTab("rating"));
    if (quickChipSwitchBug) quickChipSwitchBug.addEventListener("click", () => activateTab("bug"));

    btnOpen.addEventListener("click", () => {
      if (successTimer) {
        clearTimeout(successTimer);
        successTimer = null;
        resetFeedbackForm();
      }
      modal.classList.remove("hidden");
      modal.classList.add("flex");
      btnOpen.setAttribute("aria-expanded", "true");
      activateTab("chat");
      setTimeout(scrollChatToBottom, 100);
    });

    if (btnClose) btnClose.addEventListener("click", hideModal);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) hideModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal.classList.contains("hidden")) hideModal();
    });

    // Hydrate chat messages
    if (chatHistory && chatHistory.length > 0) {
      chatHistory.forEach((m) => renderMessage(m.role, m.text));
    } else {
      renderMessage("assistant", GREETING_TEXT);
      chatHistory.push({ role: "assistant", text: GREETING_TEXT });
    }

    if (formChat) {
      formChat.addEventListener("submit", (e) => {
        e.preventDefault();
        sendUserMessage(chatInput ? chatInput.value : "");
      });
    }

    quickChips.forEach((chip) => {
      chip.addEventListener("click", () => sendUserMessage(chip.textContent.trim()));
    });

    bindStarPicker(starPicker, inputRating);

    if (formFeedback) {
      formFeedback.addEventListener("submit", handleFeedbackSubmit);
    }
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initFeedbackWidget);
    } else {
      initFeedbackWidget();
    }
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { formatInlineMarkdown };
  }
})();
