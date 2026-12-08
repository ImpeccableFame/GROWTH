import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const emailOtpTypes = ["signup", "invite", "magiclink", "recovery", "email_change", "email"] as const;

function safeNextPath(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/dashboard";
  return value;
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const tokenHash = url.searchParams.get("token_hash");
  const rawType = url.searchParams.get("type");
  const type = emailOtpTypes.find((candidate) => candidate === rawType);
  const nextPath = safeNextPath(url.searchParams.get("next"));
  const destination = new URL(nextPath, url.origin);

  if (!tokenHash || !type) {
    return NextResponse.redirect(new URL("/login?error=link-invalid", url.origin));
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) return NextResponse.redirect(new URL("/login?error=link-invalid", url.origin));
    return NextResponse.redirect(destination);
  } catch {
    return NextResponse.redirect(new URL("/login?error=setup", url.origin));
  }
}
