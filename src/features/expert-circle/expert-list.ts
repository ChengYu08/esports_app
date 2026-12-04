import type { GodListItem } from "@/features/god/api/god.api";

export function getExpertKey(item: GodListItem): string {
  return `${item.clubId}:${item.userId}`;
}

/** 分页顺序变化时，同一圈子的大神只展示一次，保留首次出现的位置。 */
export function mergeExpertPages(
  pages: readonly { items: readonly GodListItem[] }[] | undefined,
): GodListItem[] {
  const experts = new Map<string, GodListItem>();
  for (const page of pages ?? []) {
    for (const item of page.items) {
      const key = getExpertKey(item);
      if (!experts.has(key)) {
        experts.set(key, item);
      }
    }
  }
  return Array.from(experts.values());
}
