import type { CardId, PanxiangCard } from "./panxiang-card.api";

export type CardPayment = {
  userCardId: CardId;
  cardName: string;
  bgUrl?: string | null;
  textColor?: string | null;
  discountText?: string | null;
  balance: number;
  payableAmount: number;
};

export function diamond(value: number | string | null | undefined) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function cardTextColor(value: string | null | undefined) {
  return value && /^#[0-9a-f]{6}$/i.test(value) ? value : "#FFFFFF";
}

export const RECHARGE_AMOUNT_DIGITS = 10;

export function cardRechargeInput(value: string) {
  return value.replace(/[^0-9]/g, "").slice(0, RECHARGE_AMOUNT_DIGITS);
}

export function canRechargeCard(card: PanxiangCard) {
  return card.userCardId != null && card.status === "ACTIVE" && card.allowRecharge === true && Number(card.onShelf) === 1;
}

export function isCardPaymentAvailable(card: CardPayment) {
  return card.balance >= card.payableAmount;
}

export function getCardPaymentOptions(cards: PanxiangCard[], total: number): CardPayment[] {
  if (total <= 0) {
    return [];
  }
  return cards.flatMap((card) => {
    if (card.status !== "ACTIVE" || card.userCardId == null) {
      return [];
    }
    const balance = diamond(card.balance);
    const rate = diamond(card.discountRate);
    const payableAmount = rate > 0 ? Math.round(total * rate * 10) / 100 : total;
    return [{
      userCardId: card.userCardId,
      cardName: card.cardName,
      bgUrl: card.bgUrl,
      textColor: card.textColor,
      discountText: card.discountText?.trim() || (rate > 0 ? `下单享受${rate}折优惠` : undefined),
      balance,
      payableAmount,
    }];
  }).sort((first, second) => {
    const firstAvailable = isCardPaymentAvailable(first);
    const secondAvailable = isCardPaymentAvailable(second);
    if (firstAvailable !== secondAvailable) {
      return firstAvailable ? -1 : 1;
    }
    return first.payableAmount - second.payableAmount || second.balance - first.balance;
  });
}
