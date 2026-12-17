import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(
    {
      status: "ok",
      version: "2.0.0-m1",
    },
    { status: 200 }
  );
}
