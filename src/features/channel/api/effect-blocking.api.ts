import { apiClient } from "@/core/network/api-client";

export const EFFECT_BLOCK_ITEMS = ["giftBanner", "giftTrajectory", "giftAnimation", "entryEffect", "mountAnimation"] as const;
export type EffectBlockItem = typeof EFFECT_BLOCK_ITEMS[number];
export type EffectBlocking = { eligible: boolean; enabled: boolean; items: Record<EffectBlockItem, boolean> };
type Envelope<T> = { code?: string; info?: string; data?: T };

function requireData<T>(response: Envelope<T>, message: string): T {
  if (response.code !== "SUCCESS" || response.data == null) {
    throw new Error(response.info || message);
  }
  return response.data;
}

function parseSettings(value: EffectBlocking | undefined): EffectBlocking {
  if (!value || typeof value.eligible !== "boolean" || typeof value.enabled !== "boolean" || !value.items || EFFECT_BLOCK_ITEMS.some((item) => typeof value.items[item] !== "boolean")) {
    throw new Error("特效屏蔽设置数据不完整");
  }
  return value;
}

export async function fetchEffectBlocking(token: string, signal?: AbortSignal): Promise<EffectBlocking> {
  const response = await apiClient<Envelope<{ effectBlocking?: EffectBlocking }>>("/client/v1/member/getPrivileges", { token, signal });
  return parseSettings(requireData(response, "特效屏蔽设置加载失败").effectBlocking);
}

export async function setEffectBlocking(token: string, enabled: boolean): Promise<void> {
  const response = await apiClient<Envelope<{ privilegeCode: string; enabled: boolean }>>("/client/v1/member/setPrivilege", {
    method: "POST", token, body: { privilegeCode: "BLOCK_EFFECTS", enabled },
  });
  const result = requireData(response, "特效屏蔽设置保存失败");
  if (result.privilegeCode !== "BLOCK_EFFECTS" || result.enabled !== enabled) {
    throw new Error("特效屏蔽设置保存结果不完整");
  }
}

export async function setEffectBlockingItem(token: string, item: EffectBlockItem, blocked: boolean): Promise<EffectBlocking> {
  const response = await apiClient<Envelope<EffectBlocking>>("/client/v1/member/effect-blocking/item", {
    method: "POST", token, body: { item, blocked },
  });
  return parseSettings(requireData(response, "特效屏蔽设置保存失败"));
}
