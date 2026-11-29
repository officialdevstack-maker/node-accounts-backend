import { randomUUID } from 'node:crypto';
import { Controller, type HttpRequest } from '../lib/core/controller/index.js';
import { Storage } from '../lib/core/storage/index.js';
import { encryptBvn, hashBvn, hashNationalId, maskBvn } from '../lib/kyc.js';
import { ADDRESS_PROOF_TYPES, maskId, TIER2_ID_TYPES, validateTier2Id } from '../lib/kyc-ids.js';
import { kycView } from '../lib/kyc-view.js';
import { KYC_MIME, removeKycFile } from '../lib/storage/kyc-storage.js';
import { Activity } from '../models/Activity.js';
import { KycProfile } from '../models/KycProfile.js';
import type { User } from '../models/User.js';

type Ext = keyof typeof KYC_MIME;

function detectType(buffer: Buffer): Ext | null {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') return 'pdf';
  return null;
}

interface DocumentSpec {
  attribute: 'documentRef' | 'selfieRef' | 'addressProofRef';
  minLevel: number;
  allowed: Ext[];
}

const DOCUMENTS: Record<string, DocumentSpec> = {
  document: { attribute: 'documentRef', minLevel: 1, allowed: ['png', 'jpg', 'pdf'] },
  selfie: { attribute: 'selfieRef', minLevel: 1, allowed: ['png', 'jpg'] },
  'address-proof': { attribute: 'addressProofRef', minLevel: 2, allowed: ['png', 'jpg', 'pdf'] },
};

const tier2Options = () =>
  Object.fromEntries(Object.entries(TIER2_ID_TYPES).map(([type, spec]) => [type, spec.label]));

class KycController extends Controller {
  async show(req: HttpRequest) {
    const user = this.user<User>(req);
    const profile = await KycProfile.forUser(user.id);
    return this.ok({ kyc: kycView(profile), tier2IdTypes: tier2Options() });
  }

  async store(req: HttpRequest) {
    const user = this.user<User>(req);
    const { step } = await this.validate<{ step?: string }>(req, { step: 'sometimes|in:1,2,3' });
    const tier = Number(step ?? 1);
    const existing = await KycProfile.forUser(user.id);
    const fields =
      tier === 1 ? await this.tier1(req, user, existing)
      : tier === 2 ? await this.tier2(req, existing)
      : await this.tier3(req, existing);

    await KycProfile.updateOrCreate(
      { userId: user.id },
      {
        ...fields,
        status: 'pending',
        submittedTier: tier,
        rejectionReason: null,
        reviewedBy: null,
        reviewedAt: null,
        submittedAt: new Date(),
      },
    );
    await Activity.record(user.id, 'kyc_submitted', { ip: req.ip(), userAgent: req.userAgent() }, { tier });

    const profile = await KycProfile.forUser(user.id);
    return this.ok(
      { kyc: kycView(profile) },
      tier === 1 ? 'BVN submitted for review.' : `Tier ${tier} submitted for review.`,
    );
  }

  async upload(req: HttpRequest) {
    const user = this.user<User>(req);
    const kind = req.route('kind') ?? '';
    const spec = Object.hasOwn(DOCUMENTS, kind) ? DOCUMENTS[kind] : undefined;
    if (!spec) this.abort(404, 'Unknown document type.');

    const profile = await KycProfile.forUser(user.id);
    if (!profile || profile.level < spec.minLevel) this.abort(409, `Complete tier ${spec.minLevel} first.`);
    this.abortIf(profile.status === 'pending', 409, 'Your submission is in review.');

    const body: unknown = req.raw.body;
    if (!Buffer.isBuffer(body) || body.length === 0) this.abort(422, 'Send the file as PNG, JPEG or PDF.');
    const ext = detectType(body);
    if (!ext || !spec.allowed.includes(ext)) this.abort(422, `Allowed file types: ${spec.allowed.join(', ')}.`);

    const key = `${user.id}/${kind}-${randomUUID()}.${ext}`;
    await Storage.disk().put(`kyc/${key}`, body);
    const raw = profile.getHidden(spec.attribute);
    const previous = typeof raw === 'string' && raw ? raw : null;
    try {
      await profile.update({ [spec.attribute]: key } as Record<string, unknown>);
    } catch (error) {
      await removeKycFile(key).catch(() => {});
      throw error;
    }
    await removeKycFile(previous).catch((error) => console.error('[kyc] could not remove replaced document', error));
    return this.ok({ uploaded: kind }, 'Document uploaded.');
  }

