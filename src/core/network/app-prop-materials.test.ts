import { describe, expect, it } from "vitest";
import { selectAppPropMaterials } from "./app-prop-materials";

describe("会员道具 App 素材", () => {
  it("将背包、权益和用户装扮的素材映射为 App 资源", () => {
    const data = { appearance: { badges: [{ propId: "1", coverUrl: "pc", appCoverUrl: "app" }] }, records: [{ propId: "2", animationUrl: "pc.svga", animationType: "SVGA", appAnimationUrl: "app.vap", appAnimationType: "VAP" }], benefit: { propResourceId: "3", coverUrl: "pc", appCoverUrl: "app" }, gift: { coverUrl: "gift" } };
    selectAppPropMaterials(data);
    expect(data.appearance.badges[0].coverUrl).toBe("app");
    expect(data.records[0]).toMatchObject({ animationUrl: "app.vap", animationType: "VAP" });
    expect(data.benefit.coverUrl).toBe("app");
    expect(data.gift.coverUrl).toBe("gift");
  });

  it("App 素材未配置时不使用 PC 素材", () => {
    const item = { propId: "1", coverUrl: "pc", animationUrl: "pc.svga", animationType: "SVGA" };
    selectAppPropMaterials(item);
    expect(item).toMatchObject({ coverUrl: null, animationUrl: null, animationType: null });
  });
});
