import { describe, expect, it } from "vitest";

import { createCircleRequestSequence } from "@/features/circle/circle-request-sequence";

describe("盼友圈请求序列", () => {
  it("新请求开始后，旧请求不再是当前请求", () => {
    const sequence = createCircleRequestSequence();
    const first = sequence.begin();
    const second = sequence.begin();

    expect(sequence.isCurrent(first)).toBe(false);
    expect(sequence.isCurrent(second)).toBe(true);
  });

  it("取消后，当前上传请求失效", () => {
    const sequence = createCircleRequestSequence();
    const request = sequence.begin();

    sequence.cancel();

    expect(sequence.isCurrent(request)).toBe(false);
  });
});
