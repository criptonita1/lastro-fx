import { NextRequest } from "next/server";
import { refreshDepth } from "@/lib/live";

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("codes") || "BRL,EUR,MXN";
  const codes = raw
    .split(",")
    .map((code) => code.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 4);
  const result = await refreshDepth(codes);
  return Response.json(result, {
    headers: { "cache-control": "public, max-age=60" },
  });
}
