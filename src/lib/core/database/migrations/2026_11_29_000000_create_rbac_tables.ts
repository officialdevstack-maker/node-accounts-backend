import { Migration } from '../Migration.js';
import type { Schema } from '../Schema.js';

export default class extends Migration {
  async up(schema: Schema): Promise<void> {
    await schema.create('roles', (t) => {
      t.unsignedId();
      t.string('name', 50).unique();
      t.string('label', 100);
      t.string('description', 255).nullable();
      t.boolean('is_system').default(false);
      t.boolean('is_default').default(false);
      t.timestamps();
    });

    await schema.create('permissions', (t) => {
      t.unsignedId();
      t.string('name', 100).unique();
      t.string('service', 50).index();
      t.string('description', 255).nullable();
      t.timestamps();
    });

    await schema.create('permission_role', (t) => {
      t.unsignedId();
      t.foreignUnsignedId('role_id').constrained('roles').cascadeOnDelete();
      t.foreignUnsignedId('permission_id').constrained('permissions').cascadeOnDelete();
      t.unique(['role_id', 'permission_id']);
    });

    await schema.create('role_user', (t) => {
      t.unsignedId();
      t.foreignUnsignedId('role_id').constrained('roles').cascadeOnDelete();
      t.foreignUnsignedId('user_id').constrained('users').cascadeOnDelete();
      t.unique(['role_id', 'user_id']);
    });
  }

  async down(schema: Schema): Promise<void> {
    await schema.dropIfExists('role_user');
    await schema.dropIfExists('permission_role');
    await schema.dropIfExists('permissions');
    await schema.dropIfExists('roles');
  }
}
