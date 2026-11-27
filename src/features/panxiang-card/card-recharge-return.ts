let sequence = 0;
let pending: { id: string; delivered: boolean } | undefined;

export function startCardRecharge() {
  const id = String(++sequence);
  pending = { id, delivered: false };
  return id;
}

export function confirmCardRechargeDelivery(id: string | undefined) {
  if (pending && pending.id === id) {
    pending.delivered = true;
  }
}

export function consumeCardRechargeDelivery(id: string) {
  if (!pending || pending.id !== id) {
    return false;
  }
  const { delivered } = pending;
  pending = undefined;
  return delivered;
}
