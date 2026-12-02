import { expect, it } from "vitest";
import { createMemberSnapshotEvents } from "./member-snapshot-events";

it("在途快照及五秒缓存不能覆盖已收到的离房事件", () => {
  const events = createMemberSnapshotEvents();
  events.record([{ userId: "2", actionType: 2 }], 10_000);
  expect(events.apply(["1", "2"], 9000)).toEqual(["1"]);
  expect(events.apply(["1", "2"], 14_999)).toEqual(["1"]);
  expect(events.apply(["1", "2"], 15_001)).toEqual(["1", "2"]);
});

it("后到的重新入房优先，未知事件和其他实例不改变快照", () => {
  const events = createMemberSnapshotEvents();
  events.record([{ userId: "2", actionType: 2 }], 10_000);
  events.record([{ userId: "2", actionType: 1 }, { userId: "1", actionType: 7 }], 11_000);
  expect(events.apply(["1"], 9000)).toEqual(["1", "2"]);
  expect(createMemberSnapshotEvents().apply(["1"], 9000)).toEqual(["1"]);
});
