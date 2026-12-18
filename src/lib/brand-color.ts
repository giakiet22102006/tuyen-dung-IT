/**
 * Deterministic Kinetic Tri-Tone color helpers for company monograms and skill pills.
 * All text/background pairs satisfy WCAG AA (>= 5.5:1) on light surfaces and >= 8:1 on dark stage.
 */

export interface CompanyMonogramTone {
  name: "emerald" | "sky" | "coral" | "cobalt" | "amber";
  bg: string;
  text: string;
  border: string;
  className: string;
}

const COMPANY_MONOGRAM_PALETTE: ReadonlyArray<CompanyMonogramTone> = [
  {
    name: "emerald",
    bg: "bg-[#ECFDF5]",
    text: "text-[#065F46]",
    border: "border-[#A7F3D0]",
    className: "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]",
  },
  {
    name: "sky",
    bg: "bg-[#E0F2FE]",
    text: "text-[#075985]",
    border: "border-[#BAE6FD]",
    className: "bg-[#E0F2FE] text-[#075985] border-[#BAE6FD]",
  },
  {
    name: "coral",
    bg: "bg-[#FFF7ED]",
    text: "text-[#9A3412]",
    border: "border-[#FED7AA]",
    className: "bg-[#FFF7ED] text-[#9A3412] border-[#FED7AA]",
  },
  {
    name: "cobalt",
    bg: "bg-[#EFF6FF]",
    text: "text-[#1E40AF]",
    border: "border-[#BFDBFE]",
    className: "bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]",
  },
  {
    name: "amber",
    bg: "bg-[#FFFBEB]",
    text: "text-[#92400E]",
    border: "border-[#FDE68A]",
    className: "bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]",
  },
];

/** FNV-1a 32-bit hash for stable, zero-dependency palette selection across SSR and client. */
function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function getCompanyMonogramTone(seed: string): CompanyMonogramTone {
  const normalized = seed.trim().toLowerCase() || "vnitjobs";
  const index = hashSeed(normalized) % COMPANY_MONOGRAM_PALETTE.length;
  return COMPANY_MONOGRAM_PALETTE[index]!;
}

export type SkillToneFamily = "sky" | "emerald" | "coral" | "amber";

export interface SkillCategoryTone {
  family: SkillToneFamily;
  dotDark: string;
  dotLight: string;
  textDark: string;
  textLight: string;
  hoverDark: string;
  hoverLight: string;
}

const SKILL_TONES: Record<SkillToneFamily, SkillCategoryTone> = {
  sky: {
    family: "sky",
    dotDark: "bg-[#38BDF8]",
    dotLight: "bg-[#0284C7]",
    textDark: "text-[#38BDF8]",
    textLight: "text-[#075985]",
    hoverDark: "hover:border-[#38BDF8]/50 hover:text-[#38BDF8]",
    hoverLight: "hover:border-[#0284C7] hover:text-[#075985]",
  },
  emerald: {
    family: "emerald",
    dotDark: "bg-[#34D399]",
    dotLight: "bg-[#059669]",
    textDark: "text-[#34D399]",
    textLight: "text-[#065F46]",
    hoverDark: "hover:border-[#34D399]/50 hover:text-[#34D399]",
    hoverLight: "hover:border-[#059669] hover:text-[#065F46]",
  },
  coral: {
    family: "coral",
    dotDark: "bg-[#FB923C]",
    dotLight: "bg-[#EA580C]",
    textDark: "text-[#FB923C]",
    textLight: "text-[#9A3412]",
    hoverDark: "hover:border-[#FB923C]/50 hover:text-[#FB923C]",
    hoverLight: "hover:border-[#EA580C] hover:text-[#9A3412]",
  },
  amber: {
    family: "amber",
    dotDark: "bg-[#FBBF24]",
    dotLight: "bg-[#D97706]",
    textDark: "text-[#FBBF24]",
    textLight: "text-[#92400E]",
    hoverDark: "hover:border-[#FBBF24]/50 hover:text-[#FBBF24]",
    hoverLight: "hover:border-[#D97706] hover:text-[#92400E]",
  },
};

const FRONTEND_MOBILE_RE =
  /\b(frontend|front-end|mobile|ui|ux|typescript|javascript|ts|js|next\.?js|nextjs|react|react native|vue|nuxt|angular|svelte|flutter|dart|swift|ios|android|kotlin|tailwind|css|html|graphql|redux|vite|webpack)\b/i;

const CLOUD_DEVOPS_RE =
  /\b(cloud|cloud_devops|devops|infra|infrastructure|aws|gcp|azure|docker|kubernetes|k8s|terraform|ci\/cd|cicd|github actions|gitlab|linux|nginx|sre|ansible|helm|prometheus|grafana|jenkins|vercel)\b/i;

const AI_DATA_RE =
  /\b(ai|ai_data|data|ml|machine learning|deep learning|python|pytorch|tensorflow|llm|nlp|rag|langchain|kafka|spark|airflow|dbt|hadoop|snowflake|bigquery|analytics|data engineering|computer vision)\b/i;

const BACKEND_DB_RE =
  /\b(backend|back-end|database|db|go|golang|postgresql|postgres|pg|redis|java|spring|rust|node|node\.?js|nodejs|nestjs|express|dotnet|\.net|c#|csharp|php|laravel|ruby|rails|mysql|mariadb|mongodb|grpc|sql|elasticsearch|rabbitmq|microservices|c\+\+)\b/i;

/**
 * Classifies a skill category or display name into one of 4 consistent Tri-Tone
 * ecosystem colors: Frontend/Mobile (Sky), Backend/DB (Emerald), Cloud/DevOps (Coral), AI/Data (Amber).
 */
export function getSkillCategoryTone(
  categoryOrName: string,
  skillName?: string,
): SkillCategoryTone {
  const nameToken = (skillName ?? "").trim();
  const primaryToken = categoryOrName.trim();

  // Check specific skill name first when category is generic (e.g. "language" / "framework").
  const orderedTokens = nameToken ? [nameToken, primaryToken] : [primaryToken];

  for (const token of orderedTokens) {
    if (!token) continue;
    if (CLOUD_DEVOPS_RE.test(token)) return SKILL_TONES.coral;
    if (AI_DATA_RE.test(token)) return SKILL_TONES.amber;
    if (FRONTEND_MOBILE_RE.test(token)) return SKILL_TONES.sky;
    if (BACKEND_DB_RE.test(token)) return SKILL_TONES.emerald;
  }

  return SKILL_TONES.emerald;
}
