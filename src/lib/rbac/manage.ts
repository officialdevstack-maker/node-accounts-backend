import { DB } from '../core/query/index.js';
import HttpError from '../error.js';
import { forgetAccess, rolesOf } from './access.js';

const marks = (count: number): string => Array(count).fill('?').join(',');

async function findRole(id: number) {
  const role = await DB.table('roles').where('id', id).first();
  if (!role) throw HttpError.notFound('Role not found.');
  return role;
}

async function userIdsWithRole(roleId: number): Promise<number[]> {
  const rows = await DB.table('role_user').where('role_id', roleId).select('user_id').get();
  return rows.map((row) => Number(row.user_id));
}

async function permissionIds(names: string[]): Promise<number[]> {
  const unique = [...new Set(names)];
  if (!unique.length) return [];

  const rows = await DB.select(`select id, name from permissions where name in (${marks(unique.length)})`, unique);
  const found = new Set(rows.map((row) => String(row.name)));
  const unknown = unique.filter((name) => !found.has(name));
  if (unknown.length) {
    throw HttpError.unprocessable('Validation failed.', { permissions: [`Unknown permission: ${unknown.join(', ')}`] });
  }
  return rows.map((row) => Number(row.id));
}

export async function replaceRolePermissions(roleId: number, ids: number[]): Promise<void> {
  await DB.table('permission_role').where('role_id', roleId).delete();
  for (const permissionId of ids) {
    await DB.table('permission_role').insert({ role_id: roleId, permission_id: permissionId });
  }
}

export async function attachRole(userId: number, roleId: number): Promise<void> {
  const exists = await DB.table('role_user').where('user_id', userId).where('role_id', roleId).exists();
  if (!exists) await DB.table('role_user').insert({ role_id: roleId, user_id: userId });
}

export async function listRoles() {
  const [roles, counts, links] = await Promise.all([
    DB.table('roles').orderByDesc('is_system').orderBy('name').get(),
    DB.select('select role_id, count(*) as c from role_user group by role_id'),
    DB.table('permission_role as pr')
      .join('permissions as p', 'p.id', 'pr.permission_id')
      .select('pr.role_id as role_id', 'p.name as name')
      .get(),
  ]);

  const userCount = new Map(counts.map((row) => [Number(row.role_id), Number(row.c)] as [number, number]));
  const perms = new Map<number, string[]>();
  for (const link of links) {
    const id = Number(link.role_id);
    perms.set(id, [...(perms.get(id) ?? []), String(link.name)]);
  }

  return roles.map((role) => ({
    id: Number(role.id),
    name: String(role.name),
    label: String(role.label),
    description: role.description ?? null,
    isSystem: Boolean(role.is_system),
    isDefault: Boolean(role.is_default),
    users: userCount.get(Number(role.id)) ?? 0,
    permissions: (perms.get(Number(role.id)) ?? []).sort(),
  }));
}

export async function listPermissions(): Promise<Record<string, Array<{ name: string; description: string | null }>>> {
  const rows = await DB.table('permissions').orderBy('service').orderBy('name').get();
  const grouped: Record<string, Array<{ name: string; description: string | null }>> = {};
  for (const row of rows) {
    (grouped[String(row.service)] ??= []).push({ name: String(row.name), description: row.description ?? null });
  }
  return grouped;
}

export async function createRole(input: {
  name: string;
  label: string;
  description: string | null;
  isDefault: boolean;
  permissions: string[];
}): Promise<number> {
  const ids = await permissionIds(input.permissions);
  const now = new Date();

  const id = await DB.table('roles').insertGetId({
    name: input.name,
    label: input.label,
    description: input.description,
    is_system: false,
    is_default: input.isDefault,
    created_at: now,
    updated_at: now,
  });
  await replaceRolePermissions(Number(id), ids);
  return Number(id);
}

export async function updateRole(
  id: number,
  input: { label?: string | undefined; description?: string | null | undefined; isDefault?: boolean | undefined; permissions?: string[] | undefined },
): Promise<void> {
  await findRole(id);
  const ids = input.permissions ? await permissionIds(input.permissions) : null;

  const changes: Record<string, unknown> = { updated_at: new Date() };
  if (input.label !== undefined) changes.label = input.label;
  if (input.description !== undefined) changes.description = input.description;
  if (input.isDefault !== undefined) changes.is_default = input.isDefault;

  await DB.transaction(async () => {
    await DB.table('roles').where('id', id).update(changes);
    if (ids) await replaceRolePermissions(id, ids);
  });

  if (ids) await forgetAccess(...(await userIdsWithRole(id)));
}

export async function deleteRole(id: number): Promise<void> {
  const role = await findRole(id);
  if (Boolean(role.is_system)) throw HttpError.unprocessable('System roles cannot be deleted.');

  const userIds = await userIdsWithRole(id);
  await DB.transaction(async () => {
    await DB.table('permission_role').where('role_id', id).delete();
    await DB.table('role_user').where('role_id', id).delete();
    await DB.table('roles').where('id', id).delete();
  });
  await forgetAccess(...userIds);
}

export async function setUserRoles(userId: number, names: string[]): Promise<string[]> {
  const unique = [...new Set(names)];
  const roles = unique.length
    ? await DB.select(`select id, name from roles where name in (${marks(unique.length)})`, unique)
    : [];

  const found = new Set(roles.map((role) => String(role.name)));
  const unknown = unique.filter((name) => !found.has(name));
  if (unknown.length) {
    throw HttpError.unprocessable('Validation failed.', { roles: [`Unknown role: ${unknown.join(', ')}`] });
  }

  const current = await rolesOf(userId);
  if (current.includes('superadmin') && !unique.includes('superadmin')) {
    const others = await DB.table('role_user as ru')
      .join('roles as r', 'r.id', 'ru.role_id')
      .where('r.name', 'superadmin')
      .where('ru.user_id', '!=', userId)
      .count();
    if (others === 0) {
      throw HttpError.unprocessable('Validation failed.', { roles: ['You cannot remove the last super admin.'] });
    }
  }

  await DB.transaction(async () => {
    await DB.table('role_user').where('user_id', userId).delete();
    for (const role of roles) {
      await DB.table('role_user').insert({ role_id: Number(role.id), user_id: userId });
    }
  });

  await forgetAccess(userId);
  return unique.sort();
}

export async function assignDefaultRoles(userId: number): Promise<void> {
  const defaults = await DB.table('roles').where('is_default', true).select('id').get();
  for (const role of defaults) await attachRole(userId, Number(role.id));
  await forgetAccess(userId);
}
