// src/controllers/client/clientCompany.controller.js
// Thin re-export facade preserving 100% backward-compatible exports
const {
  renderCompanyList,
  renderCompanyDetails,
} = require("./company/companyPages.controller");
const {
  postCompanyReview,
  postToggleReviewHelpful,
  postEmployerReviewReply,
} = require("./company/companyReview.controller");

module.exports = {
  renderCompanyList,
  renderCompanyDetails,
  postCompanyReview,
  postToggleReviewHelpful,
  postEmployerReviewReply,
};
