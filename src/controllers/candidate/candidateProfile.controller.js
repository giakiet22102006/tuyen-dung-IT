// src/controllers/candidate/candidateProfile.controller.js
// Thin re-export facade preserving 100% backward-compatible exports
const { computeItProfileCompleteness } = require("./profile/itProfileParser.helper");
const {
  renderProfile,
  postProfile,
  renderItProfile,
  postItProfile,
  streamItProfilePdf,
} = require("./profile/profileBasic.controller");
const {
  postUploadDefaultCv,
  postDeleteDefaultCv,
  streamDefaultCvPdf,
} = require("./profile/profileCv.controller");
const {
  exportCandidateData,
  postDeleteAccount,
} = require("./profile/profilePrivacy.controller");

module.exports = {
  renderProfile,
  postProfile,
  renderItProfile,
  postItProfile,
  streamItProfilePdf,
  postUploadDefaultCv,
  postDeleteDefaultCv,
  streamDefaultCvPdf,
  exportCandidateData,
  postDeleteAccount,
  computeItProfileCompleteness,
};
