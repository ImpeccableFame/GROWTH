import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function requireWorkspaceContext() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;

  if (error || !userId) redirect("/login");

  const { data: workspaceId, error: workspaceError } = await supabase.rpc("ensure_workspace");
  if (workspaceError || !workspaceId) redirect("/dashboard?setup=workspace");

  return { supabase, userId, workspaceId };
}

export async function getActiveAnnualPlan(supabase: Awaited<ReturnType<typeof createClient>>, workspaceId: string) {
  return supabase.from("annual_plans").select("id,year,title,theme,vision_statement,starts_on,ends_on,status")
    .eq("workspace_id", workspaceId).eq("status", "active").order("year", { ascending: false }).limit(1).maybeSingle();
}

export function localDateInTimezone(timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function localDateTimeToUtc(date: string, hour: number, timezone: string, minute = 0) {
  const [year, month, day] = date.split("-").map(Number);
  const desiredLocalAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  let instant = desiredLocalAsUtc;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date(instant));
    const part = (type: string) => Number(parts.find((item) => item.type === type)?.value ?? 0);
    const representedLocalAsUtc = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"));
    const correction = representedLocalAsUtc - instant;
    if (correction === 0) break;
    instant = desiredLocalAsUtc - correction;
  }
  return new Date(instant);
}

export function addCalendarDays(date: string, amount: number) {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(Date.UTC(year, month - 1, day + amount));
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, "0")}-${String(value.getUTCDate()).padStart(2, "0")}`;
}

export function greetingInTimezone(timezone: string, now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en", { timeZone: timezone, hour: "2-digit", hourCycle: "h23" }).format(now));
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  if (hour < 22) return "Good evening";
  return "Welcome back";
}

