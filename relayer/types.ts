export type SignedTip = {
  from: `0x${string}`;
  to: `0x${string}`;
  token: `0x${string}`;
  amount: bigint; // wei
  nonceId: bigint;
  deadline: bigint; // unix
  signature: `0x${string}`;
};


