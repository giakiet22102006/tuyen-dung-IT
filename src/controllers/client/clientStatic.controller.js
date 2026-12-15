// src/controllers/client/clientStatic.controller.js
// Thin re-export facade preserving 100% backward-compatible exports
const { wantsMarkdown } = require("../../utils/securityHelpers");
const {
  renderIndex,
  renderAbout,
  renderContact,
  renderPrivacy,
  renderDocs,
} = require("./static/staticPages.controller");
const {
  postSubmitFeedback,
  postChatAssistant,
} = require("./static/staticFeedbackChat.controller");

module.exports = {
  renderIndex,
  renderAbout,
  renderContact,
  renderPrivacy,
  renderDocs,
  postSubmitFeedback,
  postChatAssistant,
  wantsMarkdown,
};
