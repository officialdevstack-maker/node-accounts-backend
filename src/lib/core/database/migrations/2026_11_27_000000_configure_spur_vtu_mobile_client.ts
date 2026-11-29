import { OAuthClient } from '../../../../models/OAuthClient.js';
import { Migration } from '../Migration.js';
import type { Schema } from '../Schema.js';

const clientId = 'LrWfttMz5GljhCe-jaAnFdz6';
const clientSettings = {
  secretHash: null,
  name: 'Spur VTU Mobile',
  type: 'third_party' as const,
  redirectUris: ['vtuapp://redirect'],
  postLogoutRedirectUris: [],
  allowedScopes: ['openid', 'profile', 'email', 'phone', 'offline_access'],
  backchannelLogoutUri: null,
  clientCredentialsEnabled: false,
  isActive: true,
};

export default class extends Migration {
  async up(_schema: Schema): Promise<void> {
    const client = await OAuthClient.findByClientId(clientId);

    if (client) {
      await client.update(clientSettings);
      return;
    }

    await OAuthClient.create({ clientId, ...clientSettings });
  }

  async down(_schema: Schema): Promise<void> {
    throw new Error('Cannot safely restore the Spur VTU mobile client settings from before this migration.');
  }
}
