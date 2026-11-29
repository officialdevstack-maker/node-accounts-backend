import { Model, type Cast } from '../lib/core/model/index.js';

export type KycStatus = 'pending' | 'verified' | 'rejected';
export type KycTier = 1 | 2 | 3;

export class KycProfile extends Model {
  static table = 'kyc_profiles';
  static fillable = [
    'userId',
    'level',
    'submittedTier',
    'status',
    'bvnMasked',
    'bvnHash',
    'bvnEncrypted',
    'fullName',
    'dateOfBirth',
    'phone',
    'tier2IdType',
    'tier2IdMasked',
    'tier2IdHash',
    'documentRef',
    'selfieRef',
    'address',
    'state',
    'addressProofRef',
    'addressProofType',
    'rejectionReason',
    'reviewedBy',
    'submittedAt',
    'reviewedAt',
  ];
  static hidden = ['bvnHash', 'bvnEncrypted', 'tier2IdHash', 'documentRef', 'selfieRef', 'addressProofRef'];
  static columns: Record<string, string> = {
    tier2IdType: 'tier2_id_type',
    tier2IdMasked: 'tier2_id_masked',
    tier2IdHash: 'tier2_id_hash',
  };
  static casts: Record<string, Cast> = {
    id: 'int',
    userId: 'int',
    level: 'int',
    submittedTier: 'int',
    dateOfBirth: 'date',
    submittedAt: 'date',
    reviewedAt: 'date',
  };

  declare id: number;
  declare userId: number;
  declare level: number;
  declare submittedTier: KycTier;
  declare status: KycStatus;
  declare bvnMasked: string;
  declare bvnHash: string;
  declare bvnEncrypted: string;
  declare fullName: string;
  declare dateOfBirth: Date;
  declare phone: string;
  declare tier2IdType: string | null;
  declare tier2IdMasked: string | null;
  declare tier2IdHash: string | null;
  declare documentRef: string | null;
  declare selfieRef: string | null;
  declare address: string | null;
  declare state: string | null;
  declare addressProofRef: string | null;
  declare addressProofType: string | null;
  declare rejectionReason: string | null;
  declare reviewedBy: string | null;
  declare submittedAt: Date;
  declare reviewedAt: Date | null;

  static forUser(userId: number) {
    return KycProfile.query().withHidden().where('user_id', userId).first();
  }
}
