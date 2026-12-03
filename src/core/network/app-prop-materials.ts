/** 将接口中会员道具的分端素材映射到 App 使用的统一字段。 */
export function selectAppPropMaterials(value: unknown): void {
  if (Array.isArray(value)) {
    value.forEach(selectAppPropMaterials);
    return;
  }
  if (value === null || typeof value !== "object") {
    return;
  }
  const record = value as Record<string, unknown>;
  if ((record.propId != null || record.propResourceId != null) && ["coverUrl", "animationUrl", "animationType", "appCoverUrl", "appAnimationUrl", "appAnimationType"].some((key) => key in record)) {
    record.coverUrl = record.appCoverUrl ?? null;
    record.animationUrl = record.appAnimationUrl ?? null;
    record.animationType = record.appAnimationType ?? null;
  }
  Object.values(record).forEach(selectAppPropMaterials);
}
