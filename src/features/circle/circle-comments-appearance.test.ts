import { createRequire } from "node:module";
import { expect, it, vi } from "vitest";

vi.mock("@/core/network/api-client", () => ({ apiClient: vi.fn() }));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));

it("评论与回复使用各自接口返回的装扮", async () => {
  const extensions = createRequire(import.meta.url).extensions as unknown as Record<string, (module: { exports: unknown }) => void>;
  const previous = extensions[".png"];
  extensions[".png"] = (module) => { module.exports = 1; };
  try {
    const { apiClient } = await import("@/core/network/api-client");
    const { fetchCircleCommentPage } = await import("./circle-comments.api");
    const appearance = { avatarFrame: { propId: "16" }, badges: [{ propId: "2" }] };
    vi.mocked(apiClient).mockResolvedValueOnce({ code: "SUCCESS", data: { list: [{ id: "1", authorInfo: { id: "5", appearance }, childComments: [{ id: "2", authorInfo: { id: "6", appearance: { avatarFrame: null, badges: [] } } }] }] } });
    const page = await fetchCircleCommentPage({ videoId: "1", cursor: null });
    expect(page.list[0].appearance).toEqual(appearance);
    expect(page.list[0].replies[0].appearance).toEqual({ avatarFrame: null, badges: [] });
  } finally {
    if (previous) {
      extensions[".png"] = previous;
    } else {
      delete extensions[".png"];
    }
  }
});
