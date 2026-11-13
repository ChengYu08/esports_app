import { expect, it } from "vitest";
import { createHorizontalSwipeLock } from "./horizontal-swipe-lock";

it("仅在最后一个触摸区域释放后恢复分页", () => {
  const lock = createHorizontalSwipeLock();
  const first = Symbol("first");
  const second = Symbol("second");
  expect(lock.acquire(first)).toBe(true);
  expect(lock.acquire(second)).toBe(false);
  expect(lock.release(Symbol("unrelated"))).toBe(false);
  expect(lock.release(first)).toBe(false);
  expect(lock.release(second)).toBe(true);
});
