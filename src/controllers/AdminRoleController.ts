import { Controller, type HttpRequest } from '../lib/core/controller/index.js';
import { rolesOf } from '../lib/rbac/access.js';
import { createRole, deleteRole, listPermissions, listRoles, setUserRoles, updateRole } from '../lib/rbac/manage.js';
import { Activity } from '../models/Activity.js';
import { User } from '../models/User.js';

const NAME_RULE = `regex:${String.raw`/^[a-z][a-z0-9_-]{1,49}$/`}`;

class AdminRoleController extends Controller {
  async index() {
    return this.ok({ roles: await listRoles() });
  }

  async permissions() {
    return this.ok({ permissions: await listPermissions() });
  }

  async store(req: HttpRequest) {
    const data = await this.validate<{
      name: string;
      label: string;
      description?: string | null;
      is_default?: unknown;
      permissions?: string[];
    }>(req, {
      name: ['required', 'string', NAME_RULE, 'unique:roles,name'],
      label: 'required|string|max:100',
      description: 'sometimes|nullable|string|max:255',
      is_default: 'sometimes|boolean',
      permissions: 'sometimes|array',
      'permissions.*': 'string',
    });

    const id = await createRole({
      name: data.name,
      label: data.label,
      description: data.description ?? null,
      isDefault: req.boolean('is_default'),
      permissions: data.permissions ?? [],
    });
    return this.created({ id }, 'Role created.');
  }

  async update(req: HttpRequest) {
    const id = Number(req.route('id'));
    const data = await this.validate<{
      label?: string;
      description?: string | null;
      is_default?: unknown;
      permissions?: string[];
    }>(req, {
      label: 'sometimes|string|max:100',
      description: 'sometimes|nullable|string|max:255',
      is_default: 'sometimes|boolean',
      permissions: 'sometimes|array',
      'permissions.*': 'string',
    });

    await updateRole(id, {
      label: data.label,
      description: data.description,
      isDefault: data.is_default === undefined ? undefined : req.boolean('is_default'),
      permissions: data.permissions,
    });
    return this.ok(undefined, 'Role updated.');
  }

  async destroy(req: HttpRequest) {
    await deleteRole(Number(req.route('id')));
    return this.ok(undefined, 'Role deleted.');
  }

  async assignRoles(req: HttpRequest) {
    const user = await User.findOrFail(Number(req.route('id')));
    const data = await this.validate<{ roles?: string[] }>(req, {
      roles: 'sometimes|array',
      'roles.*': 'string',
    });
    this.abortIf(data.roles === undefined, 422, 'Validation failed.', { roles: ['The roles field is required.'] });

    const before = await rolesOf(user.id);
    const after = await setUserRoles(user.id, data.roles ?? []);

    await Activity.record(
      user.id,
      'roles_changed_by_admin',
      { ip: req.ip(), userAgent: req.userAgent() },
      { adminEmail: req.header('x-admin-email') ?? 'internal-admin', before, after },
    );
    return this.ok({ roles: after }, 'Roles updated.');
  }
}

export const adminRoleController = new AdminRoleController();
