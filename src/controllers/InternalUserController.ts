import { Controller, type HttpRequest } from '../lib/core/controller/index.js';
import { decryptBvn, kycLevelOf } from '../lib/kyc.js';
import { KycProfile } from '../models/KycProfile.js';
import { User } from '../models/User.js';
import { rolesOf } from '../lib/rbac/access.js';

class InternalUserController extends Controller {
  async show(req: HttpRequest) {
    const id = Number(req.route('id'));
    if (!Number.isSafeInteger(id) || id < 1) this.abort(404, 'User not found.');

    const user = await User.find(id);
    if (!user) this.abort(404, 'User not found.');

    return this.ok({
      id: user.id,
      username: user.username,
      fullname: user.fullname,
      email: user.email,
      phone: user.phone,
      isVerified: user.isVerified,
      accountType: user.accountType,
      suspendedAt: user.suspendedAt,
      isAdmin: user.isAdmin,
      kycLevel: await kycLevelOf(user.id),
      roles: await rolesOf(user.id),
    });
  }

  async bvn(req: HttpRequest) {
    const id = Number(req.route('id'));
    if (!Number.isSafeInteger(id) || id < 1) this.abort(404, 'User not found.');

    const profile = await KycProfile.query().withHidden().where('user_id', id).first();
    if (!profile || profile.level < 1) {
      return this.ok({ bvn: null, fullName: null, phone: null });
    }

    let bvn: string | null = null;
    try {
      bvn = decryptBvn(String(profile.getHidden('bvnEncrypted')));
    } catch (error) {
      console.error('[kyc] could not decrypt BVN for user', id, error);
    }

    return this.ok({ bvn, fullName: profile.fullName, phone: profile.phone });
  }
}

export const internalUserController = new InternalUserController();
