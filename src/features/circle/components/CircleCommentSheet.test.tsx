import type { ElementType } from "react";
import { createRequire } from "node:module";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { CircleVideoPost } from "@/features/circle/circle-data";

vi.mock("rn-newarch-svga-player", () => ({ RNSvgaPlayer: "Svga" }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const { keyboardDismiss } = vi.hoisted(() => ({ keyboardDismiss: vi.fn() }));
let CircleCommentSheet: typeof import("./CircleCommentSheet").CircleCommentSheet;

beforeAll(async () => {
  const assetRequire = createRequire(import.meta.url);
  const extensions = assetRequire.extensions as unknown as Record<
    string,
    (loadedModule: { exports: unknown }) => void
  >;
  extensions[".svg"] = (loadedModule) => {
    loadedModule.exports = 1;
  };
  ({ CircleCommentSheet } = await import("./CircleCommentSheet"));
});

vi.mock("../../../../assets/svgs/circle-comment-at.svg", () => ({ default: 1 }));
vi.mock("../../../../assets/svgs/circle-comment-emoji.svg", () => ({ default: 1 }));
vi.mock("react-native", () => ({
  ActivityIndicator: "ActivityIndicator",
  FlatList: "FlatList",
  Keyboard: {
    addListener: () => ({ remove: vi.fn() }),
    dismiss: keyboardDismiss,
  },
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  StyleSheet: {
    create: (styles: unknown) => styles,
    hairlineWidth: 1,
  },
  Text: "Text",
  TextInput: "TextInput",
  View: "View",
}));
vi.mock("@tanstack/react-query", () => ({
  useInfiniteQuery: () => ({
    data: undefined,
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
    isLoading: false,
  }),
  useQuery: () => ({ data: [], isLoading: false }),
  useQueryClient: () => ({ setQueryData: vi.fn() }),
}));
vi.mock("@esports/auth", () => ({
  useAuthStore: (selector: (state: { user: undefined }) => unknown) =>
    selector({ user: undefined }),
}));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ bottom: 0 }),
}));
vi.mock("rn-emoji-keyboard", () => ({ EmojiKeyboard: "EmojiKeyboard" }));
vi.mock("@fluentui/react-native-icons", () => ({
  ChevronDown16Regular: "Icon",
  Dismiss24Regular: "Icon",
  MoreHorizontal16Regular: "Icon",
}));
vi.mock("@/features/circle/circle-comments.api", () => ({
  fetchCircleCommentPage: vi.fn(),
  fetchCircleCommentReportTypes: vi.fn(),
  publishCircleComment: vi.fn(),
  reportCircleComment: vi.fn(),
  setCircleCommentLiked: vi.fn(),
}));
vi.mock("@/features/circle/circle-data", () => ({
  formatCircleCount: String,
}));
vi.mock("@/features/message/message-store", () => ({
  useMessageStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      blacklistedUserIds: [],
      connectionState: "idle",
      conversations: [],
      refreshConversations: vi.fn(),
    }),
}));
vi.mock("@/features/message/message-title", () => ({
  getConversationDisplayTitle: vi.fn(),
}));
vi.mock("@/features/message/system-conversations", () => ({
  isSelfConversationId: () => false,
  isSystemConversationId: () => false,
}));
vi.mock("@/shared/ui/BottomSheet", () => ({ BottomSheet: "BottomSheet" }));
vi.mock("@/shared/ui/AsyncStates", () => ({ EmptyState: "EmptyState" }));
vi.mock("@/features/circle/components/CircleActionIcons", () => ({
  CircleCommentHeartIcon: "CircleCommentHeartIcon",
}));
vi.mock("@/features/circle/components/CircleContentText", () => ({
  CircleContentText: "CircleContentText",
}));
vi.mock("@/features/circle/components/CircleTopicLinks", () => ({
  CircleTopicLinks: "CircleTopicLinks",
}));
vi.mock("@/features/circle/components/HighlightedInput", () => ({
  HighlightedInput: "HighlightedInput",
}));
vi.mock("@/features/circle/circle-publish-entities", () => ({
  activeTriggerDraft: () => null,
  applyCircleRefSelection: vi.fn(),
  shiftCircleContentRefs: () => [],
}));
vi.mock("@/features/circle/circle-topic", () => ({
  normalizeCircleTopicName: (topic: string) => topic,
  splitCircleTopicText: () => [],
}));
vi.mock("@/shared/ui/app-toast", () => ({ showToast: vi.fn() }));
vi.mock("@/shared/navigation/require-login", () => ({ requireLogin: () => true }));
vi.mock("@/shared/theme/typography", () => ({ SYSTEM_FONT: "System" }));

const post = {
  id: "post-1",
  cover: { uri: "https://example.com/cover.png" },
  author: "作者",
  avatar: { uri: "https://example.com/avatar.png" },
  orderEnabled: false,
  tags: [],
  content: "",
  publishedAt: "刚刚",
  likeCount: 0,
  commentCount: 0,
} as CircleVideoPost;

describe("CircleCommentSheet 表情面板", () => {
  beforeEach(() => {
    keyboardDismiss.mockClear();
  });

  it("输入框聚焦后打开表情面板时收起系统键盘", async () => {
    let renderer: ReactTestRenderer | undefined;
    await act(async () => {
      renderer = create(
        <CircleCommentSheet
          visible
          onClose={vi.fn()}
          post={post}
          commentCount={0}
          onCommentPublished={vi.fn()}
          followed={false}
          onToggleFollow={vi.fn()}
          token="token"
        />,
      );
    });

    await act(async () => {
      renderer?.root.findByType("HighlightedInput" as unknown as ElementType).props.onFocus();
    });
    await act(async () => {
      renderer?.root.findByProps({ accessibilityLabel: "表情" }).props.onPressIn();
    });

    expect(keyboardDismiss).toHaveBeenCalledOnce();
    expect(renderer?.root.findAllByType("EmojiKeyboard" as unknown as ElementType)).toHaveLength(1);
    await act(async () => renderer?.unmount());
  });
});
