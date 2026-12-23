// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The how-to videos in Help (members) and More > How-to videos (admins): the lists say what the files are. Every listed video is
// there and every file is listed, the seconds and the size are right, each has sound, and Help to finish and the boost pot are not
// listed for members while they are switched off.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';

const file = (p) => new URL(p, import.meta.url);
const list = (src, name) => new Function(`return ${src.match(new RegExp(`const ${name} = (\\[\\[[\\s\\S]*?\\]\\]);`))[1]}`)();
const app = readFileSync(file('../../web/member/app.js'), 'utf8'), more = readFileSync(file('../../web/admin/more.js'), 'utf8');
const MEMBER = list(app, 'HOW'), ADMIN = list(more, 'HOW');

/** The boxes inside an MP4 box: [type, bytes]. */
function boxes(b) {
  const out = [];
  for (let i = 0; i + 8 <= b.length;) { const n = b.readUInt32BE(i); if (n < 8) break; out.push([b.toString('latin1', i + 4, i + 8), b.subarray(i + 8, i + n)]); i += n; }
  return out;
}
const inside = (b, type) => boxes(b).filter(([t]) => t === type).map(([, x]) => x);
/** How long an MP4 lasts and its tracks ('vide', 'soun'), read from the file itself. */
function facts(buf) {
  const moov = inside(buf, 'moov')[0], head = inside(moov, 'mvhd')[0];
  assert.strictEqual(head[0], 0, 'an mvhd box of version 0');
  const secs = head.readUInt32BE(16) / head.readUInt32BE(12);
  return { secs, tracks: inside(moov, 'trak').map((t) => inside(inside(t, 'mdia')[0], 'hdlr')[0].toString('latin1', 8, 12)) };
}

for (const [who, rows, dir] of [['members', MEMBER, '../../web/member/how/'], ['admins', ADMIN, '../../web/admin/how/']]) {
  test(`${who}: every listed video is there, and every file is listed once`, () => {
    assert.deepStrictEqual(rows.map(([f]) => `${f}.mp4`).sort(), readdirSync(file(dir)).filter((f) => f.endsWith('.mp4')).sort());
  });
  test(`${who}: the seconds and the size in the list are the file's own, and it has sound`, () => {
    for (const [f, title, sec, kb] of rows) {
      const buf = readFileSync(file(`${dir}${f}.mp4`)), { secs, tracks } = facts(buf);
      assert.ok(Math.abs(secs - sec) <= 1, `${f} (${title}) lasts ${secs.toFixed(1)} s, the list says ${sec}`);
      assert.deepStrictEqual(tracks.sort(), ['soun', 'vide'], `${f}: a picture and a voice`);
      if (kb !== undefined) assert.ok(Math.abs(buf.length / 1024 - kb) <= 20, `${f} is ${Math.round(buf.length / 1024)} KB, the list says ${kb}`);
    }
  });
}

test('members see the Help to finish and boost pot videos only while each is switched on', () => {
  const shown = new Function('HOW', `return ${app.match(/const howShown = ([^\n]*);\n/)[1]}`)(MEMBER);
  for (const [f, k, other] of [['m-boost', 'boost', 'pot'], ['m-pot', 'pot', 'boost']]) {
    const has = (soc) => shown(soc).some(([x]) => x === f);
    for (const soc of [null, {}, { [k]: null }, { [k]: {} }, { [k]: { on: false } }, { [k]: { on: 'true' } }, { [other]: { on: true } }]) assert.strictEqual(has(soc), false, `${f} ${JSON.stringify(soc)}`);
    assert.strictEqual(has({ [k]: { on: true } }), true, f);
  }
  assert.strictEqual(shown(null).length, MEMBER.length - 2); // the others are always there
});

test('every video title for members is translated', async () => {
  for (const code of ['zu', 'xh', 'st', 'tn']) {
    const d = (await import(`../../web/member/lang/${code}.js`)).default;
    assert.deepStrictEqual(MEMBER.map(([, t]) => t).filter((t) => !d[t]), [], code);
  }
});
