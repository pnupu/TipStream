import type { SignedTip } from "./types";

const q: SignedTip[] = [];
export const enqueue = (t: SignedTip) => q.push(t);
export const takeUpTo = (n: number) => q.splice(0, Math.min(n, q.length));


