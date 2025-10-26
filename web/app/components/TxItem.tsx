export function TxItem({ from, to, amount, status }: { from: string; to: string; amount: string; status: string }) {
  return (
    <div style={{ display: "flex", gap: 8, padding: 8, borderBottom: "1px solid #eee" }}>
      <span style={{ minWidth: 80 }}>{status}</span>
      <span style={{ flex: 1 }}>{from} → {to}</span>
      <span>{amount}</span>
    </div>
  );
}


