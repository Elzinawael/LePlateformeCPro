"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { validateTheorySessionInput } from "@/lib/workflows/validation.mjs";

export async function createTheorySession(formData:FormData):Promise<void> {
  const supabase=await createSupabaseServerClient();
  const {data:{user},error:authError}=await supabase.auth.getUser();
  if(authError||!user) redirect("/login");

  const {data:profile,error:profileError}=await supabase.from("profiles")
    .select("account_type").eq("id",user.id).maybeSingle();
  if(profileError||profile?.account_type!=="school") redirect("/login?error=school-access");

  const {data:membership,error:membershipError}=await supabase.from("school_members")
    .select("school_id,role").eq("user_id",user.id).eq("status","active").eq("role","owner").maybeSingle();
  if(membershipError||!membership) redirect("/login?error=school-access");
  if(membership.role!=="owner") redirect("/school/courses?notice=forbidden");

  const moduleId=String(formData.get("module_id")??"").trim();
  const title=String(formData.get("title")??"").trim();
  const startRaw=String(formData.get("start_at")??"").trim();
  const endRaw=String(formData.get("end_at")??"").trim();
  const location=String(formData.get("location")??"").trim();
  const capacity=Number(formData.get("capacity"));
  const timezoneOffset=Number(formData.get("timezone_offset"));

  const validation=validateTheorySessionInput({
    moduleId,title,location,capacity,startRaw,endRaw,timezoneOffset
  });
  if(!validation.ok) redirect("/school/courses?notice="+validation.reason);
  const {startAt,endAt}=validation;

  const {data:module,error:moduleError}=await supabase
    .from("curriculum_modules")
    .select("id,name,module_number,is_active,phase:curriculum_phases!inner(id,phase_number,school_id,is_active)")
    .eq("id",moduleId)
    .maybeSingle();

  if(moduleError||!module||!module.is_active) redirect("/school/courses?notice=module-invalid");
  const phase=Array.isArray(module.phase)?module.phase[0]:module.phase;
  if(!phase||!phase.is_active||(phase.school_id!==null&&phase.school_id!==membership.school_id)) {
    redirect("/school/courses?notice=module-invalid");
  }

  const sessionTitle=title||"Module "+module.module_number+" · "+module.name;
  const {error:insertError}=await supabase.from("theory_courses").insert({
    school_id:membership.school_id,
    module_id:module.id,
    title:sessionTitle,
    start_at:startAt,
    end_at:endAt,
    capacity,
    location:location||null,
    status:"scheduled",
    created_by:user.id
  });

  if(insertError) redirect("/school/courses?notice=course-error");
  revalidatePath("/school/courses");
  revalidatePath("/school");
  redirect("/school/courses?notice=created");
}
