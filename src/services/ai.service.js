// src/services/ai.service.js
const { callGemini, extractTextFromPdf } = require("./ai/aiClient");
const {
  isPrivateOrReservedIp,
  isSafeExternalUrl,
  resolveAndVerifySafeExternalUrl,
} = require("./ai/safeFetch");
const {
  matchCvWithJob,
  generateInterviewPrep,
  generateJobDescription,
  screenAndSummarizeCv,
  moderateJobContent,
  generateMarketInsights,
  draftInterviewInvitation,
  draftRejectionLetter,
} = require("./ai/aiRecruitment");
const {
  generateArticleWithAi,
  curateArticleFromSourceWithAi,
} = require("./ai/aiContent");
const { chatWithSupportAssistant } = require("./ai/aiChat");

module.exports = {
  callGemini,
  extractTextFromPdf,
  matchCvWithJob,
  generateInterviewPrep,
  generateJobDescription,
  screenAndSummarizeCv,
  moderateJobContent,
  generateMarketInsights,
  draftInterviewInvitation,
  draftRejectionLetter,
  generateArticleWithAi,
  curateArticleFromSourceWithAi,
  chatWithSupportAssistant,
  isPrivateOrReservedIp,
  isSafeExternalUrl,
  resolveAndVerifySafeExternalUrl,
};
