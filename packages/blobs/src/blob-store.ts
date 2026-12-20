export interface BlobStore {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
}

export class InvalidBlobKeyError extends Error {
  override name = "InvalidBlobKeyError";
}

const KEY = /^[0-9a-f-]{36}\/[0-9a-f]{64}$/;

/** Keys are `<tenant uuid>/<sha256>`; anything else never reaches the filesystem. */
export function assertBlobKey(key: string): void {
  if (!KEY.test(key)) throw new InvalidBlobKeyError(`invalid blob key: ${key.slice(0, 80)}`);
}

export const blobKey = (tenantId: string, sha256: string) => `${tenantId}/${sha256}`;
