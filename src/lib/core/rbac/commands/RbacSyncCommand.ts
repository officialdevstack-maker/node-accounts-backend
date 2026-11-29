import { Command } from '../../cli/index.js';
import { syncRbac } from '../../../rbac/sync.js';

export class RbacSyncCommand extends Command {
  readonly signature = 'rbac:sync {--reset-roles : Reset built-in roles to the catalogue defaults}';
  readonly description = 'Sync permissions and built-in roles, then backfill default and admin roles';

  async handle(): Promise<number> {
    const log = await syncRbac({ resetRoles: this.flag('reset-roles') });
    for (const line of log) this.info(line);
    return 0;
  }
}
