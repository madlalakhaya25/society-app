// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.4: "tick" is the 56 px success picture. A label with that name is squeezed into its box and its words lie over the next button.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';

test('a tick box with words is a .check row, never a label named .tick', () => {
  for (const site of ['admin', 'member']) {
    const dir = new URL(`../../web/${site}/`, import.meta.url);
    for (const f of readdirSync(dir).filter((x) => /\.(js|html)$/.test(x))) {
      assert.doesNotMatch(readFileSync(new URL(f, dir), 'utf8'), /<label[^>]*class="(?:[^"]* )?tick[ "]/, `${site}/${f}`);
    }
  }
});
