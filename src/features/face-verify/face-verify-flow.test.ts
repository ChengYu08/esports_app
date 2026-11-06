import { describe, expect, it } from "vitest";

import {
  faceResultFailureMessage,
  faceVerifyErrorMessage,
  sdkFailureMessage,
  shouldGuideRealName,
} from "./face-verify-flow";

describe("sdkFailureMessage", () => {
  it("reason 有值时直出", () => {
    expect(
      sdkFailureMessage({ code: 2006, success: false, reason: "活体检测未通过" }),
    ).toBe("活体检测未通过");
  });

  it("取消映射为中文说明", () => {
    expect(sdkFailureMessage({ code: 1003, success: false, reason: "" })).toBe(
      "已取消人脸认证",
    );
  });

  it("网络错误给出可行动提示", () => {
    expect(sdkFailureMessage({ code: 2002, success: false, reason: "" })).toBe(
      "网络连接失败，请检查网络后重试",
    );
  });

  it("未知响应码兜底为通用文案", () => {
    expect(sdkFailureMessage({ code: -1, success: false, reason: "" })).toBe(
      "人脸认证未通过，请重新认证",
    );
  });
});

describe("faceResultFailureMessage", () => {
  it("FAILED 直出服务端 message", () => {
    expect(
      faceResultFailureMessage({ status: "FAILED", message: "人脸比对不一致" }),
    ).toBe("人脸比对不一致");
  });

  it("FAILED 且 message 为 success 占位时使用兜底文案", () => {
    expect(
      faceResultFailureMessage({ status: "FAILED", message: "success" }),
    ).toBe("人脸认证未通过，请重新认证");
  });

  it("EXPIRED 提示过期", () => {
    expect(faceResultFailureMessage({ status: "EXPIRED" })).toBe(
      "人脸认证已过期，请重新认证",
    );
  });
});

describe("faceVerifyErrorMessage", () => {
  it("Error 实例取 message", () => {
    expect(faceVerifyErrorMessage(new Error("登录状态已失效，请重新登录"))).toBe(
      "登录状态已失效，请重新登录",
    );
  });

  it("非 Error 兜底为通用文案", () => {
    expect(faceVerifyErrorMessage("boom")).toBe("人脸认证失败，请稍后重试");
    expect(faceVerifyErrorMessage(undefined)).toBe("人脸认证失败，请稍后重试");
  });
});

describe("shouldGuideRealName", () => {
  it("缺二要素文案精确匹配", () => {
    expect(shouldGuideRealName("未进行实名认证")).toBe(true);
    expect(shouldGuideRealName("未完成三要素认证")).toBe(true);
  });

  it("包含匹配不通过（文档要求完全匹配）", () => {
    expect(shouldGuideRealName("未进行实名认证，请先完成实名")).toBe(false);
    expect(shouldGuideRealName("未完成人脸认证")).toBe(false);
    expect(shouldGuideRealName("")).toBe(false);
  });
});
