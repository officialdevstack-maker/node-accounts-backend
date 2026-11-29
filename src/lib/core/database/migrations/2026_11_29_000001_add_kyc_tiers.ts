import { DB } from '../../query/index.js';
import { Migration } from '../Migration.js';
import type { Schema } from '../Schema.js';

export default class extends Migration {
  async up(schema: Schema): Promise<void> {
    await schema.table('kyc_profiles', (t) => {
      t.integer('level').default(0);
      t.integer('submitted_tier').default(1);
      t.string('tier2_id_type', 30).nullable();
      t.string('tier2_id_masked', 32).nullable();
      t.string('tier2_id_hash', 64).nullable();
      t.string('document_ref', 255).nullable();
      t.string('selfie_ref', 255).nullable();
      t.string('address', 255).nullable();
      t.string('state', 60).nullable();
      t.string('address_proof_ref', 255).nullable();
      t.string('address_proof_type', 30).nullable();
      t.index('tier2_id_hash');
    });

    await DB.table('kyc_profiles').where('status', 'verified').update({ level: 1 });
  }

  async down(schema: Schema): Promise<void> {
    await schema.dropIndex('kyc_profiles', 'kyc_profiles_tier2_id_hash_index');
    for (const column of [
      'address_proof_type', 'address_proof_ref', 'state', 'address',
      'selfie_ref', 'document_ref', 'tier2_id_hash', 'tier2_id_masked', 'tier2_id_type',
      'submitted_tier', 'level',
    ]) {
      await schema.dropColumn('kyc_profiles', column);
    }
  }
}
