import { afterEach, describe, expect, it, vi } from "vitest";

import { uploadVideoToVod } from "@/features/circle/vod-upload";
import type { VodUploadSign } from "@/features/circle/circle-publish.api";

vi.mock("expo-file-system", () => ({
  File: class {
    async bytes() {
      return new Uint8Array([1, 2, 3]);
    }
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("uploadVideoToVod 取消", () => {
  it("直传过程中取消时不会提交 VOD", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const action = new URL(url).searchParams.get("Action");
        calls.push(action ?? "upload");
        return {
          ok: true,
          json: async () =>
            action === "ApplyUploadInfo"
              ? {
                  Result: {
                    Data: {
                      UploadAddress: {
                        StoreInfos: [{ Auth: "auth", StoreUri: "object" }],
                        UploadHosts: ["upload.example.com"],
                        SessionKey: "session",
                      },
                    },
                  },
                }
              : { Result: { Data: { Vid: "video-id" } } },
        };
      }),
    );

    class UploadXhr {
      status = 200;
      responseText = '{"success":0}';
      upload: { onprogress?: (event: { loaded: number }) => void } = {};
      onload?: () => void;
      onerror?: () => void;
      open() {}
      setRequestHeader() {}
      send() {
        this.upload.onprogress?.({ loaded: 3 });
        this.onload?.();
      }
    }
    vi.stubGlobal("XMLHttpRequest", UploadXhr);

    let cancelled = false;
    const sign: VodUploadSign = {
      accessKeyId: "ak",
      secretAccessKey: "sk",
      sessionToken: "token",
      currentTime: "2026-11-13T00:00:00Z",
      expiredTime: "2026-11-13T01:00:00Z",
      spaceName: "space",
      filename: "server-key.mp4",
    };

    await expect(
      uploadVideoToVod({
        uri: "file:///video.mp4",
        fileSize: 3,
        sign,
        onProgress: () => {
          cancelled = true;
        },
        cancelled: () => cancelled,
      }),
    ).rejects.toThrow("已取消上传");
    expect(calls).toEqual(["ApplyUploadInfo"]);
  });

  it("AbortSignal 取消时中止底层直传请求", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => ({
        ok: true,
        json: async () => ({
          Result: {
            Data: {
              UploadAddress: {
                StoreInfos: [{ Auth: "auth", StoreUri: "object" }],
                UploadHosts: ["upload.example.com"],
                SessionKey: "session",
              },
            },
          },
        }),
      })),
    );

    const controller = new AbortController();
    let abortCalled = false;
    class UploadXhr {
      status = 200;
      responseText = '{"success":0}';
      upload = {};
      onload?: () => void;
      onerror?: () => void;
      open() {}
      setRequestHeader() {}
      abort() {
        abortCalled = true;
      }
      send() {
        controller.abort();
      }
    }
    vi.stubGlobal("XMLHttpRequest", UploadXhr);

    const sign: VodUploadSign = {
      accessKeyId: "ak",
      secretAccessKey: "sk",
      sessionToken: "token",
      currentTime: "2026-11-13T00:00:00Z",
      expiredTime: "2026-11-13T01:00:00Z",
      spaceName: "space",
      filename: "server-key.mp4",
    };

    await expect(
      uploadVideoToVod({
        uri: "file:///video.mp4",
        fileSize: 3,
        sign,
        signal: controller.signal,
      }),
    ).rejects.toThrow("已取消上传");
    expect(abortCalled).toBe(true);
  });
});
