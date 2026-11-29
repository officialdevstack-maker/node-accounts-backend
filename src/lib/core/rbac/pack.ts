import { definePack } from '../cli/index.js';
import { RbacSyncCommand } from './commands/RbacSyncCommand.js';

export default definePack({
  name: 'rbac',
  description: 'Roles and permissions',
  commands: [RbacSyncCommand],
});
