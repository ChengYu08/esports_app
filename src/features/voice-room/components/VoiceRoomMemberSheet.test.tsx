import { createRequire } from "node:module";
import type { ElementType, ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mutateKick, mutationCallbacks, toggleFollow } = vi.hoisted(() => ({
  mutateKick: vi.fn(),
  toggleFollow: vi.fn(),
  mutationCallbacks: {
    onError: null as ((error: Error) => void) | null,
  },
}));

vi.mock("@esports/auth", () => ({
  useAuthStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ accessToken: "token", user: { id: "10" } }),
}));
vi.mock("@fluentui/react-native-icons", () => ({
  Dismiss16Regular: "Icon",
}));
vi.mock("@tanstack/react-query", () => ({
  useMutation: ({ onError }: { onError: (error: Error) => void }) => {
    mutationCallbacks.onError = onError;
    return { isPending: false, mutate: mutateKick };
  },
  useQueries: () => [],
}));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("react-native", () => ({
  ActivityIndicator: "ActivityIndicator",
  InteractionManager: { runAfterInteractions: (callback: () => void) => callback() },
  Platform: { OS: "ios" },
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  StyleSheet: { create: <T,>(styles: T) => styles, absoluteFill: {} },
  Text: "Text",
  View: "View",
  useWindowDimensions: () => ({ height: 800, width: 400 }),
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock("@/features/mine/api/profile.api", () => ({
  fetchProfileGameDetail: vi.fn(),
}));
vi.mock("@/features/mine/components/CompanionOrderSheet", () => ({
  CompanionOrderSheet: () => null,
}));
vi.mock("@/features/mine/components/StarPaymentSheet", () => ({
  StarPaymentSheet: () => null,
}));
vi.mock("@/features/mine/hooks/use-profile-data", () => ({
  useProfileDetail: () => ({
    data: { nickname: "普通成员", games: [] },
    isError: false,
    isPending: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("@/features/mine/hooks/use-user-follow", () => ({
  useToggleUserFollow: () => ({ isPending: false, mutateAsync: toggleFollow }),
  useUserFollowState: () => ({
    data: { followed: false },
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("@/features/order/notify-order-paid", () => ({
  afterOrderPaidOpenChat: vi.fn(),
}));
vi.mock("@/features/order/order-query", () => ({
  invalidateOrderQueries: vi.fn(),
}));
vi.mock("@/shared/navigation/require-login", () => ({ requireLogin: () => true }));
vi.mock("@/shared/ui/app-toast", () => ({ showToast: vi.fn() }));
vi.mock("@/shared/ui/AppPrompt", () => ({ AppPrompt: "AppPrompt" }));
vi.mock("@/shared/ui/BottomSheet", () => ({
  BottomSheet: ({
    visible,
    children,
    overlay,
  }: {
    visible: boolean;
    children: ReactNode;
    overlay?: ReactNode;
  }) => visible ? <>{children}{overlay}</> : null,
}));
vi.mock("@/shared/ui/CachedImage", () => ({ CachedImage: "Image" }));
vi.mock("../voice-room.api", () => ({
  voiceRoomApi: { kickMember: vi.fn() },
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const nodeRequire = createRequire(import.meta.url);
for (const extension of [".png", ".webp", ".svg"]) {
  nodeRequire.extensions[extension] = (loadedModule) => {
    loadedModule.exports = 1;
  };
}

const { VoiceRoomMemberSheet } = await import("./VoiceRoomMemberSheet");
const { AppConfirmHost } = await import("@/shared/ui/AppConfirmHost");
const { useAppConfirm } = await import("@/shared/ui/app-confirm");
const AppPromptHost = "AppPrompt" as unknown as ElementType;

let renderer: ReactTestRenderer | undefined;

beforeEach(() => {
  mutateKick.mockClear();
  toggleFollow.mockReset();
  mutationCallbacks.onError = null;
  useAppConfirm.getState().settle(false);
});

afterEach(async () => {
  await act(async () => {
    renderer?.unmount();
  });
  renderer = undefined;
  useAppConfirm.getState().settle(false);
});

describe("组队房成员踢出确认", () => {
  it("iOS 在成员弹层内部显示确认框，不再叠加第二个原生 Modal", async () => {
    await act(async () => {
      renderer = create(
        <>
          <VoiceRoomMemberSheet
            visible
            member={{ userId: "30", nickname: "普通成员" }}
            room={{ roomVersion: 3, creatorUserId: 10, serviceUserId: 20 }}
            roomId="room-1"
            onClose={vi.fn()}
            onMemberKicked={vi.fn()}
          />
          <AppConfirmHost />
        </>,
      );
    });

    await act(async () => {
      renderer!.root.findByProps({ accessibilityLabel: "踢出用户" }).props.onPress();
    });

    const visiblePrompts = renderer!.root
      .findAllByType(AppPromptHost)
      .filter((prompt) => prompt.props.visible);
    expect(visiblePrompts).toHaveLength(1);
    expect(visiblePrompts[0].props.inline).toBe(true);
    expect(useAppConfirm.getState().options).toBeNull();

    await act(async () => {
      visiblePrompts[0].props.onConfirm();
    });
    expect(mutateKick).toHaveBeenCalledWith({
      roomId: "room-1",
      roomVersion: 3,
      userId: "30",
      token: "token",
    });

    await act(async () => {
      mutationCallbacks.onError?.(new Error("网络异常"));
    });
    const errorPrompt = renderer!.root
      .findAllByType(AppPromptHost)
      .find((prompt) => prompt.props.visible);
    expect(errorPrompt?.props.inline).toBe(true);
    expect(errorPrompt?.props.title).toBe("踢出失败");
    expect(errorPrompt?.props.message).toBe("网络异常");
  });

  it("iOS 关注失败也在成员弹层内部提示", async () => {
    toggleFollow.mockRejectedValueOnce(new Error("关注失败"));
    await act(async () => {
      renderer = create(
        <>
          <VoiceRoomMemberSheet
            visible
            member={{ userId: "30", nickname: "普通成员" }}
            room={{ roomVersion: 3, creatorUserId: 10, serviceUserId: 20 }}
            roomId="room-1"
            onClose={vi.fn()}
            onMemberKicked={vi.fn()}
          />
          <AppConfirmHost />
        </>,
      );
    });

    await act(async () => {
      await renderer!.root.findByProps({ accessibilityLabel: "关注用户" }).props.onPress();
    });

    const prompt = renderer!.root
      .findAllByType(AppPromptHost)
      .find((item) => item.props.visible);
    expect(prompt?.props.inline).toBe(true);
    expect(prompt?.props.title).toBe("操作失败");
    expect(prompt?.props.message).toBe("关注失败");
    expect(useAppConfirm.getState().options).toBeNull();
  });
});
