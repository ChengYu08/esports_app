import { describe, expect, it, vi } from "vitest";

import { syncCircleFollowCaches } from "@/features/circle/circle-follow-cache";

describe("syncCircleFollowCaches", () => {
  it("同步四类盼友圈缓存中的关注状态", () => {
    const setQueriesData = vi.fn();
    const queryClient = { setQueriesData };

    syncCircleFollowCaches({
      queryClient,
      postId: "post-1",
      followed: true,
    });

    expect(setQueriesData).toHaveBeenCalledTimes(4);
    const queryKeys = setQueriesData.mock.calls.map(
      ([options]) => options.queryKey,
    );
    expect(queryKeys).toEqual(
      expect.arrayContaining([
        ["circle-feed"],
        ["circle-search-results"],
        ["profile-circle"],
        ["circle-user-videos"],
      ]),
    );

    for (const [, update] of setQueriesData.mock.calls) {
      const data = {
        pages: [
          {
            list: [
              { id: "post-1", followed: false },
              { id: "post-2", followed: false },
            ],
          },
        ],
      };
      expect(update(data).pages[0].list).toEqual([
        { id: "post-1", followed: true },
        { id: "post-2", followed: false },
      ]);
    }
  });
});
