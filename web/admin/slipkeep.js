// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.78.0: one slip, one download. Opening a payment used to ask the server for the slip's link twice and download the slip twice (once
// for the picture, once to read it), and again after every refresh: about 4.5 openings for each slip, on the admins' phone data. Now
// each slip's link is asked once and the slip downloaded once; the picture, the large view and the reading all use the same bytes.
//   - In memory only (never saved on the phone), and dropped when its payment is no longer waiting (shell.js readLists), when more
//     than MOST are kept (the oldest first), or when the page closes.
//   - The link's end time is respected: the server's link lasts 600 s (adminmembers.js adminFileLink); a link is never used after
//     LINK_MS - SAFE_MS, and a new one is asked when the slip still has to be downloaded or opened in a new tab.
//   - The server still writes "Opened document" for every link it gives, so the first opening by each admin on each visit is logged.
//   - A failed answer or download is never kept: the next opening asks again.
// No page access here: the page passes ask (the server call), get (the download) and the object URL maker, so the unit tests check it.

export const LINK_MS = 600e3; // what the server gives (adminFileLink: 600 s)
export const SAFE_MS = 60e3; // a minute's margin, so a download started just before the end still finishes
export const MOST = 30; // slips kept at most (about 250 KB each)

/**
 * ask(path) -> { url } or { drive } (the slip is only in Google Drive, 2.66.0); get(url) -> Blob (throws when it cannot download);
 * made(blob) -> an object URL; drop(objectUrl) frees it.
 */
export function slipKeeper({ ask, get, now = () => Date.now(), made = (b) => URL.createObjectURL(b), drop = (u) => URL.revokeObjectURL(u) }) {
  const links = new Map(); // path -> { at, p }: the link's answer, and when it was asked
  const kept = new Map(); // path -> { bytes: Promise<Blob|null>, url: Promise<string|null> | null, made: string }, oldest first

  /** The server's answer for a path: the same one while it is fresh, a new one once it is near its end. */
  function link(path) {
    const k = links.get(path);
    if (k && now() - k.at < LINK_MS - SAFE_MS) return k.p;
    const at = now();
    const p = Promise.resolve().then(() => ask(path));
    links.set(path, { at, p });
    p.catch(() => { if (links.get(path) && links.get(path).p === p) links.delete(path); });
    return p;
  }
  /** Forget one slip, its link and its object URL. */
  function forget(path) {
    const e = kept.get(path);
    if (e && e.made) drop(e.made);
    kept.delete(path); links.delete(path);
  }
  /** The slip's bytes, downloaded once. Resolves to null when the slip is only in Google Drive (nothing to download). */
  function bytes(path) {
    const e = kept.get(path);
    if (e) return e.bytes;
    const entry = { bytes: null, url: null, made: '' };
    entry.bytes = link(path).then((r) => (r && r.url ? get(r.url) : null));
    kept.set(path, entry);
    entry.bytes.catch(() => { if (kept.get(path) === entry) { kept.delete(path); links.delete(path); } });
    while (kept.size > MOST) forget(kept.keys().next().value);
    return entry.bytes;
  }
  /** An address for the picture made from the same bytes (one for each slip), or null when it is only in Google Drive. */
  function picture(path) {
    bytes(path);
    const e = kept.get(path);
    if (!e.url) {
      // Made once and freed when the slip is dropped. One dropped while it was downloading gets none: it could never be freed (2.79.0).
      e.url = e.bytes.then((b) => { if (!b || kept.get(path) !== e) return null; if (!e.made) e.made = made(b); return e.made; });
      e.url.catch(() => {});
    }
    return e.url;
  }
  /** 2.79.0: the large view of a slip is closed. One that is not waiting for a check (opened from a member page) is not kept. */
  function shut(path, waiting) {
    if (path && !(waiting || []).includes(path)) forget(path);
  }
  /** Keep only the slips of these paths (the payments still waiting); the others are dropped. */
  function keepOnly(paths) {
    const keep = new Set((paths || []).filter(Boolean));
    [...kept.keys()].forEach((p) => { if (!keep.has(p)) forget(p); });
    [...links.keys()].forEach((p) => { if (!keep.has(p)) links.delete(p); });
  }
  return { link, bytes, picture, keepOnly, forget, shut, size: () => kept.size };
}
