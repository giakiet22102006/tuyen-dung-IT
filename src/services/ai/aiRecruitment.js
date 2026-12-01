// src/services/ai/aiRecruitment.js
const formatJobDescription = require("../../utils/formatJobDescription");
const { callGemini, parseJsonFromLlm } = require("./aiClient");

// =========================================================================
// THẨM ĐỊNH ĐỘ PHÙ HỢP CV & NHẬN DIỆN CHUYÊN NGÀNH (CHỐNG CHẤM ĐIỂM ẢO)
// =========================================================================
function analyzeCvSuitability(cvText, job) {
  const text = (cvText || "").toLowerCase();
  const _jobTitle = job ? (job.title || "").toLowerCase() : "";
  const jobSkills = job && Array.isArray(job.skills) ? job.skills : [];

  // 1. Nhận diện các ngành nghề ngoài CNTT
  const nonItDomains = [
    {
      name: "Kế toán / Kiểm toán / Thuế",
      keywords: ["kế toán", "kiểm toán", "thuế", "thu chi", "hóa đơn", "sổ sách", "báo cáo tài chính", "kế toán viên", "nghiệp vụ kế toán"],
    },
    {
      name: "Tài chính / Ngân hàng",
      keywords: ["tài chính", "ngân hàng", "tín dụng", "cho vay", "thẩm định giá", "chứng khoán"],
    },
    {
      name: "Hành chính / Nhân sự / Văn thư",
      keywords: ["hành chính nhân sự", "văn thư", "c&b", "bảo hiểm xã hội", "chấm công"],
    },
    {
      name: "Y tế / Dược phẩm",
      keywords: ["bác sĩ", "dược sĩ", "điều dưỡng", "y tá", "bệnh viện", "phòng khám"],
    },
    {
      name: "Xây dựng / Cơ khí chế tạo",
      keywords: ["kỹ sư xây dựng", "thi công công trình", "kết cấu thép", "trắc địa"],
    },
    {
      name: "Du lịch / Khách sạn / Nhà hàng",
      keywords: ["pha chế", "phục vụ", "lễ tân khách sạn", "hướng dẫn viên du lịch", "đầu bếp"],
    },
  ];

  let detectedNonItDomain = null;
  for (const domain of nonItDomains) {
    const hits = domain.keywords.filter((kw) => text.includes(kw));
    if (hits.length >= 2) {
      detectedNonItDomain = domain.name;
      break;
    }
  }

  // 2. Danh mục kỹ năng & từ khóa công nghệ thông tin
  const itTechKeywords = [
    "react", "reactjs", "javascript", "js", "typescript", "ts", "html", "css", "node", "nodejs",
    "express", "nest", "nestjs", "python", "django", "flask", "fastapi", "java", "spring", "springboot",
    "c#", ".net", "asp.net", "c++", "golang", "go", "php", "laravel", "sql", "mysql", "mongodb",
    "postgresql", "redis", "docker", "kubernetes", "aws", "gcp", "azure", "git", "github", "gitlab",
    "restful", "api", "graphql", "microservices", "frontend", "backend", "fullstack", "devops",
    "ci/cd", "vue", "vuejs", "angular", "nextjs", "nuxt", "flutter", "react native", "swift", "kotlin",
    "android", "ios", "qa", "qc", "tester", "automation test", "selenium"
  ];

  const matchedJobSkills = [];
  const missingJobSkills = [];
  jobSkills.forEach((sk) => {
    const sName = (sk.name || "").toLowerCase();
    const sSlug = (sk.slug || "").toLowerCase();
    if ((sName && text.includes(sName)) || (sSlug && text.includes(sSlug))) {
      matchedJobSkills.push(sk.name);
    } else {
      missingJobSkills.push(sk.name);
    }
  });

  // Tìm các kỹ năng IT chung xuất hiện trong CV
  const generalItSkillsInCv = itTechKeywords.filter((kw) => {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i");
    return regex.test(text);
  });

  const isCompletelyUnrelated = Boolean(detectedNonItDomain && generalItSkillsInCv.length === 0 && matchedJobSkills.length === 0);
  const hasZeroSkills = matchedJobSkills.length === 0 && generalItSkillsInCv.length === 0;

  let calculatedScore = 0;
  let recommendation = "reject";

  if (isCompletelyUnrelated) {
    calculatedScore = 5;
    recommendation = "reject";
  } else if (hasZeroSkills) {
    calculatedScore = 10;
    recommendation = "reject";
  } else if (matchedJobSkills.length === 0) {
    calculatedScore = Math.min(30, 15 + generalItSkillsInCv.length * 3);
    recommendation = "reject";
  } else {
    const ratio = jobSkills.length > 0 ? (matchedJobSkills.length / jobSkills.length) : 0.6;
    calculatedScore = Math.min(95, Math.max(35, Math.round(ratio * 65 + generalItSkillsInCv.length * 3 + 15)));
    if (calculatedScore >= 75) recommendation = "hire_interview";
    else if (calculatedScore >= 50) recommendation = "consider";
    else recommendation = "reject";
  }

  return {
    calculatedScore,
    recommendation,
    detectedNonItDomain,
    matchedJobSkills,
    missingJobSkills: missingJobSkills.length > 0 ? missingJobSkills : (jobSkills.length > 0 ? jobSkills.map(s => s.name) : ["Kỹ năng lập trình chuyên môn"]),
    generalItSkillsInCv,
    isCompletelyUnrelated,
  };
}

