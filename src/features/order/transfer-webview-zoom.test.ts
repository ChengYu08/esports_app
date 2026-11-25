import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { CLUB_ADMIN_ZOOM_SCRIPT } from "./transfer-webview-zoom";

describe("俱乐部后台内嵌页面缩放", () => {
  it("替换后台禁止缩放的 viewport", () => {
    const setAttribute = vi.fn();
    const appendChild = vi.fn();
    const document = { querySelector: vi.fn(() => ({ setAttribute })), head: { appendChild } };
    runInNewContext(CLUB_ADMIN_ZOOM_SCRIPT, { document, window: { screen: { width: 384 } } });
    expect(setAttribute).toHaveBeenCalledWith("content", expect.stringContaining("user-scalable=yes"));
    expect(setAttribute).toHaveBeenCalledWith("content", expect.stringContaining("maximum-scale=5"));
    expect(setAttribute).toHaveBeenCalledWith("content", expect.stringContaining("width=1280, initial-scale=0.3, minimum-scale=0.1"));
    expect(appendChild).not.toHaveBeenCalled();
  });

  it("页面缺少 viewport 时创建后启用缩放", () => {
    const viewport = { name: "", setAttribute: vi.fn() };
    const document = { querySelector: vi.fn(() => null), createElement: vi.fn(() => viewport), head: { appendChild: vi.fn() } };
    runInNewContext(CLUB_ADMIN_ZOOM_SCRIPT, { document, window: { screen: { width: 384 } } });
    expect(document.head.appendChild).toHaveBeenCalledWith(viewport);
    expect(viewport.name).toBe("viewport");
    expect(viewport.setAttribute).toHaveBeenCalledWith("content", expect.stringContaining("user-scalable=yes"));
  });
});
