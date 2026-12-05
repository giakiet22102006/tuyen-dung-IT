// src/services/ai/emailDrafter.js
const formatJobDescription = require("../../utils/formatJobDescription");
const { escapeHtml } = require("../../utils/securityHelpers");
const { callGemini, parseJsonFromLlm } = require("./aiClient");
const logger = require("../../utils/logger");

// =========================================================================
// TÍNH NĂNG 3: AI SMART JOB DESCRIPTION GENERATOR (DÀNH CHO NHÀ TUYỂN DỤNG)
// =========================================================================
async function generateJobDescription(params) {
  const { title, position, workingForm, skills, companyName, address } = params;
  const skillsStr = Array.isArray(skills)
    ? skills.map((s) => (typeof s === "object" ? s.name : s)).join(", ")
    : (skills || "Công nghệ phần mềm");

  const prompt = `
Bạn là chuyên gia nhân sự tuyển dụng IT cấp cao. Hãy soạn thảo một bản Mô tả Công việc (Job Description - JD) chuyên nghiệp, thu hút nhân tài cho vị trí sau:
- Tiêu đề: ${title}
- Cấp bậc: ${position || "Senior"}
- Hình thức: ${workingForm || "Tại văn phòng"}
- Kỹ năng chuyên môn: ${skillsStr}
- Công ty: ${companyName || "Công ty Công nghệ"}
- Địa điểm: ${address || "Hà Nội / TP. Hồ Chí Minh"}

YÊU CẦU:
1. Soạn bằng định dạng HTML chuẩn (chỉ dùng các thẻ <h3>, <p>, <ul>, <li>, <strong>).
2. Chia thành 3 phần rõ ràng:
   - <h3>Trách nhiệm công việc:</h3> (4-5 gạch đầu dòng cụ thể sát với kỹ năng ${skillsStr})
   - <h3>Yêu cầu ứng viên:</h3> (4-5 gạch đầu dòng về chuyên môn, tư duy, kinh nghiệm)
   - <h3>Quyền lợi được hưởng:</h3> (4-5 gạch đầu dòng về lương thưởng, bảo hiểm, đào tạo, văn hóa)
3. Không trả về markdown \`\`\`html, chỉ trả về nội dung HTML sạch.
`;

  let htmlContent = "";
  const raw = await callGemini(prompt, "Bạn là chuyên gia soạn thảo tin tuyển dụng IT. Trả về HTML sạch bằng tiếng Việt.");
  if (raw && typeof raw === "string" && raw.trim().length > 30) {
    const formatted = formatJobDescription(raw);
    if (formatted && formatted.includes("<h3>")) {
      htmlContent = formatted;
    }
  }

  if (!htmlContent) {
    const safeSkillsHtml = escapeHtml(skillsStr);
    const safePositionHtml = escapeHtml(position || "chuyên môn");
    htmlContent = `
<h3>Trách nhiệm công việc:</h3>
<ul>
  <li>Tham gia phát triển, bảo trì và mở rộng các hệ thống phần mềm sử dụng công nghệ cốt lõi: <strong>${safeSkillsHtml}</strong>.</li>
  <li>Thiết kế kiến trúc hệ thống hiệu năng cao, bảo mật và đáp ứng hàng triệu lượt truy cập.</li>
  <li>Phối hợp chặt chẽ với Product Owner, Designer và các thành viên trong team Agile/Scrum.</li>
  <li>Tham gia Code Review, tối ưu hóa câu lệnh truy vấn và nâng cao chất lượng mã nguồn chung.</li>
</ul>

<h3>Yêu cầu ứng viên:</h3>
<ul>
  <li>Có kinh nghiệm thực tế ở cấp bậc <strong>${safePositionHtml}</strong> với các công nghệ: <strong>${safeSkillsHtml}</strong>.</li>
  <li>Hiểu sâu về Clean Code, Design Patterns, RESTful APIs và tối ưu hóa hiệu năng hệ thống.</li>
  <li>Thành thạo công cụ quản lý mã nguồn Git, làm việc quen thuộc với quy trình CI/CD.</li>
  <li>Tư duy phản biện tốt, kỹ năng giải quyết vấn đề độc lập và khả năng làm việc nhóm hiệu quả.</li>
</ul>

<h3>Quyền lợi được hưởng:</h3>
<ul>
  <li>Mức lương cạnh tranh, xét tăng lương định kỳ hàng năm và thưởng dự án/lương tháng 13 hấp dẫn.</li>
  <li>Gói bảo hiểm sức khỏe cao cấp dành riêng cho nhân viên và chế độ khám sức khỏe hàng năm.</li>
  <li>Được cung cấp trang thiết bị làm việc hiện đại (MacBook Pro/Màn hình 4K).</li>
  <li>Môi trường làm việc năng động, trẻ trung, hỗ trợ học tập và thi các chứng chỉ quốc tế.</li>
</ul>
`.trim();
  }

  return {
    title,
    descriptionHtml: htmlContent,
    text: htmlContent,
  };
}

