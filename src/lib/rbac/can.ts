export interface RoleAccess {
  roles: string[];
  permissions: string[];
}

/** superadmin passes everything; "pay.*" grants "pay.refund". */
export function can(access: RoleAccess, permission: string): boolean {
  if (access.roles.includes('superadmin')) return true;
  if (access.permissions.includes(permission)) return true;

  const service = permission.split('.')[0];
  return service !== undefined && access.permissions.includes(`${service}.*`);
}
