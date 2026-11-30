import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) throw new Error("Local Supabase URL or secret key is missing.");

const supabase = createClient(url, secret, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});

const adminEmail = "elzinawael@gmail.com";
const adminPassword = "E2E-Admin-" + randomBytes(18).toString("base64url");

const { data: authData, error: authError } = await supabase.auth.admin.createUser({
  email: adminEmail,
  password: adminPassword,
  email_confirm: true,
  user_metadata: { first_name: "ConduiPRO", last_name: "Test Admin", account_type: "school" },
});
if (authError || !authData.user) throw authError ?? new Error("Could not create local admin user.");

const userId = authData.user.id;
const { error: profileError } = await supabase.from("profiles").insert({
  id: userId,
  first_name: "ConduiPRO",
  last_name: "Test Admin",
  email: adminEmail,
  account_type: "school",
});
if (profileError) throw profileError;

const { error: platformAdminError } = await supabase.from("platform_admins").insert({
  user_id: userId,
  granted_by: userId,
});
if (platformAdminError) throw platformAdminError;

// A second tenant with a real student row proves that an owner cannot read
// student data belonging to another school through the authenticated Data API.
const { data: phaseOne, error: phaseError } = await supabase.from("curriculum_phases")
  .select("id")
  .is("school_id", null)
  .eq("phase_number", 1)
  .eq("is_active", true)
  .single();
if (phaseError || !phaseOne) throw phaseError ?? new Error("Global phase 1 is missing.");

const { data: isolationSchool, error: schoolError } = await supabase.from("schools").insert({
  name: "E2E Tenant Isolation Fixture",
  school_code: "CP-ISOLATE",
  status: "active",
  email: "fixture-isolation@example.test",
}).select("id").single();
if (schoolError || !isolationSchool) throw schoolError ?? new Error("Could not create isolation school.");

const { error: isolationStudentError } = await supabase.from("students").insert({
  school_id: isolationSchool.id,
  contract_number: "OTHER-0001",
  first_name: "Secret",
  last_name: "Tenant",
  status: "active",
  current_phase_id: phaseOne.id,
});
if (isolationStudentError) throw isolationStudentError;

console.log("::add-mask::" + adminPassword);
appendFileSync(process.env.GITHUB_ENV, [
  "ADMIN_TEST_EMAIL=" + adminEmail,
  "ADMIN_TEST_PASSWORD=" + adminPassword,
  "",
].join("\n"));

console.log("Created one local platform-admin account and one isolated tenant fixture.");
