import { describe, expect, it, vi } from "vitest";

import { createFaceVerifyContract } from "./face-verify.contract";

const successEnvelope = <T>(data: T) => ({
  success: true,
  code: "SUCCESS",
  data,
});

const failureEnvelope = (info: string) => ({
  success: false,
  code: "UNKNOWN",
  info,
});

function createMockRequester() {
  const requester = vi.fn();
  return { requester, contract: createFaceVerifyContract(requester) };
}

describe("createFaceVerifyContract", () => {
  it("faceVerifyStart 携带 token、action 包体与默认 scene/clientType", async () => {
    const { requester, contract } = createMockRequester();
    requester.mockResolvedValue(
      successEnvelope({
        certifyId: "certify-1",
        certifyUrl: null,
        clientType: "ANDROID",
        status: "INIT",
      }),
    );

    const result = await contract.faceVerifyStart("token-1", {
      metaInfo: "meta-json",
    });

    expect(result).toEqual({
      certifyId: "certify-1",
      certifyUrl: null,
      clientType: "ANDROID",
      status: "INIT",
    });
    expect(requester).toHaveBeenCalledWith("/client/v1/user/face/enroll/start", {
      method: "POST",
      token: "token-1",
      body: {
        action: {
          metaInfo: "meta-json",
          businessScene: "ACTIVITY",
          clientType: "ANDROID",
        },
      },
    });
  });

  it("faceVerifyStart 支持自定义 businessScene", async () => {
    const { requester, contract } = createMockRequester();
    requester.mockResolvedValue(
      successEnvelope({ certifyId: "c", status: "INIT" }),
    );

    await contract.faceVerifyStart("token-1", {
      metaInfo: "meta-json",
      businessScene: "OTHER",
    });

    const body = requester.mock.calls[0][1].body as {
      action: Record<string, string>;
    };
    expect(body.action.businessScene).toBe("OTHER");
  });

  it("iOS 发起认证时携带 IOS 客户端类型", async () => {
    const { requester, contract } = createMockRequester();
    requester.mockResolvedValue(successEnvelope({ certifyId: "c", status: "INIT" }));
    await contract.faceVerifyStart("token", { metaInfo: "meta", clientType: "IOS" });
    expect(requester.mock.calls[0][1].body.action.clientType).toBe("IOS");
  });

  it("faceVerifyResult 携带 certifyId", async () => {
    const { requester, contract } = createMockRequester();
    requester.mockResolvedValue(
      successEnvelope({ status: "PASSED", subCode: "200" }),
    );

    const result = await contract.faceVerifyResult("token-1", "certify-1");

    expect(result).toEqual({ status: "PASSED", subCode: "200" });
    expect(requester).toHaveBeenCalledWith(
      "/client/v1/user/face/enroll/result",
      {
        method: "POST",
        token: "token-1",
        body: { action: { certifyId: "certify-1" } },
      },
    );
  });

  it("业务失败时直出服务端 info 文案", async () => {
    const { requester, contract } = createMockRequester();
    requester.mockResolvedValue(failureEnvelope("人脸认证操作过于频繁，请稍后再试"));

    await expect(contract.faceVerifyStart("token-1", { metaInfo: "m" })).rejects.toThrow(
      "人脸认证操作过于频繁，请稍后再试",
    );
  });

  it("成功包络缺失 data 时报响应数据缺失", async () => {
    const { requester, contract } = createMockRequester();
    requester.mockResolvedValue(successEnvelope(undefined));

    await expect(contract.faceVerifyResult("token-1", "c")).rejects.toThrow(
      "响应数据缺失，请稍后重试",
    );
  });
});