// =========================================================================
// TÍNH NĂNG 1: AI CV MATCHING & GAP ANALYSIS (DÀNH CHO ỨNG VIÊN)
// =========================================================================
async function matchCvWithJob(cvText, job) {
  const suitability = analyzeCvSuitability(cvText, job);
  const jobSkills = (job.skills || []).map((s) => s.name).join(", ");
  const jobTitle = job.title;
  const jobDesc = job.description ? job.description.replace(/<[^>]*>/g, " ") : "";

  const prompt = `
Bạn là chuyên gia tuyển dụng nhân sự CNTT (IT Technical Recruiter).
Hãy so khớp nội dung CV của ứng viên với thông tin việc làm dưới đây và đánh giá chi tiết độ phù hợp.

THÔNG TIN VIỆC LÀM:
- Vị trí: ${jobTitle}
- Cấp bậc: ${job.position || "Không xác định"}
- Kỹ năng yêu cầu: ${jobSkills}
- Mô tả công việc: ${jobDesc.slice(0, 1500)}

NỘI DUNG CV ỨNG VIÊN:
${cvText.slice(0, 3000)}

QUY TẮC ĐÁNH GIÁ CHUYÊN MÔN NGHIÊM NGẶT:
1. NẾU ỨNG VIÊN TRÁI NGÀNH (Ví dụ: CV thuộc lĩnh vực Kế toán, Kiểm toán, Ngân hàng, Văn thư, Bán hàng... nộp vào việc làm Lập trình/IT mà không hề có kỹ năng lập trình):
   - "matchScore" BẮT BUỘC dưới 15% (chỉ cho từ 0 đến 15 điểm).
   - "matchedSkills": Phải để mảng rỗng [] nếu không có kỹ năng IT nào khớp.
   - "missingSkills": Liệt kê toàn bộ kỹ năng công nghệ mà vị trí yêu cầu.
   - "summary": Phải nêu rõ ứng viên thuộc ngành khác, không đáp ứng yêu cầu kỹ thuật của vị trí.
   - TUYỆT ĐỐI KHÔNG chấm điểm cao hoặc khen ngợi không đúng thực tế.
2. NẾU CÓ KỸ NĂNG KHỚP:
   - Điểm "matchScore" phản ánh tỷ lệ đáp ứng kỹ năng kỹ thuật và kinh nghiệm thực tế.

YÊU CẦU ĐẦU RA: Trả về duy nhất một chuỗi JSON hợp lệ theo đúng cấu trúc sau (không kèm markdown):
{
  "matchScore": 85,
  "matchedSkills": ["Kỹ năng 1 trong CV đã khớp với Job", "Kỹ năng 2"],
  "missingSkills": ["Kỹ năng Job yêu cầu nhưng CV chưa có hoặc yếu"],
  "strengths": ["Điểm mạnh nổi bật của CV so với vị trí này (tối đa 3 điểm)"],
  "advice": ["Lời khuyên cụ thể để cải thiện CV hoặc chuẩn bị phỏng vấn (tối đa 3 lời khuyên)"],
  "summary": "Đánh giá tổng quan ngắn gọn khoảng 2-3 câu bằng tiếng Việt"
}
`;

  const raw = await callGemini(prompt, "Bạn là chuyên gia tuyển dụng IT nghiêm túc và công tâm. Luôn phản hồi JSON hợp lệ bằng tiếng Việt.");
  const parsed = parseJsonFromLlm(raw);
  if (parsed && typeof parsed.matchScore === "number") {
    // Guard-rail: Ngăn chặn LLM chấm điểm ảo khi ứng viên trái ngành hoàn toàn
    if (suitability.isCompletelyUnrelated) {
      parsed.matchScore = Math.min(parsed.matchScore, 10);
      parsed.matchedSkills = suitability.matchedJobSkills;
      parsed.missingSkills = suitability.missingJobSkills;
      parsed.summary = `Hồ sơ của bạn thuộc chuyên môn ${suitability.detectedNonItDomain}, hoàn toàn không có kỹ năng lập trình hay kinh nghiệm CNTT đáp ứng vị trí ${jobTitle} (Độ phù hợp: ${parsed.matchScore}%).`;
    }
    parsed.advice = Array.isArray(parsed.advice)
      ? parsed.advice
      : (Array.isArray(parsed.improvements) ? parsed.improvements : []);
    delete parsed.improvements;
    return parsed;
  }

  // Fallback thông minh dựa trên phân tích chuyên môn thực tế
  if (suitability.isCompletelyUnrelated) {
    const adviceList = [
      `Vị trí ${jobTitle} đòi hỏi kiến thức chuyên môn về lập trình phần mềm (${suitability.missingJobSkills.join(", ")}).`,
      "Nếu bạn có định hướng chuyển ngành sang CNTT, cần tham gia các khóa đào tạo bài bản và xây dựng dự án mẫu (portfolio) trước khi nộp đơn.",
      "Cân nhắc tìm kiếm các vị trí đúng chuyên môn " + suitability.detectedNonItDomain + " để có cơ hội việc làm tốt nhất."
    ];
    return {
      matchScore: suitability.calculatedScore, // 5%
      matchedSkills: [],
      missingSkills: suitability.missingJobSkills,
      strengths: [
        `Kinh nghiệm làm việc và nền tảng trong lĩnh vực chuyên môn cũ (${suitability.detectedNonItDomain})`,
        "Có các kỹ năng mềm cơ bản như làm việc nhóm và giao tiếp"
      ],
      advice: adviceList,
      summary: `Hồ sơ của bạn thuộc lĩnh vực ${suitability.detectedNonItDomain}, hoàn toàn không có kỹ năng lập trình hay kinh nghiệm CNTT phù hợp với vị trí ${jobTitle} (Độ phù hợp: ${suitability.calculatedScore}%).`
    };
  }

  // Fallback cho trường hợp CV thông thường
  const adviceList = [
    suitability.missingJobSkills.length > 0
      ? `Bổ sung thêm các dự án hoặc chứng chỉ liên quan đến: ${suitability.missingJobSkills.slice(0, 2).join(", ")}`
      : "Định dạng lại CV làm nổi bật các thành tích cụ thể (KPIs)",
    "Chuẩn bị kỹ câu trả lời về các thử thách kỹ thuật từng giải quyết"
  ];

  return {
    matchScore: suitability.calculatedScore,
    matchedSkills: suitability.matchedJobSkills.length > 0 ? suitability.matchedJobSkills : [],
    missingSkills: suitability.missingJobSkills,
    strengths: [
      suitability.matchedJobSkills.length > 0 ? `Nắm vững công nghệ trọng tâm: ${suitability.matchedJobSkills.join(", ")}` : "Hồ sơ thể hiện kỹ năng làm việc nghiêm túc",
      "Kinh nghiệm làm việc được trình bày rõ ràng"
    ],
    advice: adviceList,
    summary: `Hồ sơ của bạn đạt mức độ tương thích ${suitability.calculatedScore}% so với yêu cầu của vị trí ${jobTitle}.`
  };
}

