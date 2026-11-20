import { useAuthStore, type AuthUser } from "@esports/auth";

import { clientAuthApi } from "@/features/auth/client-auth.api";
import { toAuthUser } from "@/features/auth/client-auth-flow";
import { saveAuthSession } from "@/features/auth/session-persistence";

/** 认证成功后刷新用户信息并写回登录态（fetchCurrentUser → saveAuthSession → setSession） */
export async function refreshAuthSession(
  token: string,
  phone?: string,
): Promise<AuthUser> {
  const profile = await clientAuthApi.fetchCurrentUser(token);
  const user = toAuthUser(profile, phone);
  const session = {
    accessToken: token,
    user,
  };
  await saveAuthSession(session);
  useAuthStore.getState().setSession(session);
  return user;
}

export async function submitRealNameVerification(params: {
  token: string;
  name: string;
  idCard: string;
  phone?: string;
}) {
  await clientAuthApi.realNameVerify(params.token, {
    name: params.name,
    num: params.idCard,
  });
  await refreshAuthSession(params.token, params.phone);
}
