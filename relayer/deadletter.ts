export type DeadLetter = {
  reason: string;
  batchSize: number;
  at: number;
};

const dead: DeadLetter[] = [];

export function pushDead(reason: string, batchSize: number): void {
  dead.push({ reason, batchSize, at: Date.now() });
  if (dead.length > 1000) dead.shift();
}

export function listDead(): DeadLetter[] {
  return [...dead];
}


