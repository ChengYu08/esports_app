type GiftPerformanceSample = {
  phase: "resource" | "prepare" | "first-frame";
  durationMs: number;
  cache?: "memory" | "disk" | "network";
  prewarmed?: boolean;
};
const samples: (GiftPerformanceSample & { recordedAt: number })[] = [];

/** 有界诊断记录；不记录用户、订单、鉴权信息和素材签名 URL。 */
export function recordGiftPerformance(sample: GiftPerformanceSample) {
  if (!Number.isFinite(sample.durationMs) || sample.durationMs < 0) {
    return;
  }
  samples.push({ ...sample, recordedAt: Date.now() });
  if (samples.length > 60) {
    samples.shift();
  }
  if (typeof __DEV__ !== "undefined" && __DEV__) {
    console.debug("[gift-performance]", sample);
  }
}

export function getGiftPerformanceSamples() {
  return samples.map((sample) => ({ ...sample }));
}
