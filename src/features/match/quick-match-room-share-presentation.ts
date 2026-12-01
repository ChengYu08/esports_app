export interface QuickMatchRoomSharePriceData {
  maleUnitPrice?: number | string;
  femaleUnitPrice?: number | string;
  quantity?: number | string;
  billingUnitCode?: string;
  billingUnitName?: string;
  genderRequirement?: string;
  surchargeAmount?: number | string;
  discountAmount?: number | string;
  realPayAmount?: number | string;
}

// 与后端 BillingUnitCodeEnum 的基础计价单位一致。
const billingUnits = new Map([["HOUR", "小时"], ["ROUND", "局"], ["SERVICE", "次"]]);

function parseAmount(value: unknown): number | null {
  if ((typeof value !== "number" && typeof value !== "string") || (typeof value === "string" && !value.trim())) {
    return null;
  }
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

function formatAmount(value: number): string {
  return Number(value.toFixed(2)).toString();
}

function formatRange(min: number, max: number): string {
  return min === max ? formatAmount(min) : `${formatAmount(min)}～${formatAmount(max)}`;
}

/** 按消息中的原始派单快照渲染价格，活动零实付和男女不同价均保留原有含义。 */
export function formatQuickMatchRoomSharePrices(snapshot: QuickMatchRoomSharePriceData) {
  const unit = billingUnits.get(snapshot.billingUnitCode || "") || snapshot.billingUnitName || "";
  const quantity = parseAmount(snapshot.quantity);
  const prices: number[] = [];
  const male = parseAmount(snapshot.maleUnitPrice);
  const female = parseAmount(snapshot.femaleUnitPrice);
  if (male !== null && snapshot.genderRequirement !== "FEMALE") {
    prices.push(male);
  }
  if (female !== null && snapshot.genderRequirement !== "MALE") {
    prices.push(female);
  }
  const surcharge = parseAmount(snapshot.surchargeAmount) ?? 0;
  const discount = parseAmount(snapshot.discountAmount) ?? 0;
  const paid = parseAmount(snapshot.realPayAmount);
  let unitPriceText = "—";
  let totalAmountText = "—";
  if (prices.length) {
    const min = Math.min(...prices), max = Math.max(...prices);
    unitPriceText = `${formatRange(min, max)}钻石${unit ? `/${unit}` : ""}`;
    if (quantity !== null && quantity > 0) {
      totalAmountText = formatRange(min * quantity + surcharge, max * quantity + surcharge);
    }
  }
  if (paid !== null) {
    totalAmountText = formatAmount(paid + surcharge);
  }
  return {
    unitPriceText,
    quantityText: quantity !== null && quantity > 0 ? `${formatAmount(quantity)}${unit}` : "—",
    quantityLabel: snapshot.billingUnitCode === "HOUR" ? "时长" : "数量",
    surchargeText: surcharge > 0 ? `${formatAmount(surcharge)}钻石/人` : "无加价",
    discountText: discount > 0 ? `${formatAmount(discount)}钻石` : "",
    totalAmountText,
  };
}
