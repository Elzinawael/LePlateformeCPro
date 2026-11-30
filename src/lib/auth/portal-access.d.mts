export type PortalAccountType = "school" | "student" | string;
export interface PortalAccessPermissions {
  accountType: PortalAccountType;
  isPlatformAdmin?: boolean;
  hasActiveOwnerMembership?: boolean;
  schoolStatus?: string | null;
  hasStudentProfile?: boolean;
}
export function getPortalAccessRedirect(
  pathname: string,
  permissions: PortalAccessPermissions
): string | null;
