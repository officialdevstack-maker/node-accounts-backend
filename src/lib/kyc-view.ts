import type { KycProfile } from '../models/KycProfile.js';

export const TIER_LABELS: Record<number, string> = {
  0: 'Unverified',
  1: 'Tier 1 - BVN verified',
  2: 'Tier 2 - ID document + selfie',
  3: 'Tier 3 - Proof of address',
};

export function kycView(profile: KycProfile | null, options: { admin?: boolean } = {}) {
  if (!profile) return null;
  const view = {
    level: profile.level,
    tier: TIER_LABELS[profile.level] ?? TIER_LABELS[0],
    status: profile.status,
    submittedTier: profile.submittedTier,
    bvnMasked: profile.bvnMasked,
    fullName: profile.fullName,
    dateOfBirth: profile.dateOfBirth.toISOString().slice(0, 10),
    phone: profile.phone,
    tier2IdType: profile.tier2IdType ?? null,
    tier2IdMasked: profile.tier2IdMasked ?? null,
    address: profile.address ?? null,
    state: profile.state ?? null,
    addressProofType: profile.addressProofType ?? null,
    documents: {
      document: Boolean(profile.getHidden('documentRef')),
      selfie: Boolean(profile.getHidden('selfieRef')),
      addressProof: Boolean(profile.getHidden('addressProofRef')),
    },
    rejectionReason: profile.rejectionReason,
    submittedAt: profile.submittedAt.toISOString(),
    reviewedAt: profile.reviewedAt?.toISOString() ?? null,
  };
  return options.admin ? { ...view, reviewedBy: profile.reviewedBy } : view;
}
