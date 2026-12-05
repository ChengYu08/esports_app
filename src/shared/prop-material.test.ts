import { expect, it } from "vitest";
import { resolvePropMaterial } from "./prop-material";

it("优先选择 SVGA 动画并保留静态回退", () => {
  expect(resolvePropMaterial({ coverUrl: " cover ", animationUrl: " animation.svga ", animationType: "SVGA" })).toEqual({ coverUrl: "cover", svgaUrl: "animation.svga", key: "animation.svga" });
});

it("静态、缺失和不支持的动画格式只使用静态素材", () => {
  expect(resolvePropMaterial({ coverUrl: "cover", animationUrl: "vap", animationType: "VAP" })).toEqual({ coverUrl: "cover", svgaUrl: undefined, key: "cover" });
  expect(resolvePropMaterial()).toEqual({ coverUrl: undefined, svgaUrl: undefined, key: undefined });
});

it("识别 VAP 双文件地址，同时保留已配置的静态封面优化", () => {
  const source = { type: "VAP", vapcJsonUrl: "https://example.com/a.json", vapcMp4Url: "https://example.com/a.mp4" };
  const coverUrl = "https://oss.yingbowl.com/test/bubble.png";
  const result = resolvePropMaterial(
    { coverUrl, animationType: "VAP", animationUrl: JSON.stringify(source) },
    { imageOptimization: {} },
  );
  expect(result).toEqual({
    coverUrl: `${coverUrl}?x-oss-process=image/resize,s_600,limit_1/format,webp/quality,Q_90`,
    svgaUrl: undefined,
    vapUrl: JSON.stringify(source),
    key: JSON.stringify(source),
  });
});

it("图片优化默认关闭，开启后保持原素材标识和动画地址", () => {
  const cover = "https://oss.yingbowl.com/test/bubble.png";
  const material = { coverUrl: cover, animationUrl: "animation.svga", animationType: "SVGA" };
  expect(resolvePropMaterial(material).coverUrl).toBe(cover);
  expect(resolvePropMaterial(material, { imageOptimization: {} })).toEqual({
    coverUrl: `${cover}?x-oss-process=image/resize,s_600,limit_1/format,webp/quality,Q_90`,
    svgaUrl: "animation.svga",
    key: "animation.svga",
  });
  expect(resolvePropMaterial({ coverUrl: cover }, { imageOptimization: { shortSide: 100, quality: 85 } })).toEqual({
    coverUrl: `${cover}?x-oss-process=image/resize,s_300,limit_1/format,webp/quality,Q_85`,
    svgaUrl: undefined,
    key: cover,
  });
});

it("不修改带参数、签名、其他来源和动态图片地址", () => {
  for (const cover of ["https://oss.yingbowl.com/a.png?token=123", "https://oss.yingbowl.com/a.png#part", "https://other.example/a.png", "https://oss.yingbowl.com/a.gif", "file:///a.png"]) {
    expect(resolvePropMaterial({ coverUrl: cover }, { imageOptimization: {} }).coverUrl).toBe(cover);
  }
});
