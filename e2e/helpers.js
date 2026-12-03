// e2e/helpers.js
const PDFDocument = require("pdfkit");

function attachErrorGuards(page) {
  const pageErrors = [];
  const consoleErrors = [];
  const serverErrors = [];

  page.on("pageerror", (err) => {
    pageErrors.push(err.message || String(err));
  });

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });

  page.on("response", (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  return {
    assertClean() {
      if (pageErrors.length > 0) {
        throw new Error(`Uncaught pageerror(s):\n${pageErrors.join("\n")}`);
      }
      if (consoleErrors.length > 0) {
        throw new Error(`Console error(s):\n${consoleErrors.join("\n")}`);
      }
      if (serverErrors.length > 0) {
        throw new Error(`HTTP 5xx response(s):\n${serverErrors.join("\n")}`);
      }
    },
  };
}

function createSamplePdfBuffer(title = "Nguyen Van Candidate - Senior Node.js CV") {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 50 });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fontSize(18).text(title);
    doc.moveDown();
    doc.fontSize(12).text("Experience: 5+ years building Node.js, TypeScript, and MongoDB services.");
    doc.text("Email: candidate@vnitjobs.test | Phone: 0987654321");
    doc.end();
  });
}

module.exports = {
  attachErrorGuards,
  createSamplePdfBuffer,
};
