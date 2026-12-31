// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.125.0, Report a Death > Your Requests (the owner's choice from drawings, 31 December 2026): one line for each request, and the one that
// needs the member first. Here only the order, the sign and whether something is asked of the member, as pure rules for the unit tests
// (tests/unit/reqlist.test.mjs); the words are app.js's. What a request may say comes from the server (rules.memberRequestView).
import { quietState, QUIET_DAYS } from './quiet.js';

/** The sign in the row's circle (an icon of ui.js, 'minus' is drawn by app.js, and a colour name): the words beside it always say it too. */
const SIGN = { checking: ['clock', 'info'], again: ['clock', 'info'], held: ['clock', 'info'], 'name-hold': ['warn', 'gold'], waiting: ['clock', 'info'], paying: ['users', 'info'], approved: ['users', 'info'], part: ['users', 'info'],
  paid: ['check', 'ok'], rejected: ['minus', 'mut'], 'names-differ': ['minus', 'mut'], 'hold-stop': ['minus', 'mut'] };
/**
 * Does this request need the member to do something? The names are being checked (tell the admins about a wrong file); or it was not
 * accepted for the names in the last 30 days and nobody reported that person again (send the right certificate).
 */
function asks(r, state, list, now, msOf) {
  if (state === 'name-hold') return true;
  if (state !== 'names-differ') return false;
  const at = msOf(r.received);
  return at > 0 && now - at < QUIET_DAYS * 864e5 && !list.some((n) => n !== r && n.status !== 'rejected' && n.person === r.person && msOf(n.received) >= at);
}
/**
 * The rows, as [{ r, state (quiet.js), act, icon, tone, twin }]: those that ask something of the member first, then as the server sent them (newest
 * first). twin: another request is for somebody with the same first name (or has none), so the row says its number too.
 */
export function requestRows(list, now, msOf) {
  const rows = (list || []).map((r) => {
    const state = quietState(r, now, msOf), act = asks(r, state, list, now, msOf), [icon, tone] = act ? ['warn', 'gold'] : SIGN[state];
    return { r, state, act, icon, tone, twin: !!r.person && list.some((x) => x !== r && x.person === r.person) };
  });
  return rows.filter((x) => x.act).concat(rows.filter((x) => !x.act));
}
