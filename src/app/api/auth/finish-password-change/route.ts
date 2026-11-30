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

  const safeErrorDetails = (cause: unknown) => {
    if (!cause || typeof cause !== "object") return { name: "Error", message: "Unknown error" };
    const value = cause as { name?: unknown; message?: unknown; code?: unknown; status?: unknown };
    return {
      name: typeof value.name === "string" ? value.name : "Error",
      message: typeof value.message === "string" ? value.message : "Operation failed",
      ...(typeof value.code === "string" ? { code: value.code } : {}),
      ...(typeof value.status === "number" ? { status: value.status } : {}),
    };
  };

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
    const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
      password,
      app_metadata: { ...user.app_metadata, must_change_password: false },
    });
    if (updateError) {
      console.error("[auth/finish-password-change] admin update failed", safeErrorDetails(updateError));
      return reply("Le changement du mot de passe n’a pas pu être finalisé. Réessayez ou reconnectez-vous.", 503);
    }
  } catch (cause) {
    console.error("[auth/finish-password-change] admin update threw", safeErrorDetails(cause));
    return reply("Le changement du mot de passe n’a pas pu être finalisé. Réessayez ou reconnectez-vous.", 503);
  }

  // Updating a password through the Admin API revokes the current session.
  // Sign in again on this cookie-aware server client so the new session is
  // written into this HTTP response for the next middleware request.
  if (!user.email) {
    return reply("L’adresse courriel du compte est manquante. Reconnectez-vous.", 400);
  }
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password,
  });
  if (signInError) {
    console.error("[auth/finish-password-change] fresh sign-in failed", safeErrorDetails(signInError));
    return reply("Le mot de passe a été mis à jour, mais la nouvelle session n’a pas pu être créée. Reconnectez-vous.", 503);
  }

  return NextResponse.json({ ok: true }, {
    headers: { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" },
  });
}
