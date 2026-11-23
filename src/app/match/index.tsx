import { useCallback, useState } from "react";

import { MatchIntroVideo } from "@/features/match/components/MatchIntroVideo";
import MatchPublishScreen from "@/features/match/screens/MatchPublishScreen";

export default function MatchIndexScreen() {
  const [introFinished, setIntroFinished] = useState(false);

  const finishIntro = useCallback(() => {
    setIntroFinished(true);
  }, []);

  if (!introFinished) {
    return <MatchIntroVideo onFinished={finishIntro} />;
  }

  return <MatchPublishScreen />;
}
