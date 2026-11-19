import type { RechargeConfig } from "@/features/mine/api/recharge.api";

const DEFAULT_RECHARGE_RATIO = "10";
const DEFAULT_MAX_RECHARGE_YUAN = 10000;

type AndroidCustomRechargeConfig = {
  ratioUnits: bigint;
  ratioScale: number;
  maxAmount: number;
};

export function getAndroidCustomRechargeConfig(
  config: RechargeConfig,
): AndroidCustomRechargeConfig | null {
  if (config.allowCustom === false) {
    return null;
  }

  const ratioText = String(config.rechargeRatio ?? "").trim();
  const ratio = Number(ratioText);
  const match = Number.isFinite(ratio) && ratio > 0
    ? ratioText.match(/^\+?(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i)
    : null;
  const [, whole = DEFAULT_RECHARGE_RATIO, fraction = "", exponent = "0"] = match ?? [];
  const maxAmount = Number(config.rechargeMaxAmount);

  return {
    // 保留十进制位，避免二进制浮点误差导致后端拒绝建单。
    ratioUnits: BigInt(whole + fraction),
    ratioScale: fraction.length - Number(exponent),
    maxAmount: Number.isFinite(maxAmount) && maxAmount > 0
      ? maxAmount
      : DEFAULT_MAX_RECHARGE_YUAN,
  };
}

export function getCustomRechargeStars(
  yuan: number,
  { ratioUnits, ratioScale }: AndroidCustomRechargeConfig,
): string {
  if (yuan === 0) {
    return "0";
  }

  const digits = (BigInt(yuan) * ratioUnits).toString();
  if (ratioScale <= 0) {
    return digits + "0".repeat(-ratioScale);
  }

  const padded = digits.padStart(ratioScale + 1, "0");
  const whole = padded.slice(0, -ratioScale);
  const fraction = padded.slice(-ratioScale).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}
