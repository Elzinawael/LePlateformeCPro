function isPathWithin(pathname, root) {
  return pathname === root || pathname.startsWith(root + "/");
}

export function getPortalAccessRedirect(pathname, permissions) {
  const {
    accountType,
    isPlatformAdmin = false,
    hasActiveOwnerMembership = false,
    schoolStatus = null,
    hasStudentProfile = false,
  } = permissions;

  if (isPathWithin(pathname, "/admin")) {
    if (isPlatformAdmin) return null;
    return accountType === "student" ? "/student" : "/school";
  }

  if (isPathWithin(pathname, "/school")) {
    if (accountType !== "school") return "/student";
    if (!hasActiveOwnerMembership) return "/login?error=school-access";
    if (schoolStatus !== "active") return "/login?error=school-suspended";
    return null;
  }

  if (isPathWithin(pathname, "/student")) {
    if (accountType !== "student") return "/admin";
    if (!hasStudentProfile) return "/login?error=student-access";
    if (schoolStatus !== "active") return "/login?error=school-suspended";
    return null;
  }

  return null;
}
