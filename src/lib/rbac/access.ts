import { Cache } from '../core/cache/index.js';
import { DB } from '../core/query/index.js';
import type { RoleAccess } from './can.js';

export type { RoleAccess } from './can.js';
export { can } from './can.js';

const TTL_SECONDS = 30;
const cacheKey = (userId: number): string => `rbac:user:${userId}`;

export async function rolesOf(userId: number): Promise<string[]> {
  const rows = await DB.table('role_user as ru')
    .join('roles as r', 'r.id', 'ru.role_id')
    .where('ru.user_id', userId)
    .select('r.name as name')
    .get();
  return rows.map((row) => String(row.name)).sort();
}

export async function accessFor(userId: number): Promise<RoleAccess> {
  const cached = await Cache.get<RoleAccess>(cacheKey(userId));
  if (cached) return cached;

  const [roles, rows] = await Promise.all([
    rolesOf(userId),
    DB.table('role_user as ru')
      .join('permission_role as pr', 'pr.role_id', 'ru.role_id')
      .join('permissions as p', 'p.id', 'pr.permission_id')
      .where('ru.user_id', userId)
      .select('p.name as name')
      .get(),
  ]);

  const access: RoleAccess = {
    roles,
    permissions: [...new Set(rows.map((row) => String(row.name)))].sort(),
  };
  await Cache.put(cacheKey(userId), access, TTL_SECONDS);
  return access;
}

export async function forgetAccess(...userIds: number[]): Promise<void> {
  if (userIds.length) await Cache.forget(...userIds.map((id) => cacheKey(id)));
}
