import { env } from '../core/config/index.js';
import { DB } from '../core/query/index.js';
import { User } from '../../models/User.js';
import { allPermissions, ROLES } from './catalog.js';
import { attachRole, replaceRolePermissions } from './manage.js';

export async function syncRbac(options: { resetRoles?: boolean } = {}): Promise<string[]> {
  const log: string[] = [];
  const now = new Date();

  for (const perm of allPermissions()) {
    await DB.table('permissions').upsert(
      { name: perm.name, service: perm.service, description: perm.description, created_at: now, updated_at: now },
      ['name'],
      ['service', 'description', 'updated_at'],
    );
  }
  const permRows = await DB.table('permissions').select('id', 'name').get();
  const permId = new Map(permRows.map((row) => [String(row.name), Number(row.id)] as [string, number]));
  log.push(`permissions: ${permId.size} in catalogue`);

  for (const [name, def] of Object.entries(ROLES)) {
    const wanted = def.permissions === '*'
      ? [...permId.values()]
      : def.permissions.map((key) => permId.get(key)).filter((id): id is number => id !== undefined);

    const existing = await DB.table('roles').where('name', name).first();
    const values = { label: def.label, description: def.description, is_system: def.isSystem, is_default: def.isDefault, updated_at: now };

    if (!existing) {
      const createdId = await DB.table('roles').insertGetId({ name, ...values, created_at: now });
      await replaceRolePermissions(Number(createdId), wanted);
      log.push(`role ${name}: created`);
    } else if (options.resetRoles) {
      await DB.table('roles').where('id', existing.id).update(values);
      await replaceRolePermissions(Number(existing.id), wanted);
      log.push(`role ${name}: reset`);
    }
  }

  const defaults = await DB.table('roles').where('is_default', true).select('id').get();
  for (const role of defaults) {
    const missing = await DB.select(
      'select u.id as id from users u where not exists (select 1 from role_user ru where ru.user_id = u.id and ru.role_id = ?)',
      [Number(role.id)],
    );
    for (const row of missing) await attachRole(Number(row.id), Number(role.id));
    log.push(`default role backfill: ${missing.length} account(s)`);
  }

  const admin = await DB.table('roles').where('name', 'admin').first();
  if (admin) {
    const legacy = await DB.table('users').where('is_admin', true).select('id').get();
    for (const row of legacy) await attachRole(Number(row.id), Number(admin.id));
    log.push(`legacy is_admin -> admin role: ${legacy.length} account(s)`);
  }

  const rootEmail = env.string('ADMIN_ROOT_EMAIL').toLowerCase();
  if (rootEmail) {
    const root = await User.findByEmail(rootEmail);
    const superadmin = await DB.table('roles').where('name', 'superadmin').first();
    if (root && superadmin) {
      await attachRole(root.id, Number(superadmin.id));
      log.push(`superadmin: ${rootEmail}`);
    } else {
      log.push(`superadmin: no account found for ADMIN_ROOT_EMAIL (${rootEmail})`);
    }
  }

  return log;
}
