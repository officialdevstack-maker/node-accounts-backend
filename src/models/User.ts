import bcrypt from 'bcryptjs';
import { config } from '../lib/core/config/index.js';
import { Model, type Cast } from '../lib/core/model/index.js';

export type AccountType = 'user' | 'business' | 'developer';

export class User extends Model {
  static table = 'users';
  static fillable = ['username', 'fullname', 'email', 'password', 'phone', 'accountType'];
  static hidden = ['password'];
  static appends = ['avatarUrl'];
  static columns = { isVerified: 'isVerified' };
  static casts: Record<string, Cast> = {
    id: 'int',
    isVerified: 'boolean',
    isAdmin: 'boolean',
    suspendedAt: 'date',
  };

  declare id: number;
  declare username: string | null;
  declare fullname: string;
  declare email: string;
  declare password: string;
  declare phone: string | null;
  declare avatar: string | null;
  declare avatarUrl: string | null;
  declare isVerified: boolean;
  declare isAdmin: boolean;
  declare suspendedAt: Date | null;
  declare accountType: AccountType;
  declare createdAt: Date;
  declare updatedAt: Date;

  getAvatarUrlAttribute(): string | null {
    return this.avatar ? `/api/auth/avatars/${this.avatar}` : null;
  }

  protected async saving(): Promise<void> {
    if (this.isDirty('password')) this.password = await bcrypt.hash(this.password, config('auth.bcryptRounds'));
  }

  static findByEmail(email: string) {
    return User.where('email', email).first();
  }

  static findByEmailWithPassword(email: string) {
    return User.query().withHidden().where('email', email).first();
  }
}
