import { type ElementType, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

const getTicketDetail = vi.fn().mockResolvedValue({
  ticketId: "ticket-1",
  ticketNo: "PZ-001",
  reasonType: "OTHER",
  content: "工单内容",
  status: "TO_USER_REPLY",
  messageList: [],
});

vi.mock("@fluentui/react-native-icons", () => ({
  ChevronLeft24Regular: "Icon",
  Copy16Regular: "Icon",
}));
vi.mock("@/features/court/court.api", () => ({
  courtApi: {
    getTicketDetail,
    replyTicket: vi.fn(),
  },
}));
vi.mock("@/features/court/components/PlatformTicketTimeline", () => ({
  PlatformTicketTimeline: "Timeline",
}));
vi.mock("@/features/court/court.theme", () => ({
  COURT_FONT_FAMILY: "System",
}));
vi.mock("@/features/mine/image-preview.params", () => ({
  createImagePreviewParams: vi.fn(),
}));
vi.mock("@/shared/ui/CachedImage", () => ({ CachedImage: "Image" }));
vi.mock("@/shared/ui/app-toast", () => ({ showToast: vi.fn() }));
vi.mock("@esports/auth", () => ({
  useAuthStore: (selector: (state: { user: { id: string } }) => unknown) =>
    selector({ user: { id: "user-1" } }),
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("expo-router", () => ({
  router: { back: vi.fn(), push: vi.fn() },
  useLocalSearchParams: () => ({ id: "ticket-1", mine: "1" }),
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("react-native", () => ({
  ActivityIndicator: "ActivityIndicator",
  Pressable: "Pressable",
  StyleSheet: {
    create: <T,>(styles: T) => styles,
    hairlineWidth: 1,
  },
  Text: "Text",
  TextInput: "TextInput",
  View: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
vi.mock("react-native-keyboard-controller", () => ({
  KeyboardAwareScrollView: "KeyboardAwareScrollView",
  KeyboardStickyView: "KeyboardStickyView",
}));

const { default: CourtTicketDetailScreen } =
  await import("./CourtTicketDetailScreen");
const KeyboardAwareScrollViewHost =
  "KeyboardAwareScrollView" as unknown as ElementType;
const KeyboardStickyViewHost = "KeyboardStickyView" as unknown as ElementType;
const TextInputHost = "TextInput" as unknown as ElementType;

let renderer: ReactTestRenderer | undefined;

afterEach(async () => {
  if (renderer) {
    await act(async () => renderer?.unmount());
    renderer = undefined;
  }
  getTicketDetail.mockClear();
});

describe("工单详情补充说明键盘避让", () => {
  it("将补充说明输入框放在键盘悬浮容器中", async () => {
    await act(async () => {
      renderer = create(<CourtTicketDetailScreen />);
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const stickyReplyBox = renderer!.root.findByType(KeyboardStickyViewHost);

    expect(renderer!.root.findByType(KeyboardAwareScrollViewHost)).toBeDefined();
    expect(stickyReplyBox.findByType(TextInputHost).props.placeholder).toBe(
      "补充说明",
    );
  });
});