// =========================================================================
// TÍNH NĂNG 7: AI DRAFT INTERVIEW INVITATION (THƯ MỜI PHỎNG VẤN)
// =========================================================================
async function draftInterviewInvitation({
  candidateName = "Ứng viên",
  jobTitle = "Lập trình viên IT",
  companyName = "Công ty",
  interviewType = "Trực tiếp tại văn phòng",
  interviewDate = "",
  location = "",
  notes = "",
}) {
  const prompt = `
Bạn là Trợ lý Tuyển dụng Chuyên nghiệp (HR Tech Specialist) tại Việt Nam.
Hãy soạn một email Thư mời phỏng vấn (Interview Invitation) thật lịch sự, chuyên nghiệp, truyền cảm hứng và đầy đủ thông tin:
- Tên ứng viên: ${candidateName}
- Vị trí tuyển dụng: ${jobTitle}
- Tên công ty: ${companyName}
- Hình thức phỏng vấn: ${interviewType}
- Thời gian dự kiến: ${interviewDate || "[Thời gian do hai bên thống nhất]"}
- Địa điểm / Đường link họp: ${location || "[Sẽ cung cấp sau khi ứng viên xác nhận]"}
${notes ? `- Lưu ý thêm từ NTD: ${notes}` : ""}

YÊU CẦU:
1. Giọng văn: Trân trọng, thân thiện, khuyến khích ứng viên, chuyên nghiệp chuẩn doanh nghiệp IT.
2. Trả về định dạng JSON hợp lệ:
{
  "subject": "Tiêu đề thư (ví dụ: [Công ty ABC] Thư Mời Tham Dự Phỏng Vấn Vị Trí XYZ)",
  "content": "Nội dung toàn bộ bức thư bằng tiếng Việt (xuống dòng bằng \\n)"
}
`;

  const raw = await callGemini(prompt, "Bạn là chuyên gia tuyển dụng IT. Luôn trả về JSON hợp lệ.");
  const parsed = parseJsonFromLlm(raw);
  if (parsed && parsed.subject && parsed.content) {
    return parsed;
  }

  // Fallback chất lượng cao
  return {
    subject: `[${companyName}] Thư Mời Tham Gia Phỏng Vấn - Vị Trí ${jobTitle}`,
    content: `Kính gửi bạn ${candidateName},

Lời đầu tiên, Ban Tuyển dụng công ty ${companyName} xin gửi lời chào trân trọng và lời chúc sức khỏe đến bạn.

Sau khi xem xét hồ sơ năng lực và kinh nghiệm của bạn trên hệ thống tuyển dụng VN.ITJobs, chúng tôi rất ấn tượng với chuyên môn của bạn đối với vị trí ${jobTitle}. Vì vậy, chúng tôi trân trọng mời bạn tham dự buổi phỏng vấn trao đổi chi tiết hơn về định hướng công việc và các chế độ đãi ngộ tại công ty.

Thông tin chi tiết buổi phỏng vấn:
- Vị trí ứng tuyển: ${jobTitle}
- Hình thức: ${interviewType}
- Thời gian: ${interviewDate || "Thứ Hai tuần tới (hoặc thời gian thuận tiện cho bạn)"}
- Địa điểm / Meeting Link: ${location || "Văn phòng công ty hoặc Google Meet"}

Nếu thời gian trên chưa thuận tiện, bạn hoàn toàn có thể phản hồi lại email này để chúng ta cùng sắp xếp một khung giờ phù hợp nhất.

Rất mong sớm nhận được phản hồi xác nhận từ bạn!

Trân trọng,
Bộ phận Tuyển dụng Nhân tài - ${companyName}`,
  };
}

