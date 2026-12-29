import { NextResponse } from "next/server";
import { classifyAdminAccess, isPublicDashboardEnabled } from "@/lib/adminAccess";
import { getDashboardSummary, publicDashboardSummary } from "@/lib/dashboardStore";
import { isCanonicalDataOrigin } from "@/lib/evaluation/origins";
import { getCurrentEvaluationUser } from "@/lib/evaluation/server";
import { isDatabaseNotConfiguredError, isDatabaseMigrationMissingError } from "@/lib/persistence";
import { PLATFORM_CONFIG } from "@/lib/constants";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const publicDashboard = isPublicDashboardEnabled();
    if (!publicDashboard) {
      const access = classifyAdminAccess(await getCurrentEvaluationUser());
      if (access === "unauthenticated") {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      if (access === "forbidden") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }
    const searchParams = new URL(request.url).searchParams;
    const requested = searchParams.get("origin") ?? "real_user";
    if (!isCanonicalDataOrigin(requested)) {
      return NextResponse.json({ error: "Unsupported dataOrigin" }, { status: 400 });
    }
    const platform = searchParams.get("platform") || undefined;
    const promptVersion = searchParams.get("promptVersion") || undefined;
    const trigger = searchParams.get("trigger") || undefined;
    const from = searchParams.get("from") || undefined;
    const to = searchParams.get("to") || undefined;
    if ((from && !to) || (!from && to)) {
      return NextResponse.json({ error: "from 和 to 必须同时提供" }, { status: 400 });
    }
    if (from && to) {
      if (
        !/^\d{4}-\d{2}-\d{2}T/.test(from) ||
        !/^\d{4}-\d{2}-\d{2}T/.test(to) ||
        !Number.isFinite(Date.parse(from)) ||
        !Number.isFinite(Date.parse(to))
      ) {
        return NextResponse.json({ error: "时间参数必须是 RFC 3339 格式" }, { status: 400 });
      }
      if (Date.parse(from) >= Date.parse(to)) {
        return NextResponse.json({ error: "from 必须早于 to" }, { status: 400 });
      }
    }
    if (platform && !Object.hasOwn(PLATFORM_CONFIG, platform)) {
      return NextResponse.json({ error: "Unsupported platform" }, { status: 400 });
    }
    if (promptVersion && promptVersion.length > 100) {
      return NextResponse.json({ error: "Unsupported promptVersion" }, { status: 400 });
    }
    if (
      trigger &&
      ![
        "adoption",
        "explicit_batch_reject",
        "sampled_before_regenerate",
        "low_satisfaction",
      ].includes(trigger)
    ) {
      return NextResponse.json({ error: "Unsupported feedback trigger" }, { status: 400 });
    }
    const summary = await getDashboardSummary(requested, { platform, promptVersion, trigger, from, to });
    return NextResponse.json(publicDashboard ? publicDashboardSummary(summary) : summary);
  } catch (error) {
    if (isDatabaseNotConfiguredError(error) || isDatabaseMigrationMissingError(error)) {
      return NextResponse.json(
        { ok: false, error: "数据库未配置", message: "数据库尚未准备好，请联系维护者。" },
        { status: 503 },
      );
    }
    throw error;
  }
}
