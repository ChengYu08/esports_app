import { useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { useClubJoinRefresh } from "./use-club-join-refresh";

const mock = vi.hoisted(() => ({
  state: { accessToken: "token", user: { id: "1", clubInfo: { id: 10 } as { id: number } | null, isRealName: 1 } },
  fetch: vi.fn(),
  refetch: vi.fn(),
}));

vi.mock("react-native", () => ({ AppState: { currentState: "active", addEventListener: () => ({ remove: vi.fn() }) } }));
vi.mock("expo-router", () => ({ useFocusEffect: (callback: () => (() => void) | undefined) => useEffect(callback, [callback]) }));
vi.mock("@esports/auth", () => ({ useAuthStore: Object.assign(
  (selector: (state: typeof mock.state) => unknown) => selector(mock.state),
  { setState: (update: (state: typeof mock.state) => Partial<typeof mock.state>) => Object.assign(mock.state, update(mock.state)) },
) }));
vi.mock("@/features/auth/client-auth.api", () => ({ clientAuthApi: { fetchCurrentUser: mock.fetch } }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer | undefined;
afterEach(() => {
  if (renderer) {
    act(() => renderer?.unmount());
  }
  renderer = undefined;
  vi.useRealTimers();
  vi.clearAllMocks();
});

it("身份接口省略俱乐部时清除旧成员身份，并在页面停留时继续刷新", async () => {
  vi.useFakeTimers();
  mock.state.user.clubInfo = { id: 10 };
  mock.fetch.mockResolvedValue({ id: 1, isRealName: 1 });
  function Component() {
    useClubJoinRefresh(mock.refetch);
    return null;
  }
  await act(async () => { renderer = create(<Component />); });
  expect(mock.state.user.clubInfo).toBeNull();
  await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
  expect(mock.fetch).toHaveBeenCalledTimes(2);
  expect(mock.refetch).toHaveBeenCalledTimes(2);
});
