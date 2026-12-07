import { useAuthStore } from "@esports/auth";
import { Redirect } from "expo-router";
import type { PropsWithChildren } from "react";

export function RequireAuthenticatedRoute({ children }: PropsWithChildren) {
  const isAuthenticated = useAuthStore((state) =>
    Boolean(state.accessToken && state.user),
  );

  if (!isAuthenticated) {
    return <Redirect href="/login" />;
  }

  return <>{children}</>;
}
