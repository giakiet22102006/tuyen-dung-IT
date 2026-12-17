import { NextResponse } from "next/server";
import { buildSitemapIndexXml, SITEMAP_RESPONSE_HEADERS } from "@/features/seo/sitemaps";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const xml = await buildSitemapIndexXml();
  return new NextResponse(xml, {
    status: 200,
    headers: SITEMAP_RESPONSE_HEADERS,
  });
}
