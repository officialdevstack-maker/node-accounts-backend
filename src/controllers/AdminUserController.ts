import type { Response } from 'express';
import { Controller, type HttpRequest } from '../lib/core/controller/index.js';
import { notifyBackchannelLogoutAfterResponse } from '../lib/oidc/response-logout.js';
import { AccessToken } from '../models/AccessToken.js';
import { Activity, type ActivityEvent } from '../models/Activity.js';
import { OAuthCode } from '../models/OAuthCode.js';
import { OAuthGrant } from '../models/OAuthGrant.js';
import { OAuthRefreshToken } from '../models/OAuthRefreshToken.js';
import { KycProfile } from '../models/KycProfile.js';
import { User } from '../models/User.js';
import { Mail, WelcomeMail } from '../lib/core/mail/index.js';
import type { AdminCreateUserRequest } from '../requests/AdminCreateUserRequest.js';
import { accessFor } from '../lib/rbac/access.js';
import { assignDefaultRoles } from '../lib/rbac/manage.js';

const escapeLike = (value: string): string => value.replace(/[!%_]/g, '!$&');

class AdminUserController extends Controller {
  async index(req: HttpRequest) {
    const { page, perPage } = this.pageParams(req);
    const search = String(req.query('search') ?? '').trim();
    const query = User.query().orderByDesc('id');

    if (search) {
      query.where((g) =>
        g.whereRaw("email like ? escape '!'", [`%${escapeLike(search)}%`])
          .orWhereRaw("fullname like ? escape '!'", [`%${escapeLike(search)}%`]),
      );
    }
    if (req.query('status') === 'suspended') query.whereNotNull('suspended_at');

    return this.paginated(await query.paginate(perPage, page));
  }

  async show(req: HttpRequest) {
    const user = await this.target(req);
    const [devices, activity, connectedApps, recentLogins, kyc, access] = await Promise.all([
      AccessToken.forUser(user.id),
      Activity.forUser(user.id, 1, 20),
      OAuthGrant.forUserWithClients(user.id),
      Activity.recentLoginsForUser(user.id),
      KycProfile.query().withHidden().where('user_id', user.id).first(),
      accessFor(user.id),
    ]);
    const bvnHash = kyc ? String(kyc.getHidden('bvnHash')) : null;
    const duplicateCount = bvnHash
      ? await KycProfile.where('bvn_hash', bvnHash).where('user_id', '!=', user.id).count()
      : 0;
    return this.ok({
      user,
      kyc: kyc
        ? {
            status: kyc.status,
            bvnMasked: kyc.bvnMasked,
            fullName: kyc.fullName,
            dateOfBirth: kyc.dateOfBirth.toISOString().slice(0, 10),
            phone: kyc.phone,
            rejectionReason: kyc.rejectionReason,
            submittedAt: kyc.submittedAt.toISOString(),
            reviewedAt: kyc.reviewedAt?.toISOString() ?? null,
            reviewedBy: kyc.reviewedBy,
            duplicateCount,
          }
        : null,
      devices: devices.map((d) => d.toDevice(null)),
      activity: activity.data,
      connectedApps,
      recentLogins,
      roles: access.roles,
      permissions: access.permissions,
    });
  }

  async store(req: AdminCreateUserRequest) {
    const admin = this.actor(req);
    const data = req.validated<{
      fullname: string;
      email: string;
      phone?: string;
      password: string;
      account_type: 'user' | 'business' | 'developer';
    }>();

    const user = await User.create({
      fullname: data.fullname,
      email: data.email,
      phone: data.phone || null,
      password: data.password,
      accountType: data.account_type,
    });

    if (req.boolean('is_verified')) {
      user.isVerified = true;
      await user.save();
    }
    await user.refresh();
    await assignDefaultRoles(user.id);

    await this.audit(req, admin, user, 'user_created_by_admin');
    if (req.boolean('send_welcome')) Mail.to(user.email).queue(new WelcomeMail(user));

    return this.created(user, 'User created.');
  }

