// src/services/employerCvAction.service.js
// Thin re-export facade preserving 100% backward-compatible exports
const {
  ALLOWED_TRANSITIONS,
  SCHEDULE_RESEND_COOLDOWN_MS,
  MAX_BULK_STATUS_IDS,
  isValidApplicationStatus,
} = require("./employerCv/cvCommon.helper");
const { transitionApplicationStatus } = require("./employerCv/cvTransition.service");
const { scheduleInterview } = require("./employerCv/cvInterview.service");
const { cancelInterview } = require("./employerCv/cvInterviewCancel.service");
const { parseBulkApplicationIds, bulkUpdateApplicationStatus } = require("./employerCv/cvBulk.service");

module.exports = {
  ALLOWED_TRANSITIONS,
  SCHEDULE_RESEND_COOLDOWN_MS,
  MAX_BULK_STATUS_IDS,
  isValidApplicationStatus,
  parseBulkApplicationIds,
  transitionApplicationStatus,
  scheduleInterview,
  cancelInterview,
  bulkUpdateApplicationStatus,
};
