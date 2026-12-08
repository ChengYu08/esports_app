export type CirclePublishGuardAction = "login" | "back" | "allow";

export function getCirclePublishGuardAction({
  accessToken,
  userId,
  isCompanion,
}: {
  accessToken: string | null;
  userId?: string;
  isCompanion: boolean;
}): CirclePublishGuardAction {
  if (!accessToken || !userId) {
    return "login";
  }
  if (!isCompanion) {
    return "back";
  }
  return "allow";
}
