export interface BlogArticleSection {
  heading: string;
  paragraphs: readonly string[];
  bullets?: readonly string[];
}

export interface BlogArticle {
  slug: string;
  title: string;
  summary: string;
  category: string;
  badgeVariant: "success" | "sky" | "coral";
  readingMinutes: number;
  updatedAt: string;
  keyTakeaway: string;
  ctaHref: string;
  ctaLabel: string;
  sections: readonly BlogArticleSection[];
}

export const BLOG_ARTICLES: readonly BlogArticle[] = [
  {
    slug: "luat-thue-tncn-2026-cho-dev-it",
    title: "Luật Thuế TNCN 2026 cho Dev IT: 5 bậc thuế & trần BHXH 50,6 triệu",
    summary:
      "Tóm tắt đầy đủ thay đổi từ Luật Thuế TNCN 109/2025/QH15 và Nghị định 161/2026/NĐ-CP ảnh hưởng trực tiếp tới lương thực nhận (Net) của kỹ sư phần mềm.",
    category: "Lương & Thuế 2026",
    badgeVariant: "success",
    readingMinutes: 5,
    updatedAt: "01/07/2026",
    keyTakeaway:
      "Từ năm 2026, mức giảm trừ bản thân tăng lên 15,5 triệu/tháng và biểu thuế rút gọn còn 5 bậc giúp kỹ sư IT mức lương 35–70 triệu Gross tăng thực nhận rõ rệt, dù trần đóng BHXH/BHYT tăng lên 50,6 triệu từ 01/07/2026.",
    ctaHref: "/salary",
    ctaLabel: "Tính thử lương Gross ↔ Net 2026",
    sections: [
      {
        heading: "1. Ba thay đổi lớn nhất tác động tới thu nhập Dev IT",
        paragraphs: [
          "So với khung thuế cũ áp dụng suốt nhiều năm trước, năm 2026 đánh dấu hai mốc pháp lý mà mọi lập trình viên cần nắm rõ trước khi đàm phán offer hoặc review lương định kỳ.",
        ],
        bullets: [
          "Giảm trừ gia cảnh mới (Luật 109/2025/QH15): bản thân 15,5 triệu VND/tháng (tăng từ 11 triệu), mỗi người phụ thuộc 6,2 triệu VND/tháng (tăng từ 4,4 triệu).",
          "Biểu thuế lũy tiến rút gọn từ 7 bậc xuống còn 5 bậc (5%, 10%, 20%, 30%, 35%) với khoảng cách bậc rộng hơn, giảm hiện tượng 'nhảy bậc thuế đột ngột' ở nhóm Senior 40–80 triệu Gross.",
          "Trần đóng BHXH/BHYT từ 01/07/2026 (NĐ 161/2026/NĐ-CP): lương cơ sở tăng từ 2,34 triệu lên 2,53 triệu VND, đẩy mức trần đóng 20× lương cơ sở từ 46,8 triệu lên 50,6 triệu VND.",
        ],
      },
      {
        heading: "2. Lương thực nhận thay đổi ra sao ở các mốc 35tr – 50tr – 70tr Gross?",
        paragraphs: [
          "Ở vùng I (TP.HCM, Hà Nội) với 0 người phụ thuộc và đóng bảo hiểm full lương, chênh lệch thuế giữa giai đoạn H1 và H2/2026 tập trung ở nhóm thu nhập vượt mốc 46,8 triệu Gross vì phần tăng trần BHXH làm tăng nhẹ tiền bảo hiểm nhưng đồng thời giảm thu nhập tính thuế.",
          "Khi nhận offer mới bằng USD hoặc Net, bạn nên quy đổi sang Gross theo đúng mốc thời gian nhận việc (trước hay sau 01/07/2026) để so sánh công bằng với mức thu nhập hiện tại.",
        ],
      },
      {
        heading: "3. Checklist kiểm tra nhanh trước khi ký Offer",
        paragraphs: [
          "Đừng chỉ nhìn con số tổng ở dòng đầu tiên của thư mời nhận việc — hãy xác nhận 3 điểm sau với HR:",
        ],
        bullets: [
          "Công ty đóng BHXH trên 100% lương Gross hay theo mức lương tối thiểu vùng?",
          "Mức lương offer là Gross hay Net, có bao gồm phụ cấp ăn trưa / gửi xe / thiết bị miễn thuế hay không?",
          "Nếu có người phụ thuộc (con nhỏ, cha mẹ), hãy đăng ký mã số thuế người phụ thuộc ngay tháng đầu để được giảm trừ 6,2 triệu/người hằng tháng.",
        ],
      },
    ],
  },
  {
    slug: "viet-cv-it-chuan-ats",
    title: "Viết CV IT chuẩn ATS & vượt vòng sàng lọc trong 30 giây",
    summary:
      "Cách cấu trúc CV kỹ thuật một cột rõ ràng, mô tả dự án bằng số liệu đo được và giữ nguyên khả năng trích xuất chữ chuẩn xác cho hệ thống ATS.",
    category: "Hồ sơ & CV IT",
    badgeVariant: "sky",
    readingMinutes: 6,
    updatedAt: "15/06/2026",
    keyTakeaway:
      "Nhà tuyển dụng kỹ thuật và hệ thống ATS ưu tiên CV PDF có lớp văn bản rõ ràng, bố cục 1 cột dễ quét và mỗi gạch đầu dòng kinh nghiệm đều trả lời: Bạn làm gì, bằng công nghệ gì và tạo ra kết quả đo lường nào?",
    ctaHref: "/candidate/profile",
    ctaLabel: "Cập nhật Hồ sơ IT & Tạo CV PDF chuẩn",
    sections: [
      {
        heading: "1. Tránh 3 lỗi kỹ thuật khiến CV bị hỏng khi đọc qua ATS",
        paragraphs: [
          "Nhiều lập trình viên xuất CV từ công cụ thiết kế dạng ảnh hoặc bảng 2 cột phức tạp khiến hệ thống đọc văn bản (PDF parser) trộn lẫn dòng kỹ năng với tên công ty.",
        ],
        bullets: [
          "Luôn xuất PDF có lớp text chọn được (select & copy được chữ), không dùng ảnh chụp màn hình ghép thành PDF.",
          "Ưu tiên bố cục 1 cột hoặc lưới đơn giản, tránh đặt thông tin quan trọng trong thanh tiến trình (skill bar 80%/90%) hay biểu tượng đồ họa.",
          "Đặt tên kỹ năng chuẩn theo thị trường (TypeScript, PostgreSQL, Kubernetes, Next.js) thay vì viết tắt mơ hồ.",
        ],
      },
      {
        heading: "2. Công thức viết kinh nghiệm kiểu kỹ sư (Action + Tech + Impact)",
        paragraphs: [
          "Thay vì liệt kê đầu việc chung chung như 'Phát triển API backend và sửa lỗi hệ thống', hãy nén lại thành 2–3 gạch đầu dòng có bối cảnh kỹ thuật và chỉ số cụ thể.",
        ],
        bullets: [
          "Tối ưu truy vấn PostgreSQL bằng composite index & Redis cache, giảm độ trễ p95 API tìm kiếm từ 620ms xuống 85ms.",
          "Thiết kế luồng thanh toán idempotent bằng khóa giao dịch, xử lý 12.000 đơn/giờ không phát sinh double-charge.",
          "Chuẩn hóa CI/CD GitHub Actions kèm kiểm thử tự động, rút ngắn thời gian deploy production từ 25 phút còn 4 phút.",
        ],
      },
      {
        heading: "3. Chuẩn bị nhiều phiên bản CV theo từng vai trò (Multi-CV)",
        paragraphs: [
          "Nếu bạn làm Fullstack nhưng đang ứng tuyển cả vị trí Backend lẫn Frontend, đừng gửi chung một bản CV dàn trải. Hãy lưu 2 phiên bản CV riêng trong Kho CV của VN.ITJobs và dùng công cụ So khớp JD–CV trước khi bấm ứng tuyển để rà nhanh 3 kỹ năng bắt buộc còn thiếu.",
        ],
      },
    ],
  },
  {
    slug: "deal-luong-product-vs-outsourcing",
    title: "Deal lương IT: Product vs Outsourcing khác nhau thế nào?",
    summary:
      "Phân tích cấu trúc thu nhập thực tế (Total Compensation), mức đóng bảo hiểm, chính sách OT và chiến thuật thương lượng lương hiệu quả cho kỹ sư phần mềm Việt Nam.",
    category: "Đàm phán & Sự nghiệp",
    badgeVariant: "coral",
    readingMinutes: 6,
    updatedAt: "20/06/2026",
    keyTakeaway:
      "Đừng so sánh hai lời mời chỉ bằng lương tháng. Hãy quy về tổng thu nhập năm sau thuế (Total Net/năm) kèm tỷ lệ đóng BHXH, thưởng cam kết, chính sách OT và tốc độ tăng trưởng kỹ thuật.",
    ctaHref: "/companies",
    ctaLabel: "Tra cứu công ty IT & chỉ số phản hồi 90 ngày",
    sections: [
      {
        heading: "1. So sánh cấu trúc thu nhập: Product vs Outsourcing",
        paragraphs: [
          "Hiểu cách hai mô hình công ty tính ngân sách nhân sự giúp bạn đặt kỳ vọng sát thực tế và biết khoản nào có thể đàm phán linh hoạt.",
        ],
        bullets: [
          "Công ty Product / Startup: lương cứng thường đi kèm đóng BHXH full lương, thưởng hiệu suất theo kết quả kinh doanh và đôi khi có ESOP/cổ phiếu thưởng cho vị trí Senior/Lead.",
          "Công ty Outsourcing / Software Agency: lương tháng cạnh tranh ở dải Middle–Senior có ngoại ngữ (Anh/Nhật), thường có phụ cấp chứng chỉ (AWS, JLPT) hoặc thưởng dự án; tuy nhiên cần hỏi rõ mức đóng BHXH và chính sách trả OT.",
        ],
      },
      {
        heading: "2. Bốn con số cần quy đổi trước khi chốt mức lương kỳ vọng",
        paragraphs: [
          "Một offer 45 triệu Gross đóng bảo hiểm trên lương vùng thực chất có tổng chi phí công ty và quyền lợi bảo hiểm thấp hơn đáng kể so với offer 45 triệu Gross đóng full lương kèm tháng lương 13 cam kết.",
        ],
        bullets: [
          "Tổng thu nhập thực nhận 12 tháng + thưởng tháng 13/14 cam kết trong hợp đồng.",
          "Quyền lợi BHXH, BHYT cao cấp cho bản thân/người thân và ngân sách học tập/thi chứng chỉ.",
          "Chính sách làm việc Hybrid/Remote (tiết kiệm 2–4 triệu/tháng chi phí di chuyển và thời gian).",
          "Tốc độ phản hồi và sự minh bạch của đội ngũ tuyển dụng — bạn có thể xem trực tiếp chỉ số SLA 90 ngày trên hồ sơ doanh nghiệp tại VN.ITJobs.",
        ],
      },
      {
        heading: "3. Cách trả lời câu hỏi 'Mức lương mong muốn của bạn là bao nhiêu?'",
        paragraphs: [
          "Hãy đưa ra một khoảng lương (ví dụ 45–52 triệu Gross) dựa trên dữ liệu thị trường công khai thay vì một con số cứng, đồng thời nói rõ khoảng này tương ứng với phạm vi trách nhiệm kỹ thuật của vị trí. Khi nhận được offer chính thức, bạn luôn có quyền xin 24–48 giờ để tính lại Net 2026 và cân nhắc tổng gói đãi ngộ trước khi phản hồi.",
        ],
      },
    ],
  },
] as const;

export function getBlogArticleBySlug(slug: string): BlogArticle | undefined {
  const normalized = slug.trim().toLowerCase();
  return BLOG_ARTICLES.find((article) => article.slug === normalized);
}