  private async tier1(req: HttpRequest, user: User, existing: KycProfile | null): Promise<Record<string, unknown>> {
    const data = await this.validate<{ bvn: string; full_name: string; date_of_birth: string; phone: string }>(req, {
      bvn: ['required', 'string', 'min:11', 'max:11'],
      full_name: ['required', 'string', 'max:180'],
      date_of_birth: ['required', 'date'],
      phone: ['required', 'string', 'max:20'],
    });
    this.abortIf(Boolean(existing && existing.level >= 1), 409, 'Your BVN has already been verified.');
    const bvn = data.bvn.trim();
    if (!/^\d{11}$/.test(bvn)) this.abort(422, 'Validation failed.', { bvn: ['BVN must be exactly 11 digits.'] });
    const fullName = data.full_name.trim().replace(/\s+/g, ' ');
    if (fullName.split(' ').filter(Boolean).length < 2) this.abort(422, 'Validation failed.', { full_name: ['Enter your first and last names.'] });
    const dateOfBirth = data.date_of_birth.trim();
    const dobTime = Date.parse(`${dateOfBirth}T00:00:00.000Z`);
    const dob = new Date(dobTime);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) || !Number.isFinite(dobTime) || dob.toISOString().slice(0, 10) !== dateOfBirth) {
      this.abort(422, 'Validation failed.', { date_of_birth: ['Enter a valid date of birth.'] });
    }
    const ageLimit = new Date();
    ageLimit.setUTCHours(0, 0, 0, 0);
    ageLimit.setUTCFullYear(ageLimit.getUTCFullYear() - 16);
    if (dob > ageLimit) this.abort(422, 'Validation failed.', { date_of_birth: ['You must be at least 16 years old.'] });
    const phone = data.phone.trim();
    if (!/^\+?[0-9\s-]{7,20}$/.test(phone)) this.abort(422, 'Validation failed.', { phone: ['Enter a valid phone number.'] });

    const bvnHash = hashBvn(bvn);
    const taken = await KycProfile.where('bvn_hash', bvnHash).where('user_id', '!=', user.id).where('level', '>=', 1).count();
    if (taken > 0) this.abort(422, 'Validation failed.', { bvn: ['This BVN cannot be used.'] });
    return { bvnMasked: maskBvn(bvn), bvnHash, bvnEncrypted: encryptBvn(bvn), fullName, dateOfBirth: dob, phone };
  }

  private async tier2(req: HttpRequest, existing: KycProfile | null): Promise<Record<string, unknown>> {
    if (!existing || existing.level < 1) this.abort(409, 'Verify your BVN (tier 1) first.');
    this.abortIf(existing.level >= 2, 409, 'Tier 2 is already verified.');
    this.abortIf(existing.status === 'pending' && existing.submittedTier !== 2, 409, 'Another submission is already in review.');
    const data = await this.validate<{ id_type: string; id_number: string }>(req, {
      id_type: `required|in:${Object.keys(TIER2_ID_TYPES).join(',')}`,
      id_number: 'required|string|max:32',
    });
    const problem = validateTier2Id(data.id_type, data.id_number);
    if (problem) this.abort(422, 'Validation failed.', { id_number: [problem] });
    if (!existing.getHidden('documentRef')) this.abort(422, 'Validation failed.', { document: ['Upload a photo of your ID first.'] });
    if (!existing.getHidden('selfieRef')) this.abort(422, 'Validation failed.', { selfie: ['Upload a selfie first.'] });
    const idHash = hashNationalId(data.id_type, data.id_number);
    const taken = await KycProfile.where('tier2_id_hash', idHash).where('user_id', '!=', existing.userId).where('level', '>=', 2).count();
    if (taken > 0) this.abort(422, 'Validation failed.', { id_number: ['This ID cannot be used.'] });
    return { tier2IdType: data.id_type, tier2IdMasked: maskId(data.id_number), tier2IdHash: idHash };
  }

  private async tier3(req: HttpRequest, existing: KycProfile | null): Promise<Record<string, unknown>> {
    if (!existing || existing.level < 2) this.abort(409, 'Complete tier 2 first.');
    this.abortIf(existing.level >= 3, 409, 'Tier 3 is already verified.');
    this.abortIf(existing.status === 'pending' && existing.submittedTier !== 3, 409, 'Another submission is already in review.');
    const data = await this.validate<{ address: string; state: string; address_proof_type: string }>(req, {
      address: 'required|string|max:255',
      state: 'required|string|max:60',
      address_proof_type: `required|in:${ADDRESS_PROOF_TYPES.join(',')}`,
    });
    if (!existing.getHidden('addressProofRef')) this.abort(422, 'Validation failed.', { address_proof: ['Upload your proof of address first.'] });
    return { address: data.address.trim(), state: data.state.trim(), addressProofType: data.address_proof_type };
  }
}

export const kycController = new KycController();
