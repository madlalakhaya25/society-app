// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.2: with two families open for Help to finish, Pay shows the one the member chose on Home. Made-up names only.
import test from 'node:test';
import assert from 'node:assert';
import { boostChoice } from '../../web/member/boostpick.js';

test('2.55.2: Pay shows the family the member chose on Home for Help to finish, ticked only when they chose it and it is still asked', () => {
  const A = { no: 'C-0003', person: 'Mavis N.', amount: 15 }, B = { no: 'C-0004', person: 'Sipho T.', amount: 20 };
  assert.deepStrictEqual(boostChoice([A, B], 'C-0004'), { ask: B, ticked: true }, 'the second family, when it was chosen');
  assert.deepStrictEqual(boostChoice([A, B], 'C-0003'), { ask: A, ticked: true });
  assert.deepStrictEqual(boostChoice([A, B], ''), { ask: A, ticked: false }, 'Pay opened by itself: the first one, not ticked');
  assert.deepStrictEqual(boostChoice([A], 'C-0004'), { ask: A, ticked: false }, 'the one they chose has closed: another family is never ticked for them');
  assert.deepStrictEqual(boostChoice([], 'C-0004'), { ask: null, ticked: false });
});
