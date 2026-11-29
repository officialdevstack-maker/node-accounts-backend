import { Storage } from '../core/storage/index.js';
import { DB } from '../core/query/index.js';

export const KYC_KEY_PATTERN = /^\d+\/(document|selfie|address-proof)-[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(png|jpg|pdf)$/;
export const KYC_MIME = { png: 'image/png', jpg: 'image/jpeg', pdf: 'application/pdf' } as const;
export const KYC_DOCUMENT_ATTRIBUTES: Record<string, string> = {
  document: 'documentRef',
  selfie: 'selfieRef',
  'address-proof': 'addressProofRef',
};

export async function removeKycFile(key: string | null | undefined): Promise<void> {
  if (!key || !KYC_KEY_PATTERN.test(key)) return;
  await Storage.disk().delete(`kyc/${key}`);
}

export async function kycDocumentRefs(userId: number): Promise<string[]> {
  const row = await DB.table('kyc_profiles').where('user_id', userId).first();
  if (!row) return [];
  return [row['document_ref'], row['selfie_ref'], row['address_proof_ref']]
    .filter((value): value is string => typeof value === 'string' && value !== '');
}
