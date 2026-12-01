// public/assets/js/feedback-widget.js
(function () {
  "use strict";

  function initFeedbackWidget() {
    const $id = (id) => (window.$id ? window.$id(id) : document.getElementById(id));
    const esc = (str) => (window.escapeHtml ? window.escapeHtml(str) : String(str ?? ""));
    const toast = (msg, type = "error") => {
      if (typeof window.showToast === "function") {
        window.showToast(msg, type);
      }
    };

    const btnOpen = $id("btnOpenFeedbackWidget");
    const modal = $id("modalFeedbackWidget");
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

    if (!btnOpen || !modal) return;

    function scrollChatToBottom() {
      if (chatMessages) {
        chatMessages.scrollTop = chatMessages.scrollHeight;
      }
    }

    function activateTab(tabName) {
      const inactiveClass =
        "flex-1 py-[9px] text-center border-b-2 border-transparent text-gray-500 hover:text-gray-800 cursor-pointer transition-colors";
      if (tabChat) tabChat.className = inactiveClass;
      if (tabBug) tabBug.className = inactiveClass;
      if (tabRating) tabRating.className = inactiveClass;

      if (tabName === "chat") {
        if (tabChat) {
          tabChat.className =
            "flex-1 py-[9px] text-center border-b-2 border-[#0088FF] text-[#0088FF] bg-white cursor-pointer transition-colors";
        }
        if (chatboxContainer) chatboxContainer.classList.remove("hidden");
        if (feedbackFormContainer) feedbackFormContainer.classList.add("hidden");
        scrollChatToBottom();
      } else if (tabName === "bug") {
        if (tabBug) {
          tabBug.className =
            "flex-1 py-[9px] text-center border-b-2 border-[#0088FF] text-[#0088FF] bg-white cursor-pointer transition-colors";
        }
        if (chatboxContainer) chatboxContainer.classList.add("hidden");
        if (feedbackFormContainer) feedbackFormContainer.classList.remove("hidden");
        if (inputType) inputType.value = "bug";
        if (ratingBlock) ratingBlock.classList.add("hidden");
        if (submitText) submitText.textContent = "Gửi Báo Cáo Sự Cố";
      } else if (tabName === "rating") {
        if (tabRating) {
          tabRating.className =
            "flex-1 py-[9px] text-center border-b-2 border-amber-500 text-amber-700 bg-white cursor-pointer transition-colors";
        }
        if (chatboxContainer) chatboxContainer.classList.add("hidden");
        if (feedbackFormContainer) feedbackFormContainer.classList.remove("hidden");
        if (inputType) inputType.value = "rating";
        if (ratingBlock) ratingBlock.classList.remove("hidden");
        if (submitText) submitText.textContent = "Gửi Đánh Giá Website";
      }
    }

    if (tabChat) tabChat.addEventListener("click", () => activateTab("chat"));
    if (tabBug) tabBug.addEventListener("click", () => activateTab("bug"));
    if (tabRating) tabRating.addEventListener("click", () => activateTab("rating"));

    if (quickChipSwitchBug) {
      quickChipSwitchBug.addEventListener("click", () => activateTab("bug"));
    }

    let successTimer = null;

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

    function hideModal() {
      modal.classList.add("hidden");
      modal.classList.remove("flex");
      btnOpen.setAttribute("aria-expanded", "false");
    }

    if (btnClose) btnClose.addEventListener("click", hideModal);

    modal.addEventListener("click", (e) => {
      if (e.target === modal) hideModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal.classList.contains("hidden")) hideModal();
    });

    let chatHistory = [];
    const CHAT_STORAGE_KEY = "itj_support_chat_v1";

    function formatInlineMarkdown(escapedLine) {
      return escapedLine
        .replace(/\[([^\]]+)\]\(((?:https?:\/\/|\/(?!\/|\\))[^\s)]+)\)/g, (_m, label, url) => {
          const safeUrl = url.replace(/"/g, "&quot;");
          const isExternal = /^https?:\/\//i.test(url);
          const targetAttr = isExternal ? ' target="_blank" rel="noopener noreferrer"' : "";
          return (
            '<a href="' +
            safeUrl +
            '"' +
            targetAttr +
            ' class="text-[#0066CC] hover:underline font-[600]">' +
            label +
            "</a>"
          );
        })
        .replace(
          /`([^`\n]+?)`/g,
          '<code class="px-[4px] py-[1px] rounded bg-slate-100 text-[#0055B3] font-mono text-[11.5px]">$1</code>'
        )
        .replace(/\*\*([^*\n]+?)\*\*/g, '<strong class="font-[700] text-slate-900">$1</strong>')
        .replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, "$1<em>$2</em>");
    }

    function formatMarkdown(text) {
      const escaped = esc(text || "");
      const lines = escaped.split(/\r?\n/);
      const html = [];
      let inOl = false;
      let olLiOpen = false;
      let inSubUl = false;
      let inUl = false;

      function closeSubUl() {
        if (inSubUl) {
          html.push("</ul>");
          inSubUl = false;
        }
      }

      function closeOl() {
        closeSubUl();
        if (olLiOpen) {
          html.push("</li>");
          olLiOpen = false;
        }
        if (inOl) {
          html.push("</ol>");
          inOl = false;
        }
      }

      function closeUl() {
        if (inUl) {
          html.push("</ul>");
          inUl = false;
        }
      }

      function closeAllLists() {
        closeOl();
        closeUl();
      }

      function peekNextNonEmpty(startIdx) {
        for (let j = startIdx + 1; j < lines.length; j++) {
          const trimmed = lines[j].trim();
          if (trimmed) return trimmed;
        }
        return "";
      }

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) {
          const nextLine = peekNextNonEmpty(i);
          if (inOl && (/^\d+\.\s+/.test(nextLine) || /^(?:\*|-|•)\s+/.test(nextLine))) {
            continue;
          }
          if (inUl && /^(?:\*|-|•)\s+/.test(nextLine)) {
            continue;
          }
          closeAllLists();
          if (html.length > 0 && html[html.length - 1] !== '<div class="h-[6px]"></div>') {
            html.push('<div class="h-[6px]"></div>');
          }
          continue;
        }

        const olMatch = line.match(/^(\d+)\.\s+(.*)$/);
        if (olMatch) {
          closeUl();
          closeSubUl();
          if (olLiOpen) {
            html.push("</li>");
            olLiOpen = false;
          }
          if (!inOl) {
            const startNum = parseInt(olMatch[1], 10);
            const startAttr = startNum > 1 ? ' start="' + startNum + '"' : "";
            html.push('<ol' + startAttr + ' class="list-decimal pl-[18px] my-[4px] space-y-[4px]">');
            inOl = true;
          }
          html.push("<li>" + formatInlineMarkdown(olMatch[2]));
          olLiOpen = true;
          continue;
        }

        const ulMatch = line.match(/^(?:\*|-|•)\s+(.*)$/);
        if (ulMatch) {
          if (inOl && olLiOpen) {
            if (!inSubUl) {
              html.push('<ul class="list-disc pl-[16px] mt-[3px] mb-[2px] space-y-[2px]">');
              inSubUl = true;
            }
            html.push("<li>" + formatInlineMarkdown(ulMatch[1]) + "</li>");
          } else {
            closeOl();
            if (!inUl) {
              html.push('<ul class="list-disc pl-[18px] my-[4px] space-y-[3px]">');
              inUl = true;
            }
            html.push("<li>" + formatInlineMarkdown(ulMatch[1]) + "</li>");
          }
          continue;
        }

        closeAllLists();

        const headingMatch = line.match(/^#{1,3}\s+(.*)$/);
        if (headingMatch) {
          html.push(
            '<div class="font-[700] text-slate-900 mt-[6px] mb-[2px]">' +
              formatInlineMarkdown(headingMatch[1]) +
              "</div>"
          );
          continue;
        }

        html.push('<p class="my-[2px]">' + formatInlineMarkdown(line) + "</p>");
      }

      closeAllLists();
      return html.join("");
    }

    function renderMessage(role, text) {
      if (!chatMessages) return;
      const wrapper = document.createElement("div");
      wrapper.className = role === "user" ? "flex justify-end" : "flex justify-start items-start gap-[8px]";

      if (role === "assistant") {
        wrapper.innerHTML = `
          <div class="w-[26px] h-[26px] rounded-full bg-gradient-to-tr from-[#000071] to-[#0088FF] text-white flex items-center justify-center text-[11px] shrink-0 mt-[2px] shadow-xs">
            <i class="fa-solid fa-robot"></i>
          </div>
          <div class="max-w-[85%] bg-white border border-gray-200 rounded-[12px] rounded-tl-none p-[10px] text-gray-800 leading-relaxed shadow-xs text-[12.5px]">
            ${formatMarkdown(text)}
          </div>
        `;
      } else {
        wrapper.innerHTML = `
          <div class="max-w-[85%] bg-[#0088FF] text-white rounded-[12px] rounded-tr-none p-[10px] leading-relaxed shadow-xs text-[12.5px]">
            ${esc(text)}
          </div>
        `;
      }

      chatMessages.appendChild(wrapper);
      scrollChatToBottom();
    }

    function showTypingIndicator() {
      if (!chatMessages) return;
      const indicator = document.createElement("div");
      indicator.id = "chatTypingBubble";
      indicator.className = "flex justify-start items-start gap-[8px]";
      indicator.innerHTML = `
        <div class="w-[26px] h-[26px] rounded-full bg-gradient-to-tr from-[#000071] to-[#0088FF] text-white flex items-center justify-center text-[11px] shrink-0 mt-[2px]">
          <i class="fa-solid fa-robot"></i>
        </div>
        <div class="bg-white border border-gray-200 rounded-[12px] rounded-tl-none py-[8px] px-[12px] text-gray-400 shadow-xs flex items-center gap-[4px]">
          <span class="w-[6px] h-[6px] rounded-full bg-blue-500 animate-bounce"></span>
          <span class="w-[6px] h-[6px] rounded-full bg-blue-500 animate-bounce" style="animation-delay: 0.15s"></span>
          <span class="w-[6px] h-[6px] rounded-full bg-blue-500 animate-bounce" style="animation-delay: 0.3s"></span>
        </div>
      `;
      chatMessages.appendChild(indicator);
      scrollChatToBottom();
    }

    function removeTypingIndicator() {
      const ind = $id("chatTypingBubble");
      if (ind) ind.remove();
    }

    try {
      const saved = sessionStorage.getItem(CHAT_STORAGE_KEY);
      if (saved) {
        chatHistory = JSON.parse(saved);
      }
    } catch {
      chatHistory = [];
    }

    if (chatHistory && chatHistory.length > 0) {
      chatHistory.forEach((m) => renderMessage(m.role, m.text));
    } else {
      const greeting =
        "Xin chào bạn! 👋 Tôi là Trợ lý AI của **VN.ITJobs**.\nTôi có thể hỗ trợ bạn tìm kiếm việc làm IT, mẹo tối ưu CV, quy trình đăng tin hoặc hướng dẫn sử dụng website. Bạn cần hỗ trợ gì hôm nay?";
      renderMessage("assistant", greeting);
      chatHistory.push({ role: "assistant", text: greeting });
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

    async function sendUserMessage(msgText) {
      const text = (msgText || "").trim();
      if (!text) return;

      renderMessage("user", text);
      chatHistory.push({ role: "user", text });
      try {
        if (chatHistory.length > 12) chatHistory = chatHistory.slice(-12);
        sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(chatHistory));
      } catch {}
      if (chatInput) {
        chatInput.value = "";
        chatInput.focus();
      }

      if (btnSendChat) btnSendChat.disabled = true;
      if (chatSendIcon) chatSendIcon.classList.add("hidden");
      if (chatSendSpin) chatSendSpin.classList.remove("hidden");
      showTypingIndicator();

      try {
        const data = await window.itjFetchJson("/api/chat-assistant", {
          method: "POST",
          body: JSON.stringify({
            message: text,
            history: chatHistory.slice(-6),
            pageContext: getCurrentPageContext(),
          }),
        });
        removeTypingIndicator();

        if (data.success && data.reply) {
          renderMessage("assistant", data.reply);
          chatHistory.push({ role: "assistant", text: data.reply });
          if (chatHistory.length > 12) chatHistory = chatHistory.slice(-12);
          try {
            sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(chatHistory));
          } catch {}
        } else {
          renderMessage(
            "assistant",
            data.message || "Rất tiếc, hiện tại hệ thống đang bận. Bạn vui lòng thử lại sau giây lát nhé!"
          );
        }
      } catch (err) {
        removeTypingIndicator();
        console.error("Lỗi chat:", err);
        renderMessage(
          "assistant",
          "⚠️ Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại!"
        );
      } finally {
        if (btnSendChat) btnSendChat.disabled = false;
        if (chatSendIcon) chatSendIcon.classList.remove("hidden");
        if (chatSendSpin) chatSendSpin.classList.add("hidden");
      }
    }

    if (formChat) {
      formChat.addEventListener("submit", (e) => {
        e.preventDefault();
        sendUserMessage(chatInput ? chatInput.value : "");
      });
    }

    quickChips.forEach((chip) => {
      chip.addEventListener("click", () => {
        sendUserMessage(chip.textContent.trim());
      });
    });

    if (starPicker) {
      const stars = starPicker.querySelectorAll(".star-btn");
      stars.forEach((starBtn) => {
        starBtn.addEventListener("click", () => {
          const val = parseInt(starBtn.getAttribute("data-val"), 10);
          if (inputRating) inputRating.value = String(val);
          stars.forEach((s, idx) => {
            s.className =
              idx < val
                ? "star-btn transition-colors cursor-pointer text-amber-400"
                : "star-btn transition-colors cursor-pointer text-gray-300";
          });
        });
      });
    }

    if (formFeedback) {
      formFeedback.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (btnSubmit) btnSubmit.disabled = true;
        if (spin) spin.classList.remove("hidden");

        const typeVal = inputType ? inputType.value : "bug";
        const payload = {
          type: typeVal,
          rating: typeVal === "rating" && inputRating ? Number(inputRating.value) : null,
          title: ($id("fbTitle") && $id("fbTitle").value) || "",
          content: ($id("fbContent") && $id("fbContent").value) || "",
          contactName: ($id("fbContactName") && $id("fbContactName").value) || "",
          contactEmail: ($id("fbContactEmail") && $id("fbContactEmail").value) || "",
          url: window.location.href,
        };

        try {
          const data = await window.itjFetchJson("/api/feedback", {
            method: "POST",
            body: JSON.stringify(payload),
          });
          if (data.success) {
            formFeedback.classList.add("hidden");
            if (successMsg) successMsg.classList.remove("hidden");
            if (successTimer) clearTimeout(successTimer);
            successTimer = setTimeout(() => {
              successTimer = null;
              hideModal();
              resetFeedbackForm();
            }, 2200);
          } else {
            toast(data.message || "Không thể gửi phản hồi.", "error");
          }
        } catch (err) {
          console.error(err);
          toast((err && err.message) || "Có lỗi kết nối khi gửi phản hồi.", "error");
        } finally {
          if (btnSubmit) btnSubmit.disabled = false;
          if (spin) spin.classList.add("hidden");
        }
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initFeedbackWidget);
  } else {
    initFeedbackWidget();
  }
})();