// =========================================================================
// TÍNH NĂNG 2: AI INTERVIEW PREPARATION (DÀNH CHO ỨNG VIÊN)
// =========================================================================
function buildDomainInterviewFallback(job) {
  const title = job?.title || "Kỹ sư Phần mềm";
  const level = job?.position || "Middle";
  const skillNames = (job?.skills || []).map((s) => s.name).filter(Boolean);
  const primarySkill = skillNames[0] || "chuyên môn chính";
  const secondarySkill = skillNames[1] || primarySkill;
  const combined = `${title} ${skillNames.join(" ")} ${(job?.description || "").replace(/<[^>]*>/g, " ")}`.toLowerCase();

  let techQuestions = [];

  if (/(data scientist|ai engineer|machine learning|deep learning|pytorch|tensorflow|nlp|llm|data science)/i.test(combined)) {
    techQuestions = [
      {
        type: "technical",
        question: `Trong ${primarySkill}, bạn xử lý hiện tượng Overfitting và mất cân bằng dữ liệu (Imbalanced Dataset) như thế nào?`,
        suggestedAnswer: "Nêu rõ kỹ thuật Regularization (L1/L2, Dropout), Early Stopping, Cross-Validation, Data Augmentation và điều chỉnh class weights / SMOTE hoặc chọn metric phù hợp như F1-score, PR-AUC.",
        keyPoints: ["Regularization (L1/L2, Dropout) & Early Stopping", "Stratified K-Fold Cross-Validation", "Xử lý Imbalanced Data (Class Weight, F1/PR-AUC)"]
      },
      {
        type: "technical",
        question: `Khi làm việc với Python cho bài toán ${title}, làm sao tối ưu hiệu năng xử lý dữ liệu lớn thay vì dùng vòng lặp thuần?`,
        suggestedAnswer: "Áp dụng vectorization với NumPy/Pandas, tránh vòng lặp Python thuần, sử dụng batch processing, generator để tiết kiệm RAM và hiểu giới hạn của GIL khi dùng multiprocessing so với multithreading.",
        keyPoints: ["Vectorization (NumPy/Pandas) thay vì Python loop", "Quản lý bộ nhớ với Generator / Chunking", "Python GIL: Multiprocessing cho CPU-bound"]
      },
      {
        type: "technical",
        question: `So sánh quy trình huấn luyện và tinh chỉnh mô hình trên ${skillNames.find((s) => /pytorch|tensorflow/i.test(s)) || "PyTorch/TensorFlow"}: bạn theo dõi những dấu hiệu nào để biết model hội tụ tốt?`,
        suggestedAnswer: "Theo dõi train/validation loss curve, learning rate schedule, gradient clipping/norm, kiểm tra data leakage trước khi split và đánh giá trên tập test độc lập.",
        keyPoints: ["Train vs Validation Loss Curve & Learning Rate", "Chống Data Leakage trong Feature Engineering", "Gradient Clipping & Mixed Precision Training"]
      },
      {
        type: "technical",
        question: `Bạn chọn chỉ số đánh giá (Evaluation Metrics) nào cho bài toán phân loại/dự đoán và khi nào Accuracy gây hiểu nhầm?`,
        suggestedAnswer: "Accuracy dễ gây ảo tưởng khi dữ liệu lệch lớp; cần dùng Precision, Recall, F1-score, ROC-AUC hoặc RMSE/MAE cho bài toán hồi quy gắn với bài toán nghiệp vụ thực tế.",
        keyPoints: ["Precision vs Recall trade-off theo nghiệp vụ", "ROC-AUC & PR-AUC cho dữ liệu lệch", "Error analysis trên các mẫu dự đoán sai"]
      },
      {
        type: "technical",
        question: `Khi đưa mô hình AI/ML lên môi trường Production, bạn giải quyết bài toán latency, versioning model và Data Drift như thế nào?`,
        suggestedAnswer: "Đóng gói serving qua FastAPI/ONNX/Triton, quản lý artifact bằng MLflow/DVC, theo dõi phân phối dữ liệu đầu vào (Data/Concept Drift) và thiết lập pipeline retrain định kỳ.",
        keyPoints: ["Model Serving tối ưu latency (Batching/ONNX)", "Model Registry & Experiment Tracking", "Giám sát Data Drift & Re-training Pipeline"]
      }
    ];
  } else if (/(react|nextjs|vue|angular|frontend|tailwindcss|html|css)/i.test(combined)) {
    techQuestions = [
      {
        type: "technical",
        question: `Trong ${primarySkill}, bạn tối ưu hiệu năng render và tránh re-render không cần thiết cho ứng dụng lớn như thế nào?`,
        suggestedAnswer: "Kiểm soát state scope, dùng memoization đúng chỗ (React.memo, useMemo, useCallback), code-splitting/lazy loading, virtualization cho danh sách dài và đo bằng Profiler.",
        keyPoints: ["State colocation & kiểm soát re-render", "Code-splitting, Lazy loading & Virtualization", "Đo đạc bằng DevTools Profiler & Core Web Vitals (LCP, INP)"]
      },
      {
        type: "technical",
        question: `Bạn quản lý Server State và Client State trong ${secondarySkill} ra sao để tránh prop drilling và race condition khi gọi API?`,
        suggestedAnswer: "Tách biệt server state (caching, invalidation, AbortController hủy request cũ) khỏi UI state, đồng bộ URL params cho filter/pagination.",
        keyPoints: ["Tách Server State vs Client UI State", "Hủy request trùng/cũ (AbortController)", "Caching & Optimistic UI updates"]
      },
      {
        type: "technical",
        question: `Làm thế nào để bảo vệ ứng dụng Frontend trước XSS, CSRF và đảm bảo khả năng truy cập (Accessibility)?`,
        suggestedAnswer: "Escape/sanitize dữ liệu người dùng, tránh dangerouslySetInnerHTML với HTML chưa lọc, dùng HttpOnly cookie + CSRF token, semantic HTML và ARIA/keyboard navigation.",
        keyPoints: ["Chống XSS (Sanitization & CSP)", "Semantic HTML & Keyboard/ARIA Accessibility", "Quản lý Auth Token an toàn (HttpOnly Cookie)"]
      },
      {
        type: "technical",
        question: `So sánh SSR, CSR và SSG/ISR: với trang tuyển dụng có SEO và dữ liệu thay đổi liên tục, bạn chọn chiến lược nào?`,
        suggestedAnswer: "Phân tích TTFB, SEO crawlability, hydration cost và khả năng cache CDN theo từng loại trang (landing tĩnh vs trang tìm kiếm động).",
        keyPoints: ["SEO & Time-to-First-Byte (TTFB)", "Hydration overhead & Caching strategy", "Chọn SSR/ISR/CSR phù hợp từng route"]
      },
      {
        type: "technical",
        question: `Bạn thiết kế bộ Component dùng chung (Design System) và viết test cho UI như thế nào?`,
        suggestedAnswer: "Thiết kế API component linh hoạt (composition, props chuẩn), tách logic khỏi presentational UI, test hành vi người dùng bằng Testing Library/Playwright thay vì test implementation detail.",
        keyPoints: ["Component Composition & Reusability", "Responsive & Cross-browser compatibility", "Test hành vi người dùng (Unit + E2E)"]
      }
    ];
  } else if (/(flutter|react native|ios|swift|android|kotlin|mobile)/i.test(combined)) {
    techQuestions = [
      {
        type: "technical",
        question: `Trong ${primarySkill}, bạn xử lý quản lý bộ nhớ, tránh giật lag (jank) ở 60/120fps khi cuộn danh sách dài như thế nào?`,
        suggestedAnswer: "Dùng lazy list/recycler view, tối ưu kích thước & cache ảnh, đẩy tác vụ nặng ra background thread/isolate và tránh rebuild widget/view toàn màn hình.",
        keyPoints: ["Lazy rendering & Image caching", "Background thread / Isolate cho tác vụ nặng", "Profiling frame drop & memory leak"]
      },
      {
        type: "technical",
        question: `Bạn thiết kế kiến trúc quản lý state và offline-first / đồng bộ mạng chập chờn trên Mobile ra sao?`,
        suggestedAnswer: "Áp dụng Clean Architecture/MVVM, lưu cache local (SQLite/Hive/Room), hàng đợi retry với exponential backoff và xử lý token refresh đồng thời.",
        keyPoints: ["Separation of Concerns (MVVM / Clean Arch)", "Local persistence & Cache invalidation", "Retry & Refresh token thread-safe"]
      },
      {
        type: "technical",
        question: `Làm thế nào để bảo mật dữ liệu nhạy cảm và API trên thiết bị di động (Keychain/Keystore, SSL Pinning)?`,
        suggestedAnswer: "Không hardcode secret trong bundle, lưu token trong Keychain/EncryptedSharedPreferences, cấu hình SSL pinning và obfuscate code khi release.",
        keyPoints: ["Secure Storage (Keychain / Keystore)", "SSL Pinning & chống MITM", "Code obfuscation & bảo vệ API keys"]
      },
      {
        type: "technical",
        question: `Bạn xử lý Deep Linking, Push Notification và vòng đời ứng dụng (Background/Terminated state) như thế nào?`,
        suggestedAnswer: "Định tuyến Universal Links / App Links thống nhất, xử lý notification payload khi app cold-start và dọn dẹp listener/subscription khi rời màn hình.",
        keyPoints: ["App Lifecycle & Cold-start handling", "Universal Links / App Links routing", "Tránh memory leak từ listener/stream"]
      },
      {
        type: "technical",
        question: `Quy trình build, kiểm thử và phát hành phiên bản lên App Store / Google Play (CI/CD) của bạn gồm những bước nào?`,
        suggestedAnswer: "Tự động hóa test/lint, quản lý signing certificate/keystore an toàn, phân tách staging/production flavor và theo dõi crash log (Crashlytics/Sentry).",
        keyPoints: ["Quản lý Signing Keys & Environment Flavors", "Automated UI/Integration Test", "Crash monitoring & Staged rollout"]
      }
    ];
  } else if (/(devops|sre|aws|gcp|azure|docker|kubernetes|k8s|ci\/cd|terraform)/i.test(combined)) {
    techQuestions = [
      {
        type: "technical",
        question: `Khi vận hành dịch vụ trên ${primarySkill}, bạn thiết kế pipeline CI/CD và chiến lược triển khai Zero-Downtime như thế nào?`,
        suggestedAnswer: "Tách build-test-scan-deploy, dùng multi-stage Docker build, rolling update hoặc blue-green/canary kết hợp readiness/liveness probe và rollback tự động.",
        keyPoints: ["Multi-stage Docker & Image security scan", "Rolling / Blue-Green / Canary deployment", "Healthcheck (Liveness/Readiness) & Graceful Shutdown"]
      },
      {
        type: "technical",
        question: `Bạn cấu hình Kubernetes/Container resource limits, autoscaling (HPA) và xử lý sự cố OOMKilled ra sao?`,
        suggestedAnswer: "Đặt requests/limits sát profile thực tế, theo dõi CPU throttling và memory RSS, dùng HPA theo CPU/custom metrics và phân tích log/metrics trước khi pod bị kill.",
        keyPoints: ["Requests vs Limits & QoS Classes", "HPA & PodDisruptionBudget", "Debug OOMKilled & CrashLoopBackOff"]
      },
      {
        type: "technical",
        question: `Bạn thiết kế hệ thống Observability (Logs, Metrics, Traces) và Alerting để giảm nhiễu cảnh báo như thế nào?`,
        suggestedAnswer: "Thu thập structured logs, golden signals (Latency, Traffic, Errors, Saturation), distributed tracing và đặt alert theo SLO/error budget thay vì threshold cảm tính.",
        keyPoints: ["4 Golden Signals & SLO/SLI", "Structured Logging & Distributed Tracing", "Alerting chống fatigue & Runbook xử lý sự cố"]
      },
      {
        type: "technical",
        question: `Nguyên tắc bảo mật hạ tầng (Least Privilege, Secrets Management, Network Isolation) bạn áp dụng trên Cloud là gì?`,
        suggestedAnswer: "Dùng IAM role scoped tối thiểu, quản lý secret qua KMS/Vault/OIDC thay vì plaintext, tách private subnet cho DB và kiểm soát ingress/egress.",
        keyPoints: ["IAM Least Privilege & OIDC", "Secrets Management & Rotation", "VPC Private Subnet & Security Groups"]
      },
      {
        type: "technical",
        question: `Kể lại cách bạn thực hiện Infrastructure as Code (IaC) và quản lý state an toàn cho nhiều môi trường (dev/staging/prod).`,
        suggestedAnswer: "Tách module tái sử dụng, lưu remote state có locking, review plan trên PR trước khi apply và tránh drift giữa cấu hình tay với code.",
        keyPoints: ["Remote State & State Locking", "Modular IaC & Plan review trên PR", "Phát hiện & xử lý Configuration Drift"]
      }
    ];
  } else {
    // Backend / Fullstack / General Software Engineering (thích ứng theo primarySkill & secondarySkill)
    techQuestions = [
      {
        type: "technical",
        question: `Với vị trí ${title} (cấp bậc ${level}), bạn thiết kế cấu trúc module và xử lý đồng thời (concurrency) trong ${primarySkill} như thế nào để đảm bảo hiệu năng?`,
        suggestedAnswer: `Trình bày cách phân tách tầng Controller/Service/Repository, quản lý connection pool, xử lý bất đồng bộ hoặc worker pool phù hợp với ${primarySkill} và profiling bottleneck.`,
        keyPoints: [`Kiến trúc phân lớp & Clean Code trong ${primarySkill}`, "Quản lý Concurrency & Connection Pooling", "Đo đạc Profiling & xử lý Bottleneck"]
      },
      {
        type: "technical",
        question: `Khi truy vấn dữ liệu ở tải cao với ${secondarySkill} và Database, bạn tối ưu Index, tránh N+1 query và áp dụng Caching ra sao?`,
        suggestedAnswer: "Phân tích Execution Plan (EXPLAIN), đánh compound index đúng thứ tự selectivity, giải quyết N+1 bằng batching/aggregation và dùng Cache-Aside (Redis) kèm chiến lược invalidation.",
        keyPoints: ["Compound Index & Query Execution Plan", "Khử N+1 Query & Pagination tối ưu", "Caching Strategy & Cache Invalidation"]
      },
      {
        type: "technical",
        question: `Làm thế nào để đảm bảo bảo mật API (Authentication, Authorization, chống Injection, Rate Limiting) cho hệ thống thực tế?`,
        suggestedAnswer: "Validate input bằng schema (Zod/Joi), dùng parameterized query, phân quyền RBAC/ownership check ở từng endpoint, bảo vệ CSRF/CORS và giới hạn tần suất (Rate Limiting).",
        keyPoints: ["Input Validation & Chống Injection", "RBAC & Ownership Authorization Check", "Rate Limiting, CSRF & Security Headers"]
      },
      {
        type: "technical",
        question: `Khi hệ thống gọi dịch vụ bên thứ ba (như AI API, Payment, Mail) bị chậm hoặc timeout, bạn thiết kế cơ chế chịu lỗi (Resilience) thế nào?`,
        suggestedAnswer: "Đặt timeout chặt chẽ, retry có exponential backoff + jitter cho lỗi tạm thời, circuit breaker và fallback an toàn để không làm treo toàn bộ request thread.",
        keyPoints: ["Strict Timeout & AbortSignal", "Retry with Exponential Backoff & Jitter", "Circuit Breaker & Graceful Degradation"]
      },
      {
        type: "technical",
        question: `Bạn xây dựng chiến lược kiểm thử (Unit Test, Integration Test) và CI/CD cho ${primarySkill} như thế nào trước khi đưa lên Production?`,
        suggestedAnswer: "Áp dụng Test Pyramid: unit test cho business logic, integration test cho API/DB (in-memory hoặc container), mock hợp lý các external API và chặn merge nếu test fail.",
        keyPoints: ["Test Pyramid (Unit vs Integration)", "Cô lập External Dependencies khi test", "Automated Quality Gate trong CI/CD"]
      }
    ];
  }

  const behavioralQuestions = [
    {
      type: "behavioral",
      question: `Hãy kể về một sự cố kỹ thuật hoặc bug khó nhất bạn từng xử lý liên quan đến ${primarySkill}. Bạn đã khoanh vùng nguyên nhân gốc (root cause) ra sao?`,
      suggestedAnswer: "Trình bày theo mô hình STAR (Situation - Task - Action - Result): cách bạn tái hiện lỗi, đọc log/metrics, loại trừ giả thuyết, sửa triệt để và thêm test/alert để không tái diễn.",
      keyPoints: ["Quy trình tái hiện & khoanh vùng root cause", "Sử dụng log/metrics/debugger thay vì đoán mò", "Biện pháp phòng ngừa tái diễn sau sự cố"]
    },
    {
      type: "behavioral",
      question: `Khi phải lựa chọn giữa giải pháp code nhanh để kịp deadline và giải pháp kiến trúc chuẩn nhưng tốn thời gian hơn ở vị trí ${title}, bạn trao đổi và quyết định như thế nào?`,
      suggestedAnswer: "Phân tích trade-off rõ ràng (blast radius, nợ kỹ thuật, chi phí bảo trì), đề xuất phương án cân bằng (MVP an toàn + ticket refactor có thời hạn) và thống nhất minh bạch với Tech Lead/PM.",
      keyPoints: ["Đánh giá Trade-off & Technical Debt", "Giao tiếp minh bạch với Team/Product", "Kế hoạch kiểm soát rủi ro khi giao hàng nhanh"]
    }
  ];

  return [...techQuestions.slice(0, 5), ...behavioralQuestions];
}

