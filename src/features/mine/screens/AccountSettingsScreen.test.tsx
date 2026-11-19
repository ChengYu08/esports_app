import { createRequire } from "node:module";
import type { ElementType, ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { updateProfile } = vi.hoisted(() => ({ updateProfile: vi.fn() }));

vi.mock("@esports/auth", () => ({
  useAuthStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      accessToken: "token",
      clearSession: vi.fn(),
      setSession: vi.fn(),
      user: { id: "10", nickname: "原昵称", gender: 0, signature: "" },
    }),
}));
vi.mock("@fluentui/react-native-icons", () => ({ ChevronRight16Regular: "Icon" }));
vi.mock("expo-router", () => ({ router: { back: vi.fn(), push: vi.fn(), replace: vi.fn() } }));
vi.mock("react-native", () => ({
  Modal: ({ visible, children }: { visible: boolean; children: ReactNode }) => visible ? <>{children}</> : null,
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  StyleSheet: { absoluteFill: {}, create: <T,>(styles: T) => styles },
  Switch: "Switch",
  Text: "Text",
  TextInput: "TextInput",
  View: "View",
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock("@/core/storage/storage", () => ({
  storage: { get: vi.fn(async () => null), set: vi.fn(async () => undefined) },
}));
vi.mock("@/features/auth/client-auth-flow", () => ({ toAuthUser: vi.fn() }));
vi.mock("@/features/auth/client-auth.api", () => ({
  clientAuthApi: { updateProfile },
}));
vi.mock("@/features/auth/oss-upload", () => ({ uploadClientObject: vi.fn() }));
vi.mock("@/features/auth/session-persistence", () => ({
  clearAuthSession: vi.fn(),
  saveAuthSession: vi.fn(),
}));
vi.mock("@/features/auth/sign-out", () => ({ getLogoutConfirmMessage: () => "退出登录？" }));
vi.mock("@/features/message/action-command/action-command-handlers", () => ({
  clearActionCommandAccountState: vi.fn(),
}));
vi.mock("@/features/message/message-store", () => ({
  messageStore: { getState: () => ({ reset: vi.fn(async () => undefined) }) },
}));
vi.mock("@/features/mine/components/RealNameVerificationSheet", () => ({
  RealNameVerificationSheet: () => null,
}));
vi.mock("@/shared/media-picker/media-picker-session", () => ({ beginMediaPick: vi.fn() }));
vi.mock("@/shared/ui/AppPrompt", () => ({ AppPrompt: "AppPrompt" }));
vi.mock("@/shared/ui/BottomSheet", () => ({
  BottomSheet: ({ visible, children, overlay }: { visible: boolean; children: ReactNode; overlay?: ReactNode }) =>
    visible ? <>{children}{overlay}</> : null,
}));
vi.mock("@/shared/ui/CachedImage", () => ({ CachedImage: "Image" }));
vi.mock("@/shared/ui/ScreenHeader", () => ({ ScreenHeader: "ScreenHeader" }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const nodeRequire = createRequire(import.meta.url);
nodeRequire.extensions[".png"] = (loadedModule) => {
  loadedModule.exports = 1;
};

const { default: AccountSettingsScreen } = await import("./AccountSettingsScreen");
const { AppConfirmHost } = await import("@/shared/ui/AppConfirmHost");
const { useAppConfirm } = await import("@/shared/ui/app-confirm");
const PressableHost = "Pressable" as unknown as ElementType;
const TextHost = "Text" as unknown as ElementType;
const TextInputHost = "TextInput" as unknown as ElementType;
const AppPromptHost = "AppPrompt" as unknown as ElementType;
let renderer: ReactTestRenderer | undefined;

function findButton(label: string) {
  return renderer!.root.findAllByType(PressableHost).find((node) =>
    node.findAllByType(TextHost).some((text) => text.props.children === label),
  )!;
}

beforeEach(() => {
  updateProfile.mockReset();
  useAppConfirm.getState().settle(false);
});

afterEach(async () => {
  await act(async () => {
    renderer?.unmount();
  });
  renderer = undefined;
  useAppConfirm.getState().settle(false);
});

describe("账号编辑弹层提示", () => {
  it("昵称校验失败在当前 BottomSheet 内提示", async () => {
    await act(async () => {
      renderer = create(<><AccountSettingsScreen /><AppConfirmHost /></>);
    });
    await act(async () => {
      findButton("昵称").props.onPress();
    });
    await act(async () => {
      renderer!.root.findByType(TextInputHost).props.onChangeText("");
    });
    await act(async () => {
      findButton("保存").props.onPress();
    });

    const prompt = renderer!.root
      .findAllByType(AppPromptHost)
      .find((item) => item.props.visible);
    expect(prompt?.props.inline).toBe(true);
    expect(prompt?.props.message).toBe("昵称不能为空");
    expect(useAppConfirm.getState().options).toBeNull();
  });
});
