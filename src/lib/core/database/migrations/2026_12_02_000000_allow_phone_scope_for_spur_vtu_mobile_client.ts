import { OAuthClient } from '../../../../models/OAuthClient.js';
import { Migration } from '../Migration.js';
import type { Schema } from '../Schema.js';

const clientId = 'LrWfttMz5GljhCe-jaAnFdz6';

export default class extends Migration {
  async up(_schema: Schema): Promise<void> {
    const client = await OAuthClient.findByClientId(clientId);
    if (!client || client.allowedScopes.includes('phone')) return;

    await client.update({ allowedScopes: [...client.allowedScopes, 'phone'] });
  }

  async down(_schema: Schema): Promise<void> {
    throw new Error('Cannot safely restore the Spur VTU mobile client scopes from before this migration.');
  }
}
