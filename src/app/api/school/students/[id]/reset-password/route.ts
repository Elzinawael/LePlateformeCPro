import { NextRequest, NextResponse } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/request-origin.mjs";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { makeTemporaryPassword } from "@/lib/auth/temporary-password.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(message: string, status: number, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ message, ...extra }, {
    status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  // The browser UI sends same-origin requests. Reject missing or foreign Origin headers.
  if (!isSameOriginRequest({
    origin: request.headers.get("origin"),
    requestOrigin: request.nextUrl.origin,
    fetchSite: request.headers.get("sec-fetch-site"),
  })) {
    return reply("Requête refusée.", 403);
  }

  const { id: studentId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(studentId)) {
    return reply("Dossier élève introuvable.", 404);
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return reply("Session expirée. Reconnectez-vous.", 401);

  const { data: profile, error: profileError } = await supabase.from("profiles")
    .select("account_type").eq("id", user.id).maybeSingle();
  if (profileError || profile?.account_type !== "school") {
    return reply("Accès réservé au propriétaire de l'école.", 403);
  }

  const { data: membership, error: membershipError } = await supabase.from("school_members")
    .select("school_id,role")
    .eq("user_id", user.id)
    .eq("status", "active")
    .eq("role", "owner")
    .maybeSingle();
  if (membershipError || !membership) {
    return reply("Vous n'avez pas les droits nécessaires pour gérer cet élève.", 403);
  }

  const { data: school, error: schoolError } = await supabase.from("schools")
    .select("id,school_code,status")
    .eq("id", membership.school_id)
    .maybeSingle();
  if (schoolError || !school || school.status !== "active") {
    return reply("L'école est introuvable ou suspendue.", 403);
  }

  const { data: student, error: studentError } = await supabase.from("students")
    .select("id,user_id,school_id,contract_number,first_name,last_name,status")
    .eq("id", studentId)
    .eq("school_id", membership.school_id)
    .maybeSingle();
  if (studentError || !student) return reply("Dossier élève introuvable dans votre école.", 404);
  if (student.status !== "active") return reply("Le compte d'un élève inactif ne peut pas être réinitialisé.", 409);
  if (!student.user_id) return reply("Aucun compte de connexion n'est associé à ce dossier.", 409);

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    return reply("Le service de gestion des comptes n'est pas configuré.", 503);
  }

  const { data: authResult, error: authUserError } = await admin.auth.admin.getUserById(student.user_id);
  const studentAuthUser = authResult?.user;
  if (authUserError || !studentAuthUser) {
    return reply("Le compte de connexion associé à cet élève est introuvable.", 409);
  }

  const currentMetadata = studentAuthUser.app_metadata ?? {};
  // If existing claims are present, make sure they don't point to another tenant or user.
  if (
    (currentMetadata.account_type && currentMetadata.account_type !== "student")
    || (currentMetadata.school_id && currentMetadata.school_id !== school.id)
    || (currentMetadata.student_id && currentMetadata.student_id !== student.id)
  ) {
    return reply("Le compte Auth ne correspond pas au dossier de cet élève. Contactez l'administrateur.", 409);
  }

  const temporaryPassword = makeTemporaryPassword();
  const { data: updatedAuth, error: updateError } = await admin.auth.admin.updateUserById(
    student.user_id,
    {
      password: temporaryPassword,
      app_metadata: {
        ...currentMetadata,
        account_type: "student",
        school_id: school.id,
        student_id: student.id,
        school_code: school.school_code,
        must_change_password: true,
      },
    },
  );
  if (updateError || !updatedAuth.user) {
    return reply("La réinitialisation du mot de passe a échoué. Réessayez.", 503);
  }

  // Audit metadata only: never persist the temporary password or other credentials.
  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: school.id,
    actor_id: user.id,
    action: "student.password_reset",
    entity_type: "student",
    entity_id: student.id,
    details: {
      method: "temporary_password",
      must_change_password: true,
    },
  });

  return reply("Un nouveau mot de passe temporaire a été généré. L'élève devra le changer à sa prochaine connexion.", 200, {
    student: {
      id: student.id,
      firstName: student.first_name,
      lastName: student.last_name,
      contractNumber: student.contract_number,
    },
    credentials: {
      schoolCode: school.school_code,
      contractNumber: student.contract_number,
      password: temporaryPassword,
    },
    auditLogged: !auditError,
  });
}
