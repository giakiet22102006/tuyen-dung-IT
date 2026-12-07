const sharp = require("sharp");
const path = require("path");

const svg = `
<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#000055" />
      <stop offset="50%" stop-color="#000071" />
      <stop offset="100%" stop-color="#0A2668" />
    </linearGradient>
    <linearGradient id="logoGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#00A6FF" />
      <stop offset="100%" stop-color="#4F46E5" />
    </linearGradient>
    <linearGradient id="accent" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#38BDF8" />
      <stop offset="100%" stop-color="#9FDB7C" />
    </linearGradient>
  </defs>

  <!-- Background -->
  <rect width="1200" height="630" fill="url(#bg)" />

  <!-- Grid decoration lines -->
  <circle cx="1050" cy="150" r="300" fill="#0088FF" opacity="0.08" />
  <circle cx="150" cy="500" r="250" fill="#9FDB7C" opacity="0.05" />

  <!-- Badge -->
  <rect x="100" y="76" width="380" height="46" rx="23" fill="#ffffff" fill-opacity="0.12" stroke="#38BDF8" stroke-width="2" />
  <text x="128" y="106" font-family="Segoe UI, Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#9FDB7C">NỀN TẢNG TUYỂN DỤNG IT 2026</text>

  <!-- Brand Mark (Option A: V + Terminal Cursor) -->
  <g transform="translate(100, 152) scale(1.5)">
    <rect width="64" height="64" rx="16" fill="url(#logoGrad)" />
    <path d="M15 19 L32 47 L49 19" fill="none" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" />
    <rect x="38" y="49" width="12" height="5" rx="2.5" fill="#7DF9FF" />
  </g>

  <!-- Brand Title -->
  <text x="220" y="228" font-family="Segoe UI, Arial, Helvetica, sans-serif" font-size="84" font-weight="900" fill="#FFFFFF" letter-spacing="-1">VN.<tspan fill="#38BDF8">IT</tspan>Jobs</text>
  
  <!-- Subtitle -->
  <text x="100" y="320" font-family="Segoe UI, Arial, Helvetica, sans-serif" font-size="34" font-weight="700" fill="url(#accent)">Việc làm Developer &amp; Nhân tài Công nghệ hàng đầu Việt Nam</text>

  <!-- Description -->
  <text x="100" y="388" font-family="Segoe UI, Arial, Helvetica, sans-serif" font-size="22" font-weight="400" fill="#DEDEDE">Kết nối kỹ sư phần mềm với các công ty công nghệ tại Việt Nam.</text>
  <text x="100" y="424" font-family="Segoe UI, Arial, Helvetica, sans-serif" font-size="22" font-weight="400" fill="#DEDEDE">So khớp hồ sơ thông minh bằng AI, tra cứu lương chuẩn xác và bảo mật tuyệt đối.</text>

  <!-- Features pills -->
  <rect x="100" y="490" width="280" height="56" rx="12" fill="#ffffff" fill-opacity="0.1" stroke="#ffffff" stroke-opacity="0.2" />
  <text x="130" y="525" font-family="Segoe UI, Arial, Helvetica, sans-serif" font-size="19" font-weight="600" fill="#FFFFFF">AI Resume Matching</text>

  <rect x="410" y="490" width="260" height="56" rx="12" fill="#ffffff" fill-opacity="0.1" stroke="#ffffff" stroke-opacity="0.2" />
  <text x="444" y="525" font-family="Segoe UI, Arial, Helvetica, sans-serif" font-size="19" font-weight="600" fill="#FFFFFF">Tra Cứu Lương IT</text>

  <rect x="700" y="490" width="290" height="56" rx="12" fill="#ffffff" fill-opacity="0.1" stroke="#ffffff" stroke-opacity="0.2" />
  <text x="734" y="525" font-family="Segoe UI, Arial, Helvetica, sans-serif" font-size="19" font-weight="600" fill="#FFFFFF">1.200+ Doanh Nghiệp</text>
</svg>
`;

async function main() {
  const dest = path.join(__dirname, "../../public/assets/images/og-image.png");
  await sharp(Buffer.from(svg)).png().toFile(dest);
  console.log("Successfully generated:", dest);
}

main().catch(console.error);
