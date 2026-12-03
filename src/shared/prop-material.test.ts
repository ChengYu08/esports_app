import { expect, it } from "vitest";
import { resolvePropMaterial } from "./prop-material";

it("优先选择 SVGA 动画并保留静态回退", () => {
  expect(resolvePropMaterial({ coverUrl: " cover ", animationUrl: " animation.svga ", animationType: "SVGA" })).toEqual({ coverUrl: "cover", svgaUrl: "animation.svga", key: "animation.svga" });
});

it("静态、缺失和不支持的动画格式只使用静态素材", () => {
  expect(resolvePropMaterial({ coverUrl: "cover", animationUrl: "vap", animationType: "VAP" })).toEqual({ coverUrl: "cover", svgaUrl: undefined, key: "cover" });
  expect(resolvePropMaterial()).toEqual({ coverUrl: undefined, svgaUrl: undefined, key: undefined });
});
