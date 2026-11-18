import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const videoRoot = path.resolve("node_modules/react-native-video");

describe("播放器原生首帧事件契约", () => {
  it("Android 仅在真实首帧渲染完成后发送显示就绪事件", () => {
    const source = readFileSync(path.join(videoRoot, "android/src/main/java/com/twg/video/hybrids/videoplayer/HybridVideoPlayer.kt"), "utf8");
    expect(source).toMatch(/override fun onRenderedFirstFrame\(\)\s*\{\s*eventEmitter\.onReadyToDisplay\(\)/);
    expect(source.match(/eventEmitter\.onReadyToDisplay\(\)/g)).toHaveLength(1);
  });

  it("iOS 绑定已预加载的画面时也报告现有首帧", () => {
    const source = readFileSync(path.join(videoRoot, "ios/view/VideoComponentViewObserver.swift"), "utf8");
    expect(source).toContain("observe(\\.isReadyForDisplay, options: [.initial, .new])");
  });
});
