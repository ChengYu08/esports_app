import { describe, expect, it } from "vitest";

import {
  CIRCLE_FEED_QUERY_PREFIX,
  CIRCLE_PROFILE_QUERY_PREFIX,
  CIRCLE_SEARCH_RESULTS_QUERY_PREFIX,
  CIRCLE_USER_VIDEOS_QUERY_PREFIX,
} from "@/features/circle/circle-query-keys";

describe("盼友圈查询键前缀", () => {
  it("互动缓存前缀与各页面实际查询键一致", () => {
    expect(CIRCLE_FEED_QUERY_PREFIX).toEqual(["circle-feed"]);
    expect(CIRCLE_SEARCH_RESULTS_QUERY_PREFIX).toEqual(["circle-search-results"]);
    expect(CIRCLE_PROFILE_QUERY_PREFIX).toEqual(["profile-circle"]);
    expect(CIRCLE_USER_VIDEOS_QUERY_PREFIX).toEqual(["circle-user-videos"]);
  });
});
