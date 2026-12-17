import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "@/db/schema";
import { skills, type SkillCategory } from "@/db/schema";

type SeedDb = PostgresJsDatabase<typeof schema>;

export interface SeedSkillInput {
  id: string;
  name: string;
  canonicalSlug: string;
  category: SkillCategory;
  aliases: string[];
  isFeaturedSeo: boolean;
}

const skillId = (n: number): string =>
  `00000000-0000-4000-8000-${String(100000 + n).padStart(12, "0")}`;

export const SEED_SKILLS: readonly SeedSkillInput[] = [
  // Languages
  {
    id: skillId(1),
    name: "TypeScript",
    canonicalSlug: "typescript",
    category: "language",
    aliases: ["ts", "type script"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(2),
    name: "JavaScript",
    canonicalSlug: "javascript",
    category: "language",
    aliases: ["js", "ecmascript", "es6"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(3),
    name: "Go",
    canonicalSlug: "go",
    category: "language",
    aliases: ["golang", "go lang"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(4),
    name: "Rust",
    canonicalSlug: "rust",
    category: "language",
    aliases: ["rust-lang", "rustlang"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(5),
    name: "Java",
    canonicalSlug: "java",
    category: "language",
    aliases: ["jdk", "jvm", "java se"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(6),
    name: "Python",
    canonicalSlug: "python",
    category: "language",
    aliases: ["py", "python3"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(7),
    name: "C#",
    canonicalSlug: "csharp",
    category: "language",
    aliases: ["c#", "c-sharp", "c sharp"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(8),
    name: "PHP",
    canonicalSlug: "php",
    category: "language",
    aliases: ["php8", "php 8"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(9),
    name: "C++",
    canonicalSlug: "cpp",
    category: "language",
    aliases: ["c++", "cplusplus"],
    isFeaturedSeo: false,
  },
  {
    id: skillId(10),
    name: "SQL",
    canonicalSlug: "sql",
    category: "language",
    aliases: ["structured query language", "plsql", "tsql"],
    isFeaturedSeo: false,
  },

  // Frameworks
  {
    id: skillId(11),
    name: "React",
    canonicalSlug: "react",
    category: "framework",
    aliases: ["reactjs", "react.js"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(12),
    name: "Next.js",
    canonicalSlug: "nextjs",
    category: "framework",
    aliases: ["next.js", "next"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(13),
    name: "Node.js",
    canonicalSlug: "nodejs",
    category: "framework",
    aliases: ["node.js", "node"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(14),
    name: "NestJS",
    canonicalSlug: "nestjs",
    category: "framework",
    aliases: ["nest.js", "nest"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(15),
    name: "Vue.js",
    canonicalSlug: "vuejs",
    category: "framework",
    aliases: ["vue", "vue.js", "vue3"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(16),
    name: "Angular",
    canonicalSlug: "angular",
    category: "framework",
    aliases: ["angularjs", "ng"],
    isFeaturedSeo: false,
  },
  {
    id: skillId(17),
    name: "Spring Boot",
    canonicalSlug: "spring-boot",
    category: "framework",
    aliases: ["spring", "springboot", "java spring"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(18),
    name: ".NET Core",
    canonicalSlug: "dotnet-core",
    category: "framework",
    aliases: ["dotnet", ".net", "asp.net core"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(19),
    name: "FastAPI",
    canonicalSlug: "fastapi",
    category: "framework",
    aliases: ["fast-api", "python fastapi"],
    isFeaturedSeo: false,
  },
  {
    id: skillId(20),
    name: "Laravel",
    canonicalSlug: "laravel",
    category: "framework",
    aliases: ["php laravel"],
    isFeaturedSeo: false,
  },

  // Databases
  {
    id: skillId(21),
    name: "PostgreSQL",
    canonicalSlug: "postgresql",
    category: "database",
    aliases: ["postgres", "psql", "pg"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(22),
    name: "Redis",
    canonicalSlug: "redis",
    category: "database",
    aliases: ["redis cache", "upstash"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(23),
    name: "MySQL",
    canonicalSlug: "mysql",
    category: "database",
    aliases: ["mariadb"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(24),
    name: "MongoDB",
    canonicalSlug: "mongodb",
    category: "database",
    aliases: ["mongo"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(25),
    name: "Elasticsearch",
    canonicalSlug: "elasticsearch",
    category: "database",
    aliases: ["elastic", "opensearch"],
    isFeaturedSeo: false,
  },
  {
    id: skillId(26),
    name: "Apache Kafka",
    canonicalSlug: "kafka",
    category: "database",
    aliases: ["apache kafka", "event streaming"],
    isFeaturedSeo: true,
  },

  // Cloud & DevOps
  {
    id: skillId(27),
    name: "Docker",
    canonicalSlug: "docker",
    category: "cloud_devops",
    aliases: ["containers", "dockerfile"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(28),
    name: "Kubernetes",
    canonicalSlug: "kubernetes",
    category: "cloud_devops",
    aliases: ["k8s", "eks", "gke"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(29),
    name: "AWS",
    canonicalSlug: "aws",
    category: "cloud_devops",
    aliases: ["amazon web services", "ec2", "s3", "lambda"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(30),
    name: "Google Cloud",
    canonicalSlug: "gcp",
    category: "cloud_devops",
    aliases: ["google cloud platform", "cloud run"],
    isFeaturedSeo: false,
  },
  {
    id: skillId(31),
    name: "Terraform",
    canonicalSlug: "terraform",
    category: "cloud_devops",
    aliases: ["iac", "infrastructure as code"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(32),
    name: "CI/CD",
    canonicalSlug: "ci-cd",
    category: "cloud_devops",
    aliases: ["github actions", "gitlab ci", "jenkins"],
    isFeaturedSeo: false,
  },
  {
    id: skillId(33),
    name: "Linux",
    canonicalSlug: "linux",
    category: "cloud_devops",
    aliases: ["ubuntu", "bash", "shell"],
    isFeaturedSeo: false,
  },

  // Mobile
  {
    id: skillId(34),
    name: "Flutter",
    canonicalSlug: "flutter",
    category: "mobile",
    aliases: ["dart", "flutter mobile"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(35),
    name: "React Native",
    canonicalSlug: "react-native",
    category: "mobile",
    aliases: ["rn", "expo"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(36),
    name: "Swift",
    canonicalSlug: "swift",
    category: "mobile",
    aliases: ["ios", "swiftui"],
    isFeaturedSeo: false,
  },
  {
    id: skillId(37),
    name: "Kotlin",
    canonicalSlug: "kotlin",
    category: "mobile",
    aliases: ["android", "jetpack compose"],
    isFeaturedSeo: false,
  },

  // AI & Data
  {
    id: skillId(38),
    name: "AI/LLM",
    canonicalSlug: "ai-llm",
    category: "ai_data",
    aliases: ["llm", "genai", "generative ai", "rag", "openai"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(39),
    name: "PyTorch",
    canonicalSlug: "pytorch",
    category: "ai_data",
    aliases: ["torch", "deep learning"],
    isFeaturedSeo: false,
  },
  {
    id: skillId(40),
    name: "Data Engineering",
    canonicalSlug: "data-engineering",
    category: "ai_data",
    aliases: ["spark", "airflow", "dbt", "etl"],
    isFeaturedSeo: false,
  },

  // QA
  {
    id: skillId(41),
    name: "Playwright",
    canonicalSlug: "playwright",
    category: "qa",
    aliases: ["e2e testing", "playwright test"],
    isFeaturedSeo: true,
  },
  {
    id: skillId(42),
    name: "Automation Testing",
    canonicalSlug: "automation-testing",
    category: "qa",
    aliases: ["selenium", "cypress", "qa automation"],
    isFeaturedSeo: false,
  },

  // Architecture
  {
    id: skillId(43),
    name: "Microservices",
    canonicalSlug: "microservices",
    category: "architecture",
    aliases: ["distributed systems", "system design"],
    isFeaturedSeo: false,
  },
  {
    id: skillId(44),
    name: "GraphQL",
    canonicalSlug: "graphql",
    category: "architecture",
    aliases: ["apollo", "gql"],
    isFeaturedSeo: false,
  },
];

export const SKILL_ID_BY_SLUG: Readonly<Record<string, string>> = Object.fromEntries(
  SEED_SKILLS.map((skill) => [skill.canonicalSlug, skill.id])
);

export async function seedSkills(db: SeedDb): Promise<number> {
  await db
    .insert(skills)
    .values(SEED_SKILLS.map((skill) => ({ ...skill })))
    .onConflictDoNothing();

  return SEED_SKILLS.length;
}