  async suspend(req: HttpRequest, res: Response) {
    const admin = this.actor(req);
    const user = await this.target(req);
    this.abortIf(admin.id !== null && user.id === admin.id, 422, 'You cannot suspend yourself.');
    this.abortIf(user.isAdmin, 422, 'Admins cannot be suspended.');

    if (!user.suspendedAt) {
      user.forceFill({ suspendedAt: new Date() });
      await user.save();
      await this.revokeAccess(user.id);
      notifyBackchannelLogoutAfterResponse(res, user.id);
      await this.audit(req, admin, user, 'user_suspended');
    }
    return this.ok(user, 'User suspended.');
  }

  async unsuspend(req: HttpRequest) {
    const admin = this.actor(req);
    const user = await this.target(req);

    if (user.suspendedAt) {
      user.forceFill({ suspendedAt: null });
      await user.save();
      await this.audit(req, admin, user, 'user_unsuspended');
    }
    return this.ok(user, 'User reinstated.');
  }

  async revokeSessions(req: HttpRequest, res: Response) {
    const admin = this.actor(req);
    const user = await this.target(req);

    await this.revokeAccess(user.id);
    notifyBackchannelLogoutAfterResponse(res, user.id);
    await this.audit(req, admin, user, 'sessions_revoked_by_admin');
    return this.ok(undefined, 'All sessions and app tokens revoked.');
  }

  async verifyEmail(req: HttpRequest) {
    const admin = this.actor(req);
    const user = await this.target(req);

    if (!user.isVerified) {
      user.isVerified = true;
      await user.save();
      await this.audit(req, admin, user, 'user_verified_by_admin');
    }
    return this.ok(user, 'Email marked as verified.');
  }

  async reviewKyc(req: HttpRequest) {
    const admin = this.actor(req);
    const user = await this.target(req);
    const profile = await KycProfile.where('user_id', user.id).first();
    if (!profile) this.abort(404, 'This user has not submitted a BVN.');
    if (profile.status !== 'pending') this.abort(409, 'Only pending BVN submissions can be reviewed.');

    const data = await this.validate<{ status: 'verified' | 'rejected'; reason?: string }>(req, {
      status: ['required', 'in:verified,rejected'],
      reason: ['sometimes', 'string', 'max:500'],
    });
    const reason = data.reason?.trim() ?? '';
    if (data.status === 'rejected' && !reason) {
      this.abort(422, 'Validation failed.', { reason: ['A reason is required when rejecting a BVN.'] });
    }

    await profile.update({
      status: data.status,
      rejectionReason: data.status === 'rejected' ? reason : null,
      reviewedBy: admin.email,
      reviewedAt: new Date(),
    });
    await Activity.record(
      user.id,
      data.status === 'verified' ? 'kyc_verified' : 'kyc_rejected',
      { ip: req.ip(), userAgent: req.userAgent() },
      { adminId: admin.id, adminEmail: admin.email },
    );

    return this.ok({ status: profile.status }, data.status === 'verified' ? 'BVN verified.' : 'BVN rejected.');
  }

  private async target(req: HttpRequest): Promise<User> {
    const id = Number(req.route('id'));
    return User.findOrFail(id);
  }

  private actor(req: HttpRequest): { id: number | null; email: string } {
    const user = req.user as User | undefined;
    return user
      ? { id: user.id, email: user.email }
      : { id: null, email: req.header('x-admin-email') ?? 'internal-admin' };
  }

  private async revokeAccess(userId: number): Promise<void> {
    await AccessToken.destroyByUser(userId);
    await Promise.all([OAuthRefreshToken.destroyForUser(userId), OAuthCode.destroyForUser(userId)]);
  }

  /** Recorded on the target user's activity feed, with the acting admin in meta. */
  private audit(req: HttpRequest, admin: { id: number | null; email: string }, target: User, event: ActivityEvent) {
    return Activity.record(
      target.id,
      event,
      { ip: req.ip(), userAgent: req.userAgent() },
      { adminId: admin.id, adminEmail: admin.email },
    );
  }
}

export const adminUserController = new AdminUserController();
