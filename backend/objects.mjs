import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

export function createPrivateObjects({ bucket, config }) {
  const client = new S3Client({ ...config, maxAttempts: 2 });
  return {
    put(key, bytes) {
      return client.send(new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: bytes,
        ContentLength: bytes.length,
        ContentType: 'image/jpeg',
        ServerSideEncryption: 'AES256',
        IfNoneMatch: '*',
      }), { abortSignal: AbortSignal.timeout(10_000) });
    },
    remove(key) {
      return client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }), { abortSignal: AbortSignal.timeout(10_000) });
    },
    close() { client.destroy(); },
  };
}
