import { NextResponse } from "next/server";
import {
  getAgentSkillByName,
  PUBLIC_AGENT_CACHE_HEADERS,
} from "@/features/agent-readiness/catalog";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ skillName: string }> }
) {
  const { skillName } = await context.params;
  const skill = getAgentSkillByName(skillName);

  if (!skill) {
    return NextResponse.json(
      { error: `Unknown agent skill: ${skillName}` },
      { status: 404 }
    );
  }

  return new NextResponse(skill.markdown, {
    status: 200,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      ...PUBLIC_AGENT_CACHE_HEADERS,
    },
  });
}
