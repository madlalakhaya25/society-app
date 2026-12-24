// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Uploaded documents in the private "files" bucket.

const enc = (path) => String(path).split('/').map(encodeURIComponent).join('/');

/**
 * url: project URL the server uses; publicUrl: the address browsers use (differs only in local testing);
 * key: service key (server only).
 */
export function createFiles({ url, publicUrl, key, bucket = 'files', fetchImpl = fetch }) {
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  return {
    async upload(path, bytes, type) {
      const res = await fetchImpl(`${url}/storage/v1/object/${bucket}/${enc(path)}`, {
        method: 'POST', headers: { ...headers, 'Content-Type': type, 'x-upsert': 'true' }, body: bytes,
      });
      if (!res.ok) throw new Error(`Could not save the file (${res.status}): ${(await res.text()).slice(0, 200)}`);
    },
    async remove(path) {
      const res = await fetchImpl(`${url}/storage/v1/object/${bucket}/${enc(path)}`, { method: 'DELETE', headers });
      if (res.ok || res.status === 404) return;
      // Storage says "already gone" with a 400 that carries statusCode 404 (2.76.0: one such file stopped the whole night's deleting).
      const why = await res.json().catch(() => ({}));
      if (res.status === 400 && String((why || {}).statusCode) === '404') return;
      throw new Error(`Could not delete the file (${res.status}).`);
    },
    async signedUrl(path, seconds = 600) {
      const res = await fetchImpl(`${url}/storage/v1/object/sign/${bucket}/${enc(path)}`, {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: seconds }),
      });
      if (!res.ok) throw new Error(`File not found (${res.status}).`);
      const { signedURL } = await res.json();
      return `${publicUrl || url}/storage/v1${signedURL}`;
    },
  };
}
