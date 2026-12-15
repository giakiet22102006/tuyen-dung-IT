// src/services/adminEmployer.service.js
// Thin re-export facade preserving 100% backward-compatible exports
const {
  buildReactivatableEmployerJobsFilter,
  invalidatePublicCaches,
} = require("./adminEmployer/adminEmployerCommon.helper");
const {
  listEmployers,
  getEmployerDetail,
  getEmployerLeanById,
} = require("./adminEmployer/adminEmployerQuery.service");
const {
  createEmployer,
  updateEmployer,
  resetEmployerPassword,
} = require("./adminEmployer/adminEmployerCrud.service");
const {
  approveEmployer,
  rejectEmployer,
  banEmployer,
  unbanEmployer,
  toggleEmployerJobModeration,
} = require("./adminEmployer/adminEmployerModeration.service");
const {
  softDeleteEmployer,
  restoreEmployer,
  hardDeleteEmployer,
} = require("./adminEmployer/adminEmployerLifecycle.service");
const {
  bulkApproveEmployers,
  bulkBanEmployers,
} = require("./adminEmployer/adminEmployerBulk.service");

module.exports = {
  listEmployers,
  getEmployerDetail,
  getEmployerLeanById,
  createEmployer,
  updateEmployer,
  approveEmployer,
  rejectEmployer,
  banEmployer,
  unbanEmployer,
  resetEmployerPassword,
  softDeleteEmployer,
  restoreEmployer,
  hardDeleteEmployer,
  bulkApproveEmployers,
  bulkBanEmployers,
  toggleEmployerJobModeration,
  buildReactivatableEmployerJobsFilter,
  invalidatePublicCaches,
};
