import type { ElementType, ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@fluentui/react-native-icons", () => ({
  Flag24Regular: "FlagIcon",
  PersonProhibited24Regular: "BlockIcon",
}));
vi.mock("react-native", () => ({
  Pressable: "Pressable",
  StyleSheet: {
    create: <T,>(styles: T) => styles,
    hairlineWidth: 1,
  },
  Text: "Text",
  View: "View",
}));
vi.mock("@/shared/ui/BottomSheet", () => ({
  BottomSheet: ({ children, ...props }: { children: ReactNode }) => (
    <BottomSheetHost {...props}>{children}</BottomSheetHost>
  ),
}));

function BottomSheetHost({ children }: { children?: ReactNode }) {
  return <>{children}</>;
}

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const { ProfileActionsSheet } = await import("./ProfileActionsSheet");
const PressableHost = "Pressable" as unknown as ElementType;
let renderer: ReactTestRenderer | undefined;

afterEach(async () => {
  await act(async () => {
    renderer?.unmount();
  });
  renderer = undefined;
});

describe("ProfileActionsSheet 退场时序", () => {
  it("原生弹层退场后才发起拉黑确认", async () => {
    const onClose = vi.fn();
    const onBlockRequest = vi.fn();

    await act(async () => {
      renderer = create(
        <ProfileActionsSheet
          visible
          bottomInset={0}
          isBlacklisted={false}
          onClose={onClose}
          onReportRequest={vi.fn()}
          onBlockRequest={onBlockRequest}
        />,
      );
    });

    const blockButton = renderer!.root
      .findAllByType(PressableHost)
      .find((node) => node.props.accessibilityLabel === "拉黑")!;
    await act(async () => {
      blockButton.props.onPress();
    });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onBlockRequest).not.toHaveBeenCalled();

    await act(async () => {
      renderer!.root.findByType(BottomSheetHost).props.onExited();
    });
    expect(onBlockRequest).toHaveBeenCalledTimes(1);
  });
});
