import { NextRequest, NextResponse } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/request-origin.mjs";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(message: string, status: number) {
  return NextResponse.json({ message }, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" },
  });
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest({
    origin: request.headers.get("origin"),
    requestOrigin: request.nextUrl.origin,
    fetchSite: request.headers.get("sec-fetch-site"),
  })) {
    return reply("Requête refusée.", 403);
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return reply("Session expirée.", 401);

  if (user.app_metadata?.must_change_password !== true) {
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return reply("Requête invalide.", 400);
  }
  const password = body && typeof body === "object" && "password" in body
    ? (body as { password?: unknown }).password
    : null;
  if (typeof password !== "string" || password.length < 10 || password.length > 128) {
    return reply("Le nouveau mot de passe doit contenir entre 10 et 128 caractères.", 400);
  }

  try {
    const admin = createSupabaseAdminClient();
    const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
      password,
      app_metadata: { ...user.app_metadata, must_change_password: false },
    });
    if (updateError) throw updateError;

    const { error: refreshError } = await supabase.auth.refreshSession();
    if (refreshError) throw refreshError;

    return NextResponse.json({ ok: true }, {
      headers: { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" },
    });
  } catch {
    return reply("Le changement du mot de passe n’a pas pu être finalisé. Réessayez ou reconnectez-vous.", 503);
  }
}