// =========================================================================
// AI Feature 8: Draft Rejection Letter (Thư Từ Chối Lịch Sự & Văn Minh)
// =========================================================================
async function draftRejectionLetter({
  candidateName = "Ứng viên",
  jobTitle = "Lập trình viên IT",
  companyName = "Công ty",
  reasonType = "Chưa đáp ứng đủ số năm kinh nghiệm theo yêu cầu",
  customNote = "",
}) {
  const prompt = `
Bạn là Chuyên gia Tuyển dụng Nhân sự Chuyên nghiệp (HR Tech Specialist) tại Việt Nam.
Hãy soạn một lời nhắn / thư từ chối ứng viên (Candidate Rejection Note) bằng tiếng Việt thật tinh tế, lịch sự, tôn trọng thời gian của ứng viên và mang tính xây dựng:
- Tên ứng viên: ${candidateName}
- Vị trí ứng tuyển: ${jobTitle}
- Tên công ty: ${companyName}
- Lý do từ chối chính: ${reasonType}
${customNote ? `- Ghi chú thêm từ NTD: ${customNote}` : ""}

YÊU CẦU:
1. Thể hiện lòng biết ơn chân thành vì ứng viên đã quan tâm và nộp hồ sơ.
2. Trình bày lý do từ chối một cách khéo léo, nhã nhặn, không làm tổn thương hay nản lòng ứng viên.
3. Bày tỏ mong muốn lưu giữ thông tin hồ sơ cho các cơ hội tiếp theo trong tương lai khi có dự án phù hợp hơn.
4. Trả về đúng định dạng JSON hợp lệ:
{
  "reason": "Tóm tắt lý do ngắn gọn (1 câu)",
  "content": "Toàn văn nội dung lời nhắn gửi ứng viên (xuống dòng bằng \\n)"
}
`;

  try {
    const raw = await callGemini(prompt, "Bạn là chuyên gia nhân sự IT. Luôn trả về JSON hợp lệ.");
    const parsed = parseJsonFromLlm(raw);
    if (parsed && (parsed.reason || parsed.content)) {
      return {
        reason: parsed.reason || reasonType,
        content: parsed.content || "",
      };
    }
  } catch (err) {
    logger.error({ err }, "Lỗi AI draftRejectionLetter");
  }

  // Fallback chất lượng cao
  return {
    reason: reasonType,
    content: `Chào bạn ${candidateName},

Cảm ơn bạn đã dành thời gian và sự quan tâm đến vị trí ${jobTitle} tại ${companyName}.

Sau khi xem xét kỹ lưỡng hồ sơ, chúng tôi nhận thấy các kỹ năng và kinh nghiệm hiện tại của bạn chưa thực sự tương thích với yêu cầu cụ thể của vị trí này ở giai đoạn hiện tại (${reasonType.toLowerCase()}).

Chúng tôi rất trân trọng tiềm năng của bạn và xin phép được lưu lại thông tin hồ sơ trong hệ thống dữ liệu nhân tài để có thể liên hệ lại khi có cơ hội phù hợp hơn trong tương lai.

Chúc bạn luôn thành công và sớm tìm được bến đỗ nghề nghiệp ưng ý!`,
  };
}

module.exports = {
  generateJobDescription,
  draftInterviewInvitation,
  draftRejectionLetter,
};
