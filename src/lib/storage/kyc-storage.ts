import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { config } from '../core/config/index.js';
import { DB } from '../core/query/index.js';

export const KYC_KEY_PATTERN = /^\d+\/(document|selfie|address-proof)-[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(png|jpg|pdf)$/;
export const KYC_MIME = { png: 'image/png', jpg: 'image/jpeg', pdf: 'application/pdf' } as const;
export const KYC_DOCUMENT_ATTRIBUTES: Record<string, string> = {
  document: 'documentRef',
  selfie: 'selfieRef',
  'address-proof': 'addressProofRef',
};

export interface KycStorage {
  get(key: string): Promise<Buffer | null>;
  put(key: string, content: Buffer, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;
}

const isMissingFile = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

function assertKey(key: string): void {
  if (!KYC_KEY_PATTERN.test(key)) throw new Error('Invalid KYC document key.');
}

class LocalKycStorage implements KycStorage {
  private path(key: string): string {
    assertKey(key);
    return join(resolve(process.cwd(), config('storage.disks.local.root'), 'kyc'), key);
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      return await readFile(this.path(key));
    } catch (error) {
      if (isMissingFile(error)) return null;
      throw error;
    }
  }

  async put(key: string, content: Buffer, contentType: string): Promise<void> {
    void contentType;
    const file = this.path(key);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content, { flag: 'wx', mode: 0o600 });
  }

  async delete(key: string): Promise<void> {
    try {
      await unlink(this.path(key));
    } catch (error) {
      if (!isMissingFile(error)) throw error;
    }
  }
}

class S3KycStorage implements KycStorage {
  private readonly client: S3Client;

  constructor() {
    const endpoint = config('storage.s3.endpoint');
    this.client = new S3Client({
      region: config('storage.s3.region'),
      ...(endpoint ? { endpoint } : {}),
      forcePathStyle: Boolean(endpoint),
      credentials: {
        accessKeyId: config('storage.s3.accessKeyId') ?? '',
        secretAccessKey: config('storage.s3.secretAccessKey') ?? '',
      },
    });
  }

  private objectKey(key: string): string {
    assertKey(key);
    return `kyc/${key}`;
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      const result = await this.client.send(new GetObjectCommand({
        Bucket: config('storage.s3.bucket'),
        Key: this.objectKey(key),
      }));
      return result.Body ? Buffer.from(await result.Body.transformToByteArray()) : null;
    } catch (error) {
      if (error instanceof Error && error.name === 'NoSuchKey') return null;
      throw error;
    }
  }

  async put(key: string, content: Buffer, contentType: string): Promise<void> {
    await this.client.send(new PutObjectCommand({
      Bucket: config('storage.s3.bucket'),
      Key: this.objectKey(key),
      Body: content,
      ContentType: contentType,
      ServerSideEncryption: 'AES256',
    }));
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({
      Bucket: config('storage.s3.bucket'),
      Key: this.objectKey(key),
    }));
  }
}

const local = new LocalKycStorage();
let s3: S3KycStorage | undefined;

export function kycStorage(): KycStorage {
  return config('storage.kycDriver') === 'local' ? local : (s3 ??= new S3KycStorage());
}

export async function removeKycFile(key: string | null | undefined): Promise<void> {
  if (!key || !KYC_KEY_PATTERN.test(key)) return;
  await kycStorage().delete(key);
}

export async function kycDocumentRefs(userId: number): Promise<string[]> {
  const row = await DB.table('kyc_profiles').where('user_id', userId).first();
  if (!row) return [];
  return [row['document_ref'], row['selfie_ref'], row['address_proof_ref']]
    .filter((value): value is string => typeof value === 'string' && value !== '');
}
