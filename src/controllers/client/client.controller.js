// src/controllers/client/client.controller.js
// Facade re-exporting all public client controllers for 100% backward compatibility.
const clientStatic = require("./clientStatic.controller");
const clientJobs = require("./clientJobs.controller");
const clientCompany = require("./clientCompany.controller");
const clientApplication = require("./clientApplication.controller");

module.exports = {
  renderIndex: clientStatic.renderIndex,
  renderSearch: clientJobs.renderSearch,
  renderCompanyList: clientCompany.renderCompanyList,
  renderCompanyDetails: clientCompany.renderCompanyDetails,
  postCompanyReview: clientCompany.postCompanyReview,
  postSubmitFeedback: clientStatic.postSubmitFeedback,
  postChatAssistant: clientStatic.postChatAssistant,
  renderJobDetails: clientJobs.renderJobDetails,
  postReportJob: clientJobs.postReportJob,
  postApplyJob: clientApplication.postApplyJob,
  getSearchSuggestions: clientJobs.getSearchSuggestions,
  renderAbout: clientStatic.renderAbout,
  renderContact: clientStatic.renderContact,
  renderPrivacy: clientStatic.renderPrivacy,
  renderDocs: clientStatic.renderDocs,
  wantsMarkdown: clientStatic.wantsMarkdown,
};
