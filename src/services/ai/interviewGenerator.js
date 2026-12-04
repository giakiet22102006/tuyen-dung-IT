// src/services/ai/interviewGenerator.js
const { callGemini, parseJsonFromLlm } = require("./aiClient");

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
        keyPoints: ["Regularization (L1/L2, Dropout) & Early Stopping", "Stratified K-Fold Cross-Validation", "Xử lý Imbalanced Data (Class Weight, F1/PR-AUC)"],
      },
      {
        type: "technical",
        question: `Khi làm việc với Python cho bài toán ${title}, làm sao tối ưu hiệu năng xử lý dữ liệu lớn thay vì dùng vòng lặp thuần?`,
        suggestedAnswer: "Áp dụng vectorization với NumPy/Pandas, tránh vòng lặp Python thuần, sử dụng batch processing, generator để tiết kiệm RAM và hiểu giới hạn của GIL khi dùng multiprocessing so với multithreading.",
        keyPoints: ["Vectorization (NumPy/Pandas) thay vì Python loop", "Quản lý bộ nhớ với Generator / Chunking", "Python GIL: Multiprocessing cho CPU-bound"],
      },
      {
        type: "technical",
        question: `So sánh quy trình huấn luyện và tinh chỉnh mô hình trên ${skillNames.find((s) => /pytorch|tensorflow/i.test(s)) || "PyTorch/TensorFlow"}: bạn theo dõi những dấu hiệu nào để biết model hội tụ tốt?`,
        suggestedAnswer: "Theo dõi train/validation loss curve, learning rate schedule, gradient clipping/norm, kiểm tra data leakage trước khi split và đánh giá trên tập test độc lập.",
        keyPoints: ["Train vs Validation Loss Curve & Learning Rate", "Chống Data Leakage trong Feature Engineering", "Gradient Clipping & Mixed Precision Training"],
      },
      {
        type: "technical",
        question: `Bạn chọn chỉ số đánh giá (Evaluation Metrics) nào cho bài toán phân loại/dự đoán và khi nào Accuracy gây hiểu nhầm?`,
        suggestedAnswer: "Accuracy dễ gây ảo tưởng khi dữ liệu lệch lớp; cần dùng Precision, Recall, F1-score, ROC-AUC hoặc RMSE/MAE cho bài toán hồi quy gắn với bài toán nghiệp vụ thực tế.",
        keyPoints: ["Precision vs Recall trade-off theo nghiệp vụ", "ROC-AUC & PR-AUC cho dữ liệu lệch", "Error analysis trên các mẫu dự đoán sai"],
      },
      {
        type: "technical",
        question: `Khi đưa mô hình AI/ML lên môi trường Production, bạn giải quyết bài toán latency, versioning model và Data Drift như thế nào?`,
        suggestedAnswer: "Đóng gói serving qua FastAPI/ONNX/Triton, quản lý artifact bằng MLflow/DVC, theo dõi phân phối dữ liệu đầu vào (Data/Concept Drift) và thiết lập pipeline retrain định kỳ.",
        keyPoints: ["Model Serving tối ưu latency (Batching/ONNX)", "Model Registry & Experiment Tracking", "Giám sát Data Drift & Re-training Pipeline"],
      },
    ];
  } else if (/(react|nextjs|vue|angular|frontend|tailwindcss|html|css)/i.test(combined)) {
    techQuestions = [
      {
        type: "technical",
        question: `Trong ${primarySkill}, bạn tối ưu hiệu năng render và tránh re-render không cần thiết cho ứng dụng lớn như thế nào?`,
        suggestedAnswer: "Kiểm soát state scope, dùng memoization đúng chỗ (React.memo, useMemo, useCallback), code-splitting/lazy loading, virtualization cho danh sách dài và đo bằng Profiler.",
        keyPoints: ["State colocation & kiểm soát re-render", "Code-splitting, Lazy loading & Virtualization", "Đo đạc bằng DevTools Profiler & Core Web Vitals (LCP, INP)"],
      },
      {
        type: "technical",
        question: `Bạn quản lý Server State và Client State trong ${secondarySkill} ra sao để tránh prop drilling và race condition khi gọi API?`,
        suggestedAnswer: "Tách biệt server state (caching, invalidation, AbortController hủy request cũ) khỏi UI state, đồng bộ URL params cho filter/pagination.",
        keyPoints: ["Tách Server State vs Client UI State", "Hủy request trùng/cũ (AbortController)", "Caching & Optimistic UI updates"],
      },
      {
        type: "technical",
        question: `Làm thế nào để bảo vệ ứng dụng Frontend trước XSS, CSRF và đảm bảo khả năng truy cập (Accessibility)?`,
        suggestedAnswer: "Escape/sanitize dữ liệu người dùng, tránh dangerouslySetInnerHTML với HTML chưa lọc, dùng HttpOnly cookie + CSRF token, semantic HTML và ARIA/keyboard navigation.",
        keyPoints: ["Chống XSS (Sanitization & CSP)", "Semantic HTML & Keyboard/ARIA Accessibility", "Quản lý Auth Token an toàn (HttpOnly Cookie)"],
      },
      {
        type: "technical",
        question: `So sánh SSR, CSR và SSG/ISR: với trang tuyển dụng có SEO và dữ liệu thay đổi liên tục, bạn chọn chiến lược nào?`,
        suggestedAnswer: "Phân tích TTFB, SEO crawlability, hydration cost và khả năng cache CDN theo từng loại trang (landing tĩnh vs trang tìm kiếm động).",
        keyPoints: ["SEO & Time-to-First-Byte (TTFB)", "Hydration overhead & Caching strategy", "Chọn SSR/ISR/CSR phù hợp từng route"],
      },
      {
        type: "technical",
        question: `Bạn thiết kế bộ Component dùng chung (Design System) và viết test cho UI như thế nào?`,
        suggestedAnswer: "Thiết kế API component linh hoạt (composition, props chuẩn), tách logic khỏi presentational UI, test hành vi người dùng bằng Testing Library/Playwright thay vì test implementation detail.",
        keyPoints: ["Component Composition & Reusability", "Responsive & Cross-browser compatibility", "Test hành vi người dùng (Unit + E2E)"],
      },
    ];
  } else if (/(flutter|react native|ios|swift|android|kotlin|mobile)/i.test(combined)) {
    techQuestions = [
      {
        type: "technical",
        question: `Trong ${primarySkill}, bạn xử lý quản lý bộ nhớ, tránh giật lag (jank) ở 60/120fps khi cuộn danh sách dài như thế nào?`,
        suggestedAnswer: "Dùng lazy list/recycler view, tối ưu kích thước & cache ảnh, đẩy tác vụ nặng ra background thread/isolate và tránh rebuild widget/view toàn màn hình.",
        keyPoints: ["Lazy rendering & Image caching", "Background thread / Isolate cho tác vụ nặng", "Profiling frame drop & memory leak"],
      },
      {
        type: "technical",
        question: `Bạn thiết kế kiến trúc quản lý state và offline-first / đồng bộ mạng chập chờn trên Mobile ra sao?`,
        suggestedAnswer: "Áp dụng Clean Architecture/MVVM, lưu cache local (SQLite/Hive/Room), hàng đợi retry với exponential backoff và xử lý token refresh đồng thời.",
        keyPoints: ["Separation of Concerns (MVVM / Clean Arch)", "Local persistence & Cache invalidation", "Retry & Refresh token thread-safe"],
      },
      {
        type: "technical",
        question: `Làm thế nào để bảo mật dữ liệu nhạy cảm và API trên thiết bị di động (Keychain/Keystore, SSL Pinning)?`,
        suggestedAnswer: "Không hardcode secret trong bundle, lưu token trong Keychain/EncryptedSharedPreferences, cấu hình SSL pinning và obfuscate code khi release.",
        keyPoints: ["Secure Storage (Keychain / Keystore)", "SSL Pinning & chống MITM", "Code obfuscation & bảo vệ API keys"],
      },
      {
        type: "technical",
        question: `Bạn xử lý Deep Linking, Push Notification và vòng đời ứng dụng (Background/Terminated state) như thế nào?`,
        suggestedAnswer: "Định tuyến Universal Links / App Links thống nhất, xử lý notification payload khi app cold-start và dọn dẹp listener/subscription khi rời màn hình.",
        keyPoints: ["App Lifecycle & Cold-start handling", "Universal Links / App Links routing", "Tránh memory leak từ listener/stream"],
      },
      {
        type: "technical",
        question: `Quy trình build, kiểm thử và phát hành phiên bản lên App Store / Google Play (CI/CD) của bạn gồm những bước nào?`,
        suggestedAnswer: "Tự động hóa test/lint, quản lý signing certificate/keystore an toàn, phân tách staging/production flavor và theo dõi crash log (Crashlytics/Sentry).",
        keyPoints: ["Quản lý Signing Keys & Environment Flavors", "Automated UI/Integration Test", "Crash monitoring & Staged rollout"],
      },
    ];
  } else if (/(devops|sre|aws|gcp|azure|docker|kubernetes|k8s|ci\/cd|terraform)/i.test(combined)) {
    techQuestions = [
      {
        type: "technical",
        question: `Khi vận hành dịch vụ trên ${primarySkill}, bạn thiết kế pipeline CI/CD và chiến lược triển khai Zero-Downtime như thế nào?`,
        suggestedAnswer: "Tách build-test-scan-deploy, dùng multi-stage Docker build, rolling update hoặc blue-green/canary kết hợp readiness/liveness probe và rollback tự động.",
        keyPoints: ["Multi-stage Docker & Image security scan", "Rolling / Blue-Green / Canary deployment", "Healthcheck (Liveness/Readiness) & Graceful Shutdown"],
      },
      {
        type: "technical",
        question: `Bạn cấu hình Kubernetes/Container resource limits, autoscaling (HPA) và xử lý sự cố OOMKilled ra sao?`,
        suggestedAnswer: "Đặt requests/limits sát profile thực tế, theo dõi CPU throttling và memory RSS, dùng HPA theo CPU/custom metrics và phân tích log/metrics trước khi pod bị kill.",
        keyPoints: ["Requests vs Limits & QoS Classes", "HPA & PodDisruptionBudget", "Debug OOMKilled & CrashLoopBackOff"],
      },
      {
        type: "technical",
        question: `Bạn thiết kế hệ thống Observability (Logs, Metrics, Traces) và Alerting để giảm nhiễu cảnh báo như thế nào?`,
        suggestedAnswer: "Thu thập structured logs, golden signals (Latency, Traffic, Errors, Saturation), distributed tracing và đặt alert theo SLO/error budget thay vì threshold cảm tính.",
        keyPoints: ["4 Golden Signals & SLO/SLI", "Structured Logging & Distributed Tracing", "Alerting chống fatigue & Runbook xử lý sự cố"],
      },
      {
        type: "technical",
        question: `Nguyên tắc bảo mật hạ tầng (Least Privilege, Secrets Management, Network Isolation) bạn áp dụng trên Cloud là gì?`,
        suggestedAnswer: "Dùng IAM role scoped tối thiểu, quản lý secret qua KMS/Vault/OIDC thay vì plaintext, tách private subnet cho DB và kiểm soát ingress/egress.",
        keyPoints: ["IAM Least Privilege & OIDC", "Secrets Management & Rotation", "VPC Private Subnet & Security Groups"],
      },
      {
        type: "technical",
        question: `Kể lại cách bạn thực hiện Infrastructure as Code (IaC) và quản lý state an toàn cho nhiều môi trường (dev/staging/prod).`,
        suggestedAnswer: "Tách module tái sử dụng, lưu remote state có locking, review plan trên PR trước khi apply và tránh drift giữa cấu hình tay với code.",
        keyPoints: ["Remote State & State Locking", "Modular IaC & Plan review trên PR", "Phát hiện & xử lý Configuration Drift"],
      },
    ];
  } else {
    // Backend / Fullstack / General Software Engineering (thích ứng theo primarySkill & secondarySkill)
    techQuestions = [
      {
        type: "technical",
        question: `Với vị trí ${title} (cấp bậc ${level}), bạn thiết kế cấu trúc module và xử lý đồng thời (concurrency) trong ${primarySkill} như thế nào để đảm bảo hiệu năng?`,
        suggestedAnswer: `Trình bày cách phân tách tầng Controller/Service/Repository, quản lý connection pool, xử lý bất đồng bộ hoặc worker pool phù hợp với ${primarySkill} và profiling bottleneck.`,
        keyPoints: [`Kiến trúc phân lớp & Clean Code trong ${primarySkill}`, "Quản lý Concurrency & Connection Pooling", "Đo đạc Profiling & xử lý Bottleneck"],
      },
      {
        type: "technical",
        question: `Khi truy vấn dữ liệu ở tải cao với ${secondarySkill} và Database, bạn tối ưu Index, tránh N+1 query và áp dụng Caching ra sao?`,
        suggestedAnswer: "Phân tích Execution Plan (EXPLAIN), đánh compound index đúng thứ tự selectivity, giải quyết N+1 bằng batching/aggregation và dùng Cache-Aside (Redis) kèm chiến lược invalidation.",
        keyPoints: ["Compound Index & Query Execution Plan", "Khử N+1 Query & Pagination tối ưu", "Caching Strategy & Cache Invalidation"],
      },
      {
        type: "technical",
        question: `Làm thế nào để đảm bảo bảo mật API (Authentication, Authorization, chống Injection, Rate Limiting) cho hệ thống thực tế?`,
        suggestedAnswer: "Validate input bằng schema (Zod/Joi), dùng parameterized query, phân quyền RBAC/ownership check ở từng endpoint, bảo vệ CSRF/CORS và giới hạn tần suất (Rate Limiting).",
        keyPoints: ["Input Validation & Chống Injection", "RBAC & Ownership Authorization Check", "Rate Limiting, CSRF & Security Headers"],
      },
      {
        type: "technical",
        question: `Khi hệ thống gọi dịch vụ bên thứ ba (như AI API, Payment, Mail) bị chậm hoặc timeout, bạn thiết kế cơ chế chịu lỗi (Resilience) thế nào?`,
        suggestedAnswer: "Đặt timeout chặt chẽ, retry có exponential backoff + jitter cho lỗi tạm thời, circuit breaker và fallback an toàn để không làm treo toàn bộ request thread.",
        keyPoints: ["Strict Timeout & AbortSignal", "Retry with Exponential Backoff & Jitter", "Circuit Breaker & Graceful Degradation"],
      },
      {
        type: "technical",
        question: `Bạn xây dựng chiến lược kiểm thử (Unit Test, Integration Test) và CI/CD cho ${primarySkill} như thế nào trước khi đưa lên Production?`,
        suggestedAnswer: "Áp dụng Test Pyramid: unit test cho business logic, integration test cho API/DB (in-memory hoặc container), mock hợp lý các external API và chặn merge nếu test fail.",
        keyPoints: ["Test Pyramid (Unit vs Integration)", "Cô lập External Dependencies khi test", "Automated Quality Gate trong CI/CD"],
      },
    ];
  }

  const behavioralQuestions = [
    {
      type: "behavioral",
      question: `Hãy kể về một sự cố kỹ thuật hoặc bug khó nhất bạn từng xử lý liên quan đến ${primarySkill}. Bạn đã khoanh vùng nguyên nhân gốc (root cause) ra sao?`,
      suggestedAnswer: "Trình bày theo mô hình STAR (Situation - Task - Action - Result): cách bạn tái hiện lỗi, đọc log/metrics, loại trừ giả thuyết, sửa triệt để và thêm test/alert để không tái diễn.",
      keyPoints: ["Quy trình tái hiện & khoanh vùng root cause", "Sử dụng log/metrics/debugger thay vì đoán mò", "Biện pháp phòng ngừa tái diễn sau sự cố"],
    },
    {
      type: "behavioral",
      question: `Khi phải lựa chọn giữa giải pháp code nhanh để kịp deadline và giải pháp kiến trúc chuẩn nhưng tốn thời gian hơn ở vị trí ${title}, bạn trao đổi và quyết định như thế nào?`,
      suggestedAnswer: "Phân tích trade-off rõ ràng (blast radius, nợ kỹ thuật, chi phí bảo trì), đề xuất phương án cân bằng (MVP an toàn + ticket refactor có thời hạn) và thống nhất minh bạch với Tech Lead/PM.",
      keyPoints: ["Đánh giá Trade-off & Technical Debt", "Giao tiếp minh bạch với Team/Product", "Kế hoạch kiểm soát rủi ro khi giao hàng nhanh"],
    },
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

module.exports = {
  buildDomainInterviewFallback,
  generateInterviewPrep,
};
