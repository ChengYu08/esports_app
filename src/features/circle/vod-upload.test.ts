import { afterEach, describe, expect, it, vi } from "vitest";

import { uploadVideoToVod } from "@/features/circle/vod-upload";
import type { VodUploadSign } from "@/features/circle/circle-publish.api";
import { crc32Hex } from "@/features/circle/vod-sign";

vi.mock("expo-file-system", () => ({
  File: class {
    async bytes() {
      return new Uint8Array([1, 2, 3]);
    }
    readableStream() {
      return new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(5 * 1024 * 1024).fill(1));
          controller.enqueue(new Uint8Array(5 * 1024 * 1024).fill(2));
          controller.enqueue(new Uint8Array([3, 4, 5]));
          controller.close();
        },
      });
    }
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("uploadVideoToVod", () => {
  it("大视频分片合并带正文类型，Android 网络层可以发送完整上传请求", async () => {
    const requests: { url: string; headers: Record<string, string>; body: unknown }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
      ok: true,
      json: async () => new URL(url).searchParams.get("Action") === "ApplyUploadInfo"
        ? { Result: { Data: { UploadAddress: {
          StoreInfos: [{ Auth: "tos-auth", StoreUri: "object-key" }],
          UploadHosts: ["upload.example.com"],
          SessionKey: "session-key",
        } } } }
        : { Result: { Data: { Vid: "large-video-id" } } },
    })));

    class AndroidUploadXhr {
      status = 200;
      responseText = "";
      upload = {};
      onload?: () => void;
      url = "";
      headers: Record<string, string> = {};
      open(_method: string, url: string) { this.url = url; }
      setRequestHeader(name: string, value: string) { this.headers[name.toLowerCase()] = value; }
      send(body?: unknown) {
        requests.push({ url: this.url, headers: this.headers, body });
        // 模拟 RN Android NetworkingModule：有请求体却没有类型时，请求不会发出。
        if (body !== undefined && !this.headers["content-type"]) {
          throw new Error("Payload is set but no content-type header specified");
        }
        this.responseText = this.url.endsWith("?uploads")
          ? '{"success":0,"payload":{"uploadID":"upload-id"}}'
          : '{"success":0}';
        this.onload?.();
      }
    }
    vi.stubGlobal("XMLHttpRequest", AndroidUploadXhr);
    const sign: VodUploadSign = {
      accessKeyId: "ak", secretAccessKey: "sk", sessionToken: "token",
      currentTime: "2026-11-16T00:00:00Z", expiredTime: "2026-11-16T01:00:00Z",
      spaceName: "space", filename: "server-key.mp4",
    };
    const onProgress = vi.fn();
    await expect(uploadVideoToVod({
      uri: "file:///large-video.mp4", fileSize: 10 * 1024 * 1024 + 3, sign, onProgress,
    })).resolves.toBe("large-video-id");

    expect(requests).toHaveLength(5);
    expect(requests[0].body).toBeUndefined();
    const parts = requests.slice(1, 4);
    for (const [index, part] of parts.entries()) {
      expect(new URL(part.url).searchParams.get("partNumber")).toBe(String(index + 1));
      expect(part.headers["content-type"]).toBe("application/octet-stream");
      expect(part.headers["content-crc32"]).toBe(crc32Hex(part.body as Uint8Array));
    }
    const merge = requests[4];
    expect(merge.headers["content-type"]).toBe("text/plain");
    expect(merge.body).toBe(parts.map((part, index) => `${index + 1}:${crc32Hex(part.body as Uint8Array)}`).join(","));
    expect(onProgress).toHaveBeenLastCalledWith(100);
  });

  it("按 VOD 接口契约完成小视频直传", async () => {
    const calls: { url: string; method: string; body?: string; headers?: HeadersInit }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      const parsed = new URL(url);
      calls.push({
        url,
        method: init.method ?? "GET",
        body: init.body as string | undefined,
        headers: init.headers,
      });
      if (parsed.searchParams.get("Action") === "ApplyUploadInfo") {
        return {
          ok: true,
          json: async () => ({
            Result: { Data: { UploadAddress: {
              StoreInfos: [{ Auth: "tos-auth", StoreUri: "object-key" }],
              UploadHosts: ["upload.example.com"],
              SessionKey: "session-key",
            } } },
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({ Result: { Data: { Vid: "video-id" } } }),
      };
    }));

    class UploadXhr {
      status = 200;
      responseText = '{"success":0}';
      upload: { onprogress?: (event: { loaded: number }) => void } = {};
      onload?: () => void;
      open() {}
      setRequestHeader() {}
      send() {
        this.upload.onprogress?.({ loaded: 3 });
        this.onload?.();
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
      handlerTemplateId: "workflow",
    };
    const vid = await uploadVideoToVod({ uri: "file:///video.mp4", fileSize: 3, sign });

    expect(vid).toBe("video-id");
    const apply = new URL(calls[0].url);
    expect(calls[0].method).toBe("GET");
    expect(apply.searchParams.get("FileType")).toBe("video");
    expect(apply.searchParams.get("FileName")).toBe("server-key.mp4");
    const commit = new URL(calls[1].url);
    expect(calls[1].method).toBe("POST");
    expect(commit.searchParams.get("SessionKey")).toBeNull();
    expect((calls[1].headers as Record<string, string>)["Content-Type"]).toBe(
      "application/x-www-form-urlencoded",
    );
    const body = new URLSearchParams(calls[1].body);
    expect(body.get("SessionKey")).toBe("session-key");
    expect(JSON.parse(body.get("Functions") ?? "[]")).toEqual([
      { Name: "StartWorkflow", Input: { TemplateId: "workflow" } },
    ]);
  });
});
