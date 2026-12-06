// src/controllers/employer/employerCv.controller.js
// Facade re-exporting all employer CV & pipeline handlers + helpers for 100% backward compatibility.
const cvList = require("./employerCvList.controller");
const cvActions = require("./employerCvActions.controller");
const pipeline = require("./employerPipeline.controller");
const cvHelpers = require("../../utils/employerCvHelpers");

module.exports = {
  renderManageCv: cvList.renderManageCv,
  renderHiringPipeline: pipeline.renderHiringPipeline,
  renderCvDetails: cvList.renderCvDetails,
  postCvStatus: cvActions.postCvStatus,
  postBulkCvStatus: cvActions.postBulkCvStatus,
  exportCvsCsv: cvList.exportCvsCsv,
  postDeleteCv: cvList.postDeleteCv,
  postSendInterviewInvite: cvActions.postSendInterviewInvite,
  postAiDraftInterviewInvite: cvActions.postAiDraftInterviewInvite,
  postAiDraftRejection: cvActions.postAiDraftRejection,
  streamEmployerCvPdf: cvList.streamEmployerCvPdf,
  postAddInternalNote: cvActions.postAddInternalNote,
  postUpdateRating: cvActions.postUpdateRating,
  postScheduleInterview: cvActions.postScheduleInterview,
  downloadEmployerInterviewIcs: cvList.downloadEmployerInterviewIcs,
  // Helpers export cho unit test
  parseVietnamDateTime: cvHelpers.parseVietnamDateTime,
  toVietnamParts: cvHelpers.toVietnamParts,
  getActorIdentity: cvHelpers.getActorIdentity,
  escapeCsvCell: cvList.escapeCsvCell,
};
