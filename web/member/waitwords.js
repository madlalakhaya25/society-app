// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.115.0: what the member page says about the length of the waiting period once the three months have a date (society.wait3From,
// waiting.js). Before that nothing here is used and the page reads as index.html has it (30 days). From the moment the date is set the
// page says both ("From {date}: three months"); from that day it says three months. The rules box always says both, because people
// from before that day keep their 30 days. Plain texts and functions, no page access: app.js puts them on the page (paintWait) and the
// unit tests check the translations (tests/unit/wait3.test.mjs). A change to a rules text needs a new rules version (RULES_THREE_HASH).

import { waitEnd } from './waiting.js';

/** The page's own text, word for word as in index.html (was), what stands there before (soon) and from (on) the date, and lines added after it. */
export const SWAPS = [
  // The rules box: the same text before and from the date.
  { was: 'New people on your family list are supported 30 days after the day they are added. This is the same for every cause of death. There is no exception for accidents.',
    rule: 'People added to your family list before {date} are supported 30 days after the day they are added. From {date}: three months after the day they are added. This is the same for every cause of death. There is no exception for accidents.' },
  { was: 'A new member is supported 30 days after joining, once an admin has confirmed the joining fee. Someone who comes back after leaving is supported 30 days after they come back.',
    rule: 'A new member who joins before {date} is supported 30 days after joining, once an admin has confirmed the joining fee. From {date}: three months after joining. Someone who comes back after leaving waits again with their whole family, for the same time, from the day they come back.' },
  { was: 'If the same person is added to another member’s family list, that new listing waits 30 days from its own date.',
    rule: 'If the same person is added to another member’s family list, that new listing waits from its own date: 30 days before {date}, three months from {date}.',
    more: ['Three months are calendar months: added on 5 January, supported from 5 April. If the month has no such day, it is the last day of that month.', 'New members pay contributions while they wait, like every other member.'] },
  // Help
  { was: '30 days after you join, once an admin has confirmed your joining fee. People on your family list are supported 30 days after they are added. Your own baby, added within 60 days of birth with the birth certificate, does not wait.',
    soon: '30 days after you join, once an admin has confirmed your joining fee. People on your family list are supported 30 days after they are added. From {date}: three months, for everyone who joins or is added from that day. You pay contributions while you wait. Your own baby, added within 60 days of birth with the birth certificate, does not wait.',
    on: 'Three months after you join, once an admin has confirmed your joining fee. People on your family list are supported three months after they are added. Before {date} it was 30 days. You pay contributions while you wait. Your own baby, added within 60 days of birth with the birth certificate, does not wait.' },
  // After joining
  { was: 'Support starts after 30 days', on: 'Support starts after three months' },
];
/**
 * 2.122.0, "Know before you join": the line about the wait. The page itself says only that there is one (joinInfo could not be read, so
 * its length is not known). none: no date for the three months. day: from that date, when the day support starts is said above it.
 */
export const JOIN_WAIT = {
  none: 'Support starts 30 days after you join. People you add to your family list are supported 30 days after they are added.',
  soon: 'Support starts 30 days after you join. People you add to your family list are supported 30 days after they are added. From {date}: three months, for everyone who joins or is added from that day.',
  on: 'Support starts three months after you join. People you add to your family list are supported three months after they are added.',
  day: 'Family you add wait three months, from the day added.',
};
/** After joining: what comes next. */
export const NEXT_STEP = {
  soon: 'Support starts {days} days after you join, once an admin confirms your joining fee. People you add to your family list are supported {days} days after they are added. From {date}: three months, for everyone added from that day. You pay contributions while you wait. Open your account to pay the fee and add your family.',
  on: 'Support starts three months after you join, once an admin confirms your joining fee. People you add to your family list are supported three months after they are added. You pay contributions while you wait. Open your account to pay the fee and add your family.',
};
/** Asking to leave: the wait after coming back. */
export const LEAVING = {
  soon: 'You have 7 days to change your mind. If you come back, you pay what you missed, and you and your family wait 30 days. If you come back on or after {date}, you wait three months.',
  on: 'You have 7 days to change your mind. If you come back, you pay what you missed, and you and your family wait three months.',
};
/** The line for a member who accepted the rules without the three months. */
export const RULES_NEW_LINE = 'New: from {date}, the waiting period is three months.';

/** Which text to use today: '' (no date set: the page as it is), 'soon' (the date is ahead) or 'on' (from that day). */
export const waitPhase = (three, day) => (!three ? '' : day < three ? 'soon' : 'on');
/**
 * The day someone who joins on this day is supported from (yyyy-mm-dd), worked out by waiting.js, the server's own rule. '' before the three
 * months: the Join page reads only that date (joinInfo.three), never whether the 30 days are on.
 */
export const joinFrom = (three, day) => (waitPhase(three, day) === 'on' ? waitEnd(day, { waitFrom: three, wait3From: three }) : '');
/** The text for a phase, or '' to leave the page's own. */
export const wordsFor = (x, phase) => (!phase ? '' : x.rule || x[phase] || '');
/** Every text here, for the translations test. */
export const ALL_WAIT_WORDS = [...SWAPS.flatMap((x) => [x.rule, x.soon, x.on, ...(x.more || [])]), ...Object.values(JOIN_WAIT), NEXT_STEP.soon, NEXT_STEP.on, LEAVING.soon, LEAVING.on, RULES_NEW_LINE].filter(Boolean);
/** The rules box as it reads with the three months, from its texts without them (for its hash, rules.RULES_THREE_HASH). */
export const rulesTexts = (texts) => texts.flatMap((t) => { const x = SWAPS.find((s) => s.rule && s.was === t); return x ? [x.rule, ...(x.more || [])] : [t]; });
