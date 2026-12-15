// src/config/constants.js
// Nguồn duy nhất cho các enum và nhãn tiếng Việt trong toàn bộ ứng dụng

const CITIES = [
  { value: "ha-noi", label: "Hà Nội" },
  { value: "da-nang", label: "Đà Nẵng" },
  { value: "ho-chi-minh", label: "TP. Hồ Chí Minh" },
  { value: "khac", label: "Khác" },
];

const POSITIONS = [
  { value: "intern", label: "Intern" },
  { value: "fresher", label: "Fresher" },
  { value: "junior", label: "Junior" },
  { value: "middle", label: "Middle" },
  { value: "senior", label: "Senior" },
  { value: "manager", label: "Manager" },
];

const WORKING_FORMS = [
  { value: "office", label: "Tại văn phòng" },
  { value: "remote", label: "Từ xa" },
  { value: "flexible", label: "Linh hoạt" },
];

const CANDIDATE_STATUS = {
  ACTIVE: "active",
  BANNED: "banned",
};

const CANDIDATE_STATUS_LABELS = {
  active: "Hoạt động",
  banned: "Đã bị khóa",
};

const EMPLOYER_STATUS = {
  PENDING: "pending",
  ACTIVE: "active",
  BANNED: "banned",
};

const EMPLOYER_STATUS_LABELS = {
  pending: "Chờ duyệt",
  active: "Hoạt động",
  banned: "Đã bị khóa",
};

const ADMIN_ROLES = {
  SUPERADMIN: "superadmin",
  ADMIN: "admin",
};

const ADMIN_ROLE_LABELS = {
  superadmin: "Super Admin",
  admin: "Admin",
};

const ADMIN_STATUS = {
  ACTIVE: "active",
  BANNED: "banned",
};

const JOB_MODERATION = {
  VISIBLE: "visible",
  HIDDEN: "hidden",
};

const JOB_MODERATION_LABELS = {
  visible: "Hiển thị",
  hidden: "Đã ẩn",
};

const APPLICATION_STATUS = {
  PENDING: "pending",
  APPROVED: "approved",
  INTERVIEWING: "interviewing",
  OFFERED: "offered",
  HIRED: "hired",
  REJECTED: "rejected",
};

const APPLICATION_STATUS_LABELS = {
  pending: "Chờ duyệt",
  approved: "Phù hợp",
  interviewing: "Phỏng vấn",
  offered: "Đề nghị (Offer)",
  hired: "Đã tuyển",
  rejected: "Từ chối",
};

// Đãi ngộ đặc thù IT chuẩn ITviec
const BENEFITS = [
  { value: "macbook", label: "Cấp MacBook Pro / Laptop xịn", shortLabel: "MacBook", icon: "fa-solid fa-laptop-code" },
  { value: "salary13", label: "Lương tháng 13 & Thưởng dự án", shortLabel: "Lương T13", icon: "fa-solid fa-sack-dollar" },
  { value: "hybrid", label: "Làm việc Hybrid / Remote linh hoạt", shortLabel: "Hybrid/Remote", icon: "fa-solid fa-house-laptop" },
  { value: "insurance", label: "Bảo hiểm sức khỏe cao cấp", shortLabel: "BH Cao Cấp", icon: "fa-solid fa-shield-heart" },
  { value: "paid_ot", label: "OT có trả lương đầy đủ", shortLabel: "OT có lương", icon: "fa-solid fa-business-time" },
  { value: "training", label: "Tài trợ học & thi chứng chỉ quốc tế", shortLabel: "Đào tạo", icon: "fa-solid fa-graduation-cap" },
  { value: "annual_leave", label: "15+ ngày phép hàng năm", shortLabel: "15+ phép", icon: "fa-solid fa-umbrella-beach" },
];

const SALARY_RANGES = [
  { value: "under_1000", label: "Dưới 1.000$" },
  { value: "1000_2000", label: "1.000$ - 2.000$" },
  { value: "2000_3000", label: "2.000$ - 3.000$" },
  { value: "over_3000", label: "Trên 3.000$" },
  { value: "negotiable", label: "Thương lượng" },
];

const JOB_SORT_OPTIONS = [
  { value: "newest", label: "Mới nhất" },
  { value: "salary_desc", label: "Lương cao nhất" },
  { value: "popular", label: "Xem nhiều nhất" },
];

const JOB_REPORT_REASONS = [
  { value: "scam", label: "Tin lừa đảo / đa cấp / thu phí ứng viên" },
  { value: "fake_salary", label: "Mức lương hoặc thông tin sai sự thật" },
  { value: "expired", label: "Vị trí đã ngừng tuyển / hết hạn" },
  { value: "inappropriate", label: "Nội dung không phù hợp / vi phạm quy định" },
  { value: "other", label: "Lý do khác" },
];

// Nguồn duy nhất cho giới hạn upload (Multer middleware + res.locals + client JS)
const UPLOAD_LIMITS = Object.freeze({
  CV_MAX_MB: 4,
  AVATAR_MAX_MB: 2,
  LOGO_MAX_MB: 2,
  JOB_IMAGE_MAX_MB: 1,
  JOB_IMAGE_MAX_COUNT: 4,
  ARTICLE_THUMB_MAX_MB: 4,
});

// Tỷ giá quy đổi tham chiếu USD -> VNĐ cho báo cáo lương
const USD_TO_VND_RATE = 25500;

// Tập slug thành phố hợp lệ (Single Source of Truth từ CITIES)
const VALID_CITY_SLUGS = new Set(CITIES.map((c) => c.value));

// Độ lệch múi giờ Việt Nam (UTC+7) tính bằng mili-giây
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

// Nhãn thời gian sẵn sàng nhận việc của ứng viên (IT Profile, AI Match, PDF)
const NOTICE_PERIOD_LABELS = Object.freeze({
  immediate: "Có thể nhận việc ngay",
  "2_weeks": "Sau 2 tuần",
  "1_month": "Sau 1 tháng",
  negotiable: "Thương lượng",
});

module.exports = {
  CITIES,
  VALID_CITY_SLUGS,
  VN_OFFSET_MS,
  NOTICE_PERIOD_LABELS,
  POSITIONS,
  WORKING_FORMS,
  BENEFITS,
  SALARY_RANGES,
  JOB_SORT_OPTIONS,
  JOB_REPORT_REASONS,
  UPLOAD_LIMITS,
  USD_TO_VND_RATE,
  CANDIDATE_STATUS,
  CANDIDATE_STATUS_LABELS,
  EMPLOYER_STATUS,
  EMPLOYER_STATUS_LABELS,
  ADMIN_ROLES,
  ADMIN_ROLE_LABELS,
  ADMIN_STATUS,
  JOB_MODERATION,
  JOB_MODERATION_LABELS,
  APPLICATION_STATUS,
  APPLICATION_STATUS_LABELS,
};
