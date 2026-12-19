import { DB, type Row } from '../lib/core/query/index.js';
import { describeDevice } from '../lib/auth/device.js';

const TABLE = 'account_activities';

export type ActivityEvent =
  | 'login'
  | 'login_failed'
  | 'logout'
  | 'logout_all'
  | 'password_changed'
  | 'password_reset'
  | 'email_verified'
  | 'device_revoked'
  | 'profile_updated'
  | 'avatar_updated'
  | 'avatar_removed'
  | 'data_exported'
  | 'kyc_submitted'
  | 'kyc_verified'
  | 'kyc_rejected'
  | 'kyc_document_viewed_by_admin'
  | 'app_connected'
  | 'app_revoked'
  | 'user_suspended'
  | 'user_unsuspended'
  | 'user_verified_by_admin'
  | 'user_created_by_admin'
  | 'sessions_revoked_by_admin'
  | 'roles_changed_by_admin';

export interface ActivityContext {
  ip?: string | undefined;
  userAgent?: string | undefined;
}

const hydrate = (row: Row) => ({
  id: Number(row.id),
  event: String(row.event),
  ipAddress: row.ip_address ?? null,
  deviceName: row.device_name ?? null,
  meta: typeof row.meta === 'string' ? JSON.parse(row.meta) : (row.meta ?? null),
  createdAt: row.created_at,
});

export const Activity = {
  /** Has this user logged in before, and did any of those logins use this device label? */
  async loginHistory(userId: number, deviceName: string): Promise<{ any: boolean; sameDevice: boolean }> {
    const base = () => DB.table(TABLE).where('user_id', userId).where('event', 'login');
    const any = await base().exists();
    return { any, sameDevice: any ? await base().where('device_name', deviceName).exists() : false };
  },

  async loginRiskContext(userId: number, ipAddress: string | null, deviceName: string | null) {
    const now = Date.now();
    const since90Days = new Date(now - 90 * 24 * 60 * 60 * 1000);
    const since15Minutes = new Date(now - 15 * 60 * 1000);
    const historyQuery = DB.table(TABLE)
      .where('user_id', userId)
      .where('event', 'login')
      .where('created_at', '>=', since90Days)
      .orderByDesc('created_at')
      .limit(100)
      .get(['ip_address', 'device_name']);
    const failedQuery = DB.table(TABLE)
      .where('user_id', userId)
      .where('event', 'login_failed')
      .where('created_at', '>=', since15Minutes)
      .count();
    const sharedIpQuery = ipAddress
      ? DB.table(TABLE)
          .where('event', 'login')
          .where('ip_address', ipAddress)
          .where('created_at', '>=', since90Days)
          .where('user_id', '<>', userId)
          .distinct()
          .pluck('user_id')
      : Promise.resolve([]);
    const sharedDeviceQuery =
      deviceName && deviceName !== 'Unknown device'
        ? DB.table(TABLE)
            .where('event', 'login')
            .where('device_name', deviceName)
            .where('created_at', '>=', since90Days)
            .where('user_id', '<>', userId)
            .distinct()
            .pluck('user_id')
        : Promise.resolve([]);

    const [history, recentFailedAttempts, sharedIpUsers, sharedDeviceUsers] = await Promise.all([
      historyQuery,
      failedQuery,
      sharedIpQuery,
      sharedDeviceQuery,
    ]);

    return {
      history: history.map((row) => ({
        ipAddress: typeof row.ip_address === 'string' ? row.ip_address : null,
        deviceName: typeof row.device_name === 'string' ? row.device_name : null,
      })),
      recentFailedAttempts,
      sharedIpAccounts: sharedIpUsers.length,
      sharedDeviceAccounts: sharedDeviceUsers.length,
    };
  },

  async record(
    userId: number,
    event: ActivityEvent,
    context: ActivityContext = {},
    meta?: Record<string, unknown>,
  ): Promise<void> {
    try {
      const userAgent = context.userAgent?.slice(0, 255);
      await DB.table(TABLE).insert({
        user_id: userId,
        event,
        ip_address: context.ip ?? null,
        user_agent: userAgent ?? null,
        device_name: describeDevice(userAgent),
        meta: meta ?? null,
        created_at: new Date(),
      });
    } catch (error) {
      console.error('[activity] could not record', event, error);
    }
  },

  hasSeenDevice(userId: number, userAgent: string): Promise<boolean> {
    return DB.table(TABLE)
      .where('user_id', userId)
      .where('event', 'login')
      .where('user_agent', userAgent.slice(0, 255))
      .exists();
  },

  async forUser(userId: number, page: number, perPage: number) {
    const result = await DB.table(TABLE)
      .where('user_id', userId)
      .orderByDesc('id')
      .paginate(perPage, page);
    return { ...result, data: result.data.map(hydrate) };
  },

  async recentLoginsForUser(userId: number, limit = 20) {
    const rows = await DB.table(TABLE)
      .where('user_id', userId)
      .where('event', 'login')
      .orderByDesc('id')
      .limit(limit)
      .get();
    return rows.map(hydrate);
  },

  async exportFor(userId: number, limit = 1000) {
    const rows = await DB.table(TABLE)
      .where('user_id', userId)
      .orderByDesc('id')
      .limit(limit)
      .get();
    return rows.map(hydrate);
  },

  /** Latest events across all users, with the owning user's name and email. */
  async recent(limit = 10) {
    const rows = await DB.table(`${TABLE} as a`)
      .join('users as u', 'u.id', 'a.user_id')
      .orderByDesc('a.id')
      .limit(limit)
      .select(
        'a.id as id',
        'a.event as event',
        'a.ip_address as ip_address',
        'a.device_name as device_name',
        'a.meta as meta',
        'a.created_at as created_at',
        'u.id as user_id',
        'u.fullname as fullname',
        'u.email as email',
      )
      .get();

    return rows.map((row) => ({
      ...hydrate(row),
      user: {
        id: Number(row.user_id),
        fullname: String(row.fullname),
        email: String(row.email),
      },
    }));
  },
};