async function generateInterviewPrep(job) {
  const jobSkills = (job.skills || []).map((s) => s.name).filter(Boolean).join(", ");
  const cleanDesc = (job.description || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 2000);
  const prompt = `
Bạn là Trưởng nhóm Kỹ thuật (Technical Lead) và chuyên gia phỏng vấn IT.
Hãy tạo ĐÚNG 7 câu hỏi phỏng vấn thực chiến (5 câu "technical" và 2 câu "behavioral") bám sát tuyệt đối vào thông tin công việc dưới đây:

VỊ TRÍ: ${job.title}
CẤP BẬC: ${job.position || "Junior/Middle"}
KỸ NĂNG YÊU CẦU: ${jobSkills || "Theo mô tả công việc"}
MÔ TẢ CÔNG VIỆC: ${cleanDesc || "Chưa có mô tả chi tiết"}

QUY TẮC BẮT BUỘC:
1. Trả về ĐÚNG 7 phần tử trong mảng JSON (5 câu "technical" phân bổ đều cho các kỹ năng trong "${jobSkills}", và 2 câu "behavioral" theo mô hình STAR).
2. TUYỆT ĐỐI KHÔNG dùng câu hỏi mẫu chung chung lệch stack (ví dụ job Python/AI không hỏi async/await JS hay NodeJS; job Frontend không hỏi backend SQL).
3. Mỗi câu phải có "type" ("technical" hoặc "behavioral"), "question", "suggestedAnswer" (cụ thể, chuyên sâu), và "keyPoints" (3 gạch đầu dòng ngắn sát kỹ năng của job).

YÊU CẦU ĐẦU RA: Trả về duy nhất JSON hợp lệ dạng mảng (không kèm markdown):
[
  {
    "type": "technical",
    "question": "...",
    "suggestedAnswer": "...",
    "keyPoints": ["...", "...", "..."]
  }
]
`;

  const raw = await callGemini(prompt, "Bạn là Tech Lead IT. Luôn phản hồi JSON hợp lệ dạng mảng đúng 7 câu hỏi sát chuyên môn.");
  const parsed = parseJsonFromLlm(raw);
  let llmQuestions = [];
  if (Array.isArray(parsed) && parsed.length > 0) {
    llmQuestions = parsed;
  } else if (parsed && Array.isArray(parsed.questions) && parsed.questions.length > 0) {
    llmQuestions = parsed.questions;
  }

  const normalized = llmQuestions
    .filter((q) => q && q.question)
    .map((q) => ({
      type: String(q.type || "").toLowerCase() === "behavioral" ? "behavioral" : "technical",
      question: String(q.question).trim(),
      suggestedAnswer: String(q.suggestedAnswer || "").trim(),
      keyPoints: Array.isArray(q.keyPoints) ? q.keyPoints.map((kp) => String(kp).trim()).filter(Boolean) : [],
    }));

  if (normalized.length >= 7) {
    return normalized.slice(0, 7);
  }

  // Fallback hoặc bù đủ 7 câu sát domain/stack của job
  const fallback = buildDomainInterviewFallback(job);
  if (normalized.length === 0) {
    return fallback;
  }
  const existingSet = new Set(normalized.map((q) => q.question.toLowerCase()));
  for (const item of fallback) {
    if (normalized.length >= 7) break;
    if (!existingSet.has(item.question.toLowerCase())) {
      normalized.push(item);
    }
  }
  return normalized.slice(0, 7);
}

