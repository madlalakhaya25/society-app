// Copyright (c) 2026 Khaya Madlala. All rights reserved.
/** The app writes a day in another year with its year ("Sun, 20 Dec 2026" read in 2027). What stands after such a day in this year: '' or ' 2026'. */
export const yr = (year) => (new Date().getFullYear() === year ? '' : ` ${year}`);
