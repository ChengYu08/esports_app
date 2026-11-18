/** 空值表示不加价；有效加价为 10 至 100 万钻石，最多两位小数。 */
export function isValidSurcharge(value: string, optional = false): boolean {
  if (optional && value === "") {
    return true;
  }
  const amount = Number(value);
  return /^\d+(\.\d{1,2})?$/.test(value) && amount >= 10 && amount <= 1000000;
}

export function addSurcharge(base: number, surcharge: number): number {
  return Math.round((base + surcharge) * 100) / 100;
}
/** 过滤输入法或粘贴带入的非金额字符，金额范围仍由提交校验处理。 */
export function filterSurchargeInput(value: string): string {
  return value.replace(/[^0-9.]/g, "");
}