// =========================================================================
// TÍNH NĂNG 3: AI SMART JOB DESCRIPTION GENERATOR (DÀNH CHO NHÀ TUYỂN DỤNG)
// =========================================================================
async function generateJobDescription(params) {
  const { title, position, workingForm, skills, companyName, address } = params;
  const skillsStr = Array.isArray(skills)
    ? skills.map(s => typeof s === "object" ? s.name : s).join(", ")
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
    htmlContent = `
<h3>Trách nhiệm công việc:</h3>
<ul>
  <li>Tham gia phát triển, bảo trì và mở rộng các hệ thống phần mềm sử dụng công nghệ cốt lõi: <strong>${skillsStr}</strong>.</li>
  <li>Thiết kế kiến trúc hệ thống hiệu năng cao, bảo mật và đáp ứng hàng triệu lượt truy cập.</li>
  <li>Phối hợp chặt chẽ với Product Owner, Designer và các thành viên trong team Agile/Scrum.</li>
  <li>Tham gia Code Review, tối ưu hóa câu lệnh truy vấn và nâng cao chất lượng mã nguồn chung.</li>
</ul>

<h3>Yêu cầu ứng viên:</h3>
<ul>
  <li>Có kinh nghiệm thực tế ở cấp bậc <strong>${position || "chuyên môn"}</strong> với các công nghệ: <strong>${skillsStr}</strong>.</li>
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
// TÍNH NĂNG 4: AI CV SCREENING & EXECUTIVE SUMMARY (DÀNH CHO NHÀ TUYỂN DỤNG)
// =========================================================================
async function screenAndSummarizeCv(cvText, job) {
  const suitability = analyzeCvSuitability(cvText, job);
  const jobTitle = job ? job.title : "Vị trí tuyển dụng";
  const jobSkills = job && Array.isArray(job.skills) ? job.skills.map((s) => s.name).join(", ") : "";

  const prompt = `
Bạn là chuyên gia thẩm định hồ sơ kỹ thuật (Technical CV Screener).
Hãy đọc nội dung CV dưới đây và đưa ra bản tóm tắt nhanh cùng đánh giá năng lực cho Nhà tuyển dụng xem xét vị trí: "${jobTitle}" (Yêu cầu kỹ năng: ${jobSkills}).

NỘI DUNG CV:
${cvText.slice(0, 3500)}

QUY TẮC THẨM ĐỊNH NGHIÊM NGẶT:
1. NẾU ỨNG VIÊN TRÁI NGÀNH HOÀN TOÀN (Ví dụ: CV thuộc ngành Kế toán, Kiểm toán, Ngân hàng, Y tế, Lễ tân... nộp vào vị trí Lập trình viên IT mà không có kỹ năng lập trình):
   - Điểm "matchScore" BẮT BUỘC dưới 15% (từ 0 đến 15 điểm).
   - "recommendation" BẮT BUỘC là "reject" (Từ chối).
   - "concerns": Chỉ ra rõ ứng viên không có kỹ năng công nghệ và trái ngành.
   - TUYỆT ĐỐI KHÔNG đánh giá "hire_interview" hoặc khen ngợi không đúng thực tế.
2. NẾU ĐÁP ỨNG KỸ NĂNG:
   - "matchScore" và "recommendation" tỷ lệ thuận với mức độ đáp ứng kỹ năng kỹ thuật và số năm kinh nghiệm.

YÊU CẦU ĐẦU RA: Trả về duy nhất JSON hợp lệ (không kèm markdown):
{
  "executiveSummary": "Tóm tắt súc tích năng lực ứng viên trong 2-3 câu",
  "estimatedExperience": "Ước lượng số năm kinh nghiệm (vd: 2-3 năm)",
  "matchScore": 85,
  "strengths": ["Điểm cộng nổi trội của ứng viên"],
  "concerns": ["Điểm cần lưu ý hoặc cần phỏng vấn kỹ thêm"],
  "recommendation": "hire_interview"
}
(Trong đó recommendation chỉ nhận 1 trong 3 giá trị: "hire_interview", "consider", "reject")
`;

  const raw = await callGemini(prompt, "Bạn là chuyên gia thẩm định CV nghiêm túc, công tâm. Luôn phản hồi JSON hợp lệ bằng tiếng Việt.");
  const parsed = parseJsonFromLlm(raw);
  if (parsed && typeof parsed.matchScore === "number") {
    // Guard-rail: Ngăn chặn LLM chấm điểm ảo khi ứng viên trái ngành hoàn toàn
    if (suitability.isCompletelyUnrelated) {
      parsed.matchScore = Math.min(parsed.matchScore, 10);
      parsed.recommendation = "reject";
      parsed.executiveSummary = `Ứng viên có chuyên môn thuộc lĩnh vực ${suitability.detectedNonItDomain}, hoàn toàn không có kỹ năng lập trình hay kinh nghiệm công nghệ thông tin liên quan đến vị trí ${jobTitle}.`;
      parsed.candidateSummary = parsed.executiveSummary;
      parsed.concerns = [
        "Hồ sơ trái ngành hoàn toàn, không có bất kỳ kỹ năng lập trình nào theo yêu cầu",
        "Không có chứng chỉ, portfolio hoặc dự án kỹ thuật liên quan đến " + jobTitle,
        "Khuyến nghị từ chối hồ sơ vì không đáp ứng tiêu chuẩn chuyên môn"
      ];
    }

    parsed.candidateSummary = parsed.executiveSummary || parsed.candidateSummary;
    parsed.executiveSummary = parsed.candidateSummary;
    parsed.pros = parsed.strengths || parsed.pros || [];
    parsed.strengths = parsed.pros;
    parsed.cons = parsed.concerns || parsed.cons || [];
    parsed.concerns = parsed.cons;
    parsed.recommendation = parsed.recommendation || (parsed.matchScore >= 75 ? "hire_interview" : parsed.matchScore >= 50 ? "consider" : "reject");
    parsed.hiringRecommendation = parsed.recommendation === "hire_interview"
      ? "Khuyến nghị: Phù hợp để liên hệ phỏng vấn vòng chuyên môn"
      : (parsed.recommendation === "consider" ? "Khuyến nghị: Xem xét cân nhắc phỏng vấn sơ bộ" : "Khuyến nghị: Từ chối hồ sơ (Không phù hợp chuyên môn)");
    return parsed;
  }

  // Fallback thông minh dựa trên thẩm định thực tế
  if (suitability.isCompletelyUnrelated) {
    const summary = `Ứng viên có chuyên môn thuộc lĩnh vực ${suitability.detectedNonItDomain}, hoàn toàn không có kỹ năng lập trình hay kinh nghiệm công nghệ thông tin liên quan đến vị trí ${jobTitle}.`;
    return {
      candidateSummary: summary,
      executiveSummary: summary,
      estimatedExperience: "0 năm kinh nghiệm IT",
      matchScore: suitability.calculatedScore, // 5%
      topSkills: ["Kỹ năng văn phòng"],
      pros: [`Có kinh nghiệm làm việc trong lĩnh vực cũ (${suitability.detectedNonItDomain})`],
      strengths: [`Có kinh nghiệm làm việc trong lĩnh vực cũ (${suitability.detectedNonItDomain})`],
      cons: [
        "Hồ sơ trái ngành hoàn toàn, không có bất kỳ kỹ năng lập trình nào theo yêu cầu",
        "Không có chứng chỉ, portfolio hoặc dự án kỹ thuật liên quan đến " + jobTitle,
        "Khuyến nghị từ chối hồ sơ vì không đáp ứng tiêu chuẩn chuyên môn"
      ],
      concerns: [
        "Hồ sơ trái ngành hoàn toàn, không có bất kỳ kỹ năng lập trình nào theo yêu cầu",
        "Không có chứng chỉ, portfolio hoặc dự án kỹ thuật liên quan đến " + jobTitle,
        "Khuyến nghị từ chối hồ sơ vì không đáp ứng tiêu chuẩn chuyên môn"
      ],
      recommendation: "reject",
      hiringRecommendation: "Khuyến nghị: Từ chối hồ sơ (Trái ngành / Không đáp ứng chuyên môn kỹ thuật)"
    };
  }

  // Fallback cho CV thông thường
  const summary = `Ứng viên có mức độ đáp ứng ${suitability.calculatedScore}% so với yêu cầu của vị trí ${jobTitle}.`;
  return {
    candidateSummary: summary,
    executiveSummary: summary,
    estimatedExperience: "1 - 3 năm",
    matchScore: suitability.calculatedScore,
    topSkills: suitability.matchedJobSkills.length > 0 ? suitability.matchedJobSkills : ["Kỹ năng cơ bản"],
    pros: suitability.matchedJobSkills.length > 0 ? [`Nắm vững công nghệ: ${suitability.matchedJobSkills.join(", ")}`] : ["Tinh thần học hỏi"],
    strengths: suitability.matchedJobSkills.length > 0 ? [`Nắm vững công nghệ: ${suitability.matchedJobSkills.join(", ")}`] : ["Tinh thần học hỏi"],
    cons: suitability.missingJobSkills.length > 0 ? [`Cần kiểm tra kỹ năng về: ${suitability.missingJobSkills.join(", ")}`] : ["Cần kiểm tra kinh nghiệm thực tế"],
    concerns: suitability.missingJobSkills.length > 0 ? [`Cần kiểm tra kỹ năng về: ${suitability.missingJobSkills.join(", ")}`] : ["Cần kiểm tra kinh nghiệm thực tế"],
    recommendation: suitability.recommendation,
    hiringRecommendation: suitability.recommendation === "hire_interview"
      ? "Khuyến nghị: Phù hợp để liên hệ phỏng vấn vòng chuyên môn"
      : (suitability.recommendation === "consider" ? "Khuyến nghị: Xem xét cân nhắc phỏng vấn sơ bộ" : "Khuyến nghị: Từ chối hồ sơ (Không phù hợp chuyên môn)")
  };
}

// =========================================================================
// TÍNH NĂNG 5: AI SCAM & POLICY MODERATION (DÀNH CHO ADMIN)
// =========================================================================
async function moderateJobContent(jobData) {
  const title = jobData.title || "";
  const description = (jobData.description || "").replace(/<[^>]*>/g, " ");
  const companyName = (jobData.employerId && jobData.employerId.companyName) || jobData.companyName || "";
  const salary = jobData.salary || "";

  const prompt = `
Bạn là Chuyên gia An toàn Nội dung và Kiểm duyệt Tin Tuyển dụng (Job Fraud & Content Safety Moderator).
Hãy phân tích tin tuyển dụng dưới đây để xác định xem có dấu hiệu lừa đảo, đa cấp, cờ bạc, bắt đặt cọc, thông tin độc hại hoặc vi phạm chính sách hay không.

THÔNG TIN TIN TUYỂN DỤNG:
- Tiêu đề: ${title}
- Công ty: ${companyName}
- Mức lương: ${salary}
- Nội dung mô tả: ${description.slice(0, 2000)}

YÊU CẦU ĐẦU RA: Trả về duy nhất JSON hợp lệ (không kèm markdown):
{
  "isSafe": true,
  "riskLevel": "safe",
  "score": 95,
  "flags": [],
  "assessment": "Đánh giá chi tiết lý do..."
}
(Trong đó: riskLevel có thể là 'safe' (An toàn), 'warning' (Nghi vấn), hoặc 'danger' (Rủi ro cao/Lừa đảo). Score từ 0 đến 100).
`;

  const raw = await callGemini(prompt, "Bạn là chuyên gia an toàn nội dung. Luôn trả về JSON hợp lệ.");
  const parsed = parseJsonFromLlm(raw);
  if (parsed && typeof parsed.isSafe === "boolean") {
    return parsed;
  }

  // Fallback Rule-based thông minh
  const suspiciousKeywords = [
    "cọc", "đặt cọc", "phí giữ chỗ", "nạp tiền", "hoa hồng ngày",
    "việc nhẹ lương cao", "cờ bạc", "cược", "tiền ảo", "chuyển khoản trước",
    "thu phí hồ sơ", "làm tại nhà 500k", "kiếm tiền online không cần kinh nghiệm"
  ];

  const fullText = `${title} ${description} ${companyName}`.toLowerCase();
  const detectedFlags = suspiciousKeywords.filter((kw) => fullText.includes(kw));

  if (detectedFlags.length > 0) {
    return {
      isSafe: false,
      riskLevel: "danger",
      score: 30,
      flags: detectedFlags,
      assessment: `Phát hiện dấu hiệu rủi ro cao chứa các từ khóa nhạy cảm: ${detectedFlags.join(", ")}.`
    };
  }

  return {
    isSafe: true,
    riskLevel: "safe",
    score: 95,
    flags: [],
    assessment: "Nội dung tin tuyển dụng rõ ràng, phù hợp với tiêu chuẩn thị trường CNTT."
  };
}

// =========================================================================
// TÍNH NĂNG 6: AI MARKET INSIGHTS REPORT (DÀNH CHO ADMIN)
// =========================================================================
async function generateMarketInsights(stats) {
  const prompt = `
Bạn là Chuyên gia Phân tích Dữ liệu Thị trường Việc làm CNTT (IT Labor Market Analyst).
Dựa trên dữ liệu tổng hợp hiện tại của sàn tuyển dụng VN.ITJobs:
- Tổng số việc làm mở: ${stats.totalJobs}
- Tổng số nhà tuyển dụng: ${stats.totalEmployers}
- Top kỹ năng phổ biến trên sàn: ${stats.topSkillsList || "ReactJS, NodeJS, Python, Java, Golang, DevOps"}
- Các thành phố tuyển dụng chính: Hà Nội, TP. Hồ Chí Minh, Đà Nẵng

Hãy đưa ra báo cáo tổng kết xu hướng thị trường CNTT ngắn gọn, chuyên nghiệp và có chiều sâu bằng tiếng Việt.

YÊU CẦU ĐẦU RA: Trả về JSON hợp lệ:
{
  "hotSkills": ["Kỹ năng 1", "Kỹ năng 2", "Kỹ năng 3"],
  "salaryTrends": "Tóm tắt xu hướng mức lương IT năm nay...",
  "hiringDemand": "Đánh giá nhu cầu tuyển dụng theo các mảng (Frontend, Backend, AI/Data, Cloud)...",
  "strategicAdvice": "Khuyến nghị dành cho Quản trị viên và Doanh nghiệp để thu hút nhân tài..."
}
`;

  const raw = await callGemini(prompt, "Bạn là chuyên gia phân tích thị trường IT. Luôn trả về JSON hợp lệ.");
  const parsed = parseJsonFromLlm(raw);
  if (parsed && Array.isArray(parsed.hotSkills)) {
    return parsed;
  }

  return {
    hotSkills: ["ReactJS / Next.js", "NodeJS / NestJS", "Golang", "Cloud (AWS/GCP)", "AI & Data Engineer"],
    salaryTrends: "Mức lương nhân sự IT giữ mức ổn định và cạnh tranh cao; các vị trí Middle - Senior có chuyên môn sâu về Cloud và Microservices có mức lương tăng 15-20%.",
    hiringDemand: "Nhu cầu tuyển dụng mảng Fullstack và Cloud/DevOps chiếm tỷ trọng cao nhất. Các vị trí liên quan đến ứng dụng AI và xử lý dữ liệu lớn đang có xu hướng tăng trưởng vượt bậc.",
    strategicAdvice: "Khuyến khích các nhà tuyển dụng công khai dải lương minh bạch và hỗ trợ chính sách làm việc linh hoạt (Hybrid/Remote) để tiếp cận nguồn nhân lực chất lượng cao trên toàn quốc."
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
Bộ phận Tuyển dụng Nhân tài - ${companyName}`
  };
}

// =========================================================================
// AI Feature 7: Draft Rejection Letter (Thư Từ Chối Lịch Sự & Văn Minh)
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
    console.error("Lỗi AI draftRejectionLetter:", err.message);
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
  matchCvWithJob,
  generateInterviewPrep,
  generateJobDescription,
  screenAndSummarizeCv,
  moderateJobContent,
  generateMarketInsights,
  draftInterviewInvitation,
  draftRejectionLetter,
};
