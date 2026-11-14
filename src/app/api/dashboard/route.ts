import { NextResponse } from "next/server";
import { api, authenticated } from "@/lib/api";
import { dashboardStats } from "@/lib/invoices";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return api(async () => {
    await authenticated(request);
    return NextResponse.json(await dashboardStats());
  });
}
