// src/services/ai/aiRecruitment.js
// Thin facade re-exporting all recruitment AI modules identically
const { matchCvWithJob } = require("./cvMatcher");
const { generateInterviewPrep } = require("./interviewGenerator");
const {
  screenAndSummarizeCv,
  moderateJobContent,
  generateMarketInsights,
} = require("./applicantScreening");
const {
  generateJobDescription,
  draftInterviewInvitation,
  draftRejectionLetter,
} = require("./emailDrafter");

module.exports = {
  matchCvWithJob,
  generateInterviewPrep,
  generateJobDescription,
  screenAndSummarizeCv,
  moderateJobContent,
  generateMarketInsights,
  draftInterviewInvitation,
  draftRejectionLetter,
};
