import {
  CopyObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Readable } from 'node:stream';
import { mimeFor, StorageError } from '../support.js';
import type { DirectoryListing, FileStat, StorageDriver } from '../types.js';

interface S3Options {
  endpoint: string | undefined;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

function isMissingObject(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (['NoSuchKey', 'NotFound', 'NoSuchObject'].includes(error.name)) return true;
  if (!('$metadata' in error)) return false;
  const metadata = error.$metadata;
  return typeof metadata === 'object' &&
    metadata !== null &&
    'httpStatusCode' in metadata &&
    metadata.httpStatusCode === 404;
}

export class S3Driver implements StorageDriver {
  private clientInstance: S3Client | undefined;

  constructor(private readonly options: S3Options) {}

  private get client(): S3Client {
    if (!this.options.bucket || !this.options.accessKeyId || !this.options.secretAccessKey) {
      throw new Error('AWS_BUCKET, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY are required for the S3 disk.');
    }

    return (this.clientInstance ??= new S3Client({
      region: this.options.region,
      ...(this.options.endpoint ? { endpoint: this.options.endpoint } : {}),
      forcePathStyle: Boolean(this.options.endpoint),
      credentials: {
        accessKeyId: this.options.accessKeyId,
        secretAccessKey: this.options.secretAccessKey,
      },
    }));
  }

  async exists(path: string): Promise<boolean> {
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.options.bucket, Key: path }));
      return true;
    } catch (error) {
      if (isMissingObject(error)) return false;
      throw error;
    }
  }

  async read(path: string): Promise<Buffer> {
    try {
      const result = await this.client.send(new GetObjectCommand({ Bucket: this.options.bucket, Key: path }));
      if (!result.Body) throw new StorageError(`File [${path}] was not found.`);
      return Buffer.from(await result.Body.transformToByteArray());
    } catch (error) {
      if (isMissingObject(error)) throw new StorageError(`File [${path}] was not found.`);
      throw error;
    }
  }

  async readStream(path: string): Promise<Readable> {
    try {
      const result = await this.client.send(new GetObjectCommand({ Bucket: this.options.bucket, Key: path }));
      if (!result.Body) throw new StorageError(`File [${path}] was not found.`);
      if (result.Body instanceof Readable) return result.Body;
      return Readable.from([Buffer.from(await result.Body.transformToByteArray())]);
    } catch (error) {
      if (isMissingObject(error)) throw new StorageError(`File [${path}] was not found.`);
      throw error;
    }
  }

  async write(path: string, contents: Buffer | Readable): Promise<void> {
    await this.client.send(new PutObjectCommand({
      Bucket: this.options.bucket,
      Key: path,
      Body: contents,
      ContentType: mimeFor(path),
      ServerSideEncryption: 'AES256',
    }));
  }

  async append(path: string, contents: Buffer): Promise<void> {
    const existing = (await this.exists(path)) ? await this.read(path) : Buffer.alloc(0);
    await this.write(path, Buffer.concat([existing, contents]));
  }

  async remove(path: string): Promise<boolean> {
    if (!(await this.exists(path))) return false;
    await this.client.send(new DeleteObjectCommand({ Bucket: this.options.bucket, Key: path }));
    return true;
  }

  async copy(from: string, to: string): Promise<void> {
    const source = `${this.options.bucket}/${from.split('/').map(encodeURIComponent).join('/')}`;
    await this.client.send(new CopyObjectCommand({
      Bucket: this.options.bucket,
      Key: to,
      CopySource: source,
      ServerSideEncryption: 'AES256',
    }));
  }

  async move(from: string, to: string): Promise<void> {
    await this.copy(from, to);
    await this.remove(from);
  }

  async stat(path: string): Promise<FileStat | undefined> {
    try {
      const result = await this.client.send(new HeadObjectCommand({ Bucket: this.options.bucket, Key: path }));
      return {
        size: result.ContentLength ?? 0,
        modifiedAt: result.LastModified?.getTime() ?? Date.now(),
      };
    } catch (error) {
      if (isMissingObject(error)) return undefined;
      throw error;
    }
  }

  async list(directory: string): Promise<DirectoryListing> {
    const prefix = directory ? `${directory}/` : '';
    const files: string[] = [];
    const directories = new Set<string>();
    let continuationToken: string | undefined;

    do {
      const result = await this.client.send(new ListObjectsV2Command({
        Bucket: this.options.bucket,
        Prefix: prefix,
        Delimiter: '/',
        ...(continuationToken ? { ContinuationToken: continuationToken } : {}),
      }));

      for (const object of result.Contents ?? []) {
        if (object.Key && !object.Key.endsWith('/')) files.push(object.Key);
      }
      for (const entry of result.CommonPrefixes ?? []) {
        if (entry.Prefix) directories.add(entry.Prefix.replace(/\/$/, ''));
      }

      if (result.IsTruncated) {
        if (!result.NextContinuationToken) throw new Error('S3 listing was truncated without a continuation token.');
        continuationToken = result.NextContinuationToken;
      } else {
        continuationToken = undefined;
      }
    } while (continuationToken);

    return { files: files.sort(), directories: [...directories].sort() };
  }

  async makeDirectory(_path: string): Promise<void> {
    // Object stores represent folders through object-key prefixes.
  }

  async removeDirectory(path: string): Promise<void> {
    const prefix = path ? `${path}/` : '';
    let continuationToken: string | undefined;

    do {
      const result = await this.client.send(new ListObjectsV2Command({
        Bucket: this.options.bucket,
        Prefix: prefix,
        ...(continuationToken ? { ContinuationToken: continuationToken } : {}),
      }));
      const keys = (result.Contents ?? [])
        .map((object) => object.Key)
        .filter((key): key is string => Boolean(key));

      for (let index = 0; index < keys.length; index += 1000) {
        const deleted = await this.client.send(new DeleteObjectsCommand({
          Bucket: this.options.bucket,
          Delete: { Objects: keys.slice(index, index + 1000).map((Key) => ({ Key })), Quiet: true },
        }));
        if (deleted.Errors?.length) throw new Error(`Could not delete all objects under [${path}].`);
      }

      if (result.IsTruncated) {
        if (!result.NextContinuationToken) throw new Error('S3 listing was truncated without a continuation token.');
        continuationToken = result.NextContinuationToken;
      } else {
        continuationToken = undefined;
      }
    } while (continuationToken);
  }
}
