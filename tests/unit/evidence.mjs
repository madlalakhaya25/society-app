// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The evidence every one of Claude's proposals must send since 2.105.0 (proposals.js cleanProof), as the tests send it.
export const PROOF = Object.freeze({ agrees: ['amount', 'date'], sure: 'certain', rival: 'none found' });
/** One Claude is not certain of: opened and decided on its own, never with others. */
export const LIKELY = Object.freeze({ agrees: ['amount'], sure: 'likely', rival: Object.freeze({ what: 'P-0900', why: 'same amount and date' }) });
