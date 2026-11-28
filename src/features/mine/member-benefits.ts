import type { MemberBenefit, MemberBenefits } from "./api/member.api";

/** 带解锁等级标记的权益（分组计算后补充，值为全量目录索引，恰好等于 V 序号） */
export type MemberBenefitItem = MemberBenefit & { unlockLevel?: number };

/**
 * 「某用户 × 某等级」权益列表的缓存键。会员卡片、会员页的当前等级/下一等级/锁定等级
 * 视图共用同一份缓存：同一等级的权益只请求一次，切换等级时直接命中。
 */
export function memberBenefitsQueryKey(
  userId: string | undefined,
  gradeId: string | number,
): readonly [string, string | undefined, string] {
  return ["member-benefits", userId, String(gradeId)] as const;
}

/**
 * 会员等级 id 校验与归一（同 PC 端 memberId）：
 * 数字必须是安全整数，字符串必须为正整数。
 */
export function memberId(value: string | number): string {
  if (typeof value === "number" && !Number.isSafeInteger(value)) {
    throw new Error("会员等级标识精度异常，请联系服务端");
  }
  const id = String(value);
  if (!/^[1-9]\d*$/.test(id)) {
    throw new Error("会员等级标识无效");
  }
  return id;
}

/** 财富千分位格式化（同 PC 端 formatMemberPoints，保留小数并去尾零） */
export function formatMemberPoints(value: string): string {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) {
    return value;
  }
  const whole = match[1].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fraction = match[2]?.replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

/** 以整数计算进度百分比，避免大数浮点精度丢失（同 PC 端 memberProgressPercent），返回 0-100 */
export function memberProgressPercent(total: string, required: string): number | null {
  const parse = (value: string): bigint | null => {
    const match = /^(\d+)(?:\.(\d{1,4}))?$/.exec(value);
    if (!match) {
      return null;
    }
    return BigInt(match[1]) * 10000n + BigInt((match[2] || "").padEnd(4, "0"));
  };
  const amount = parse(total);
  const target = parse(required);
  if (amount === null || target === null || target === 0n) {
    return null;
  }
  if (amount >= target) {
    return 100;
  }
  return Number((amount * 10000n) / target) / 100;
}

/**
 * 锁定权益分组（同 PC 端 groupLockedBenefits）：
 * 按当前已拥有权益与后续等级权益，计算各等级首次新增的权益。
 * future 首元素即选中等级：新增项进 gradeBenefits（“选中等级可解锁新权益”），
 * 更高等级的新增项进 otherBenefits（“更高等级可解锁”）。
 */
export function groupLockedBenefits(
  current: MemberBenefits,
  future: MemberBenefits[],
  selectedGradeIndex: number,
): MemberBenefits {
  const seen = new Set(current.gradeBenefits.map((benefit) => String(benefit.id)));
  const groups: MemberBenefits = { gradeBenefits: [], otherBenefits: [] };
  future.forEach((data, index) => {
    for (const benefit of data.gradeBenefits) {
      const id = String(benefit.id);
      if (seen.has(id)) {
        continue;
      }
      seen.add(id);
      const item: MemberBenefitItem = { ...benefit, unlockLevel: selectedGradeIndex + index };
      if (index === 0) {
        groups.gradeBenefits.push(item);
      } else {
        groups.otherBenefits.push(item);
      }
    }
  });
  return groups;
}
