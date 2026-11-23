import { ShuttleTransitionVideo } from "@/shared/ui/ShuttleTransitionVideo";

type MatchIntroVideoProps = {
  onFinished: () => void;
};

export function MatchIntroVideo({ onFinished }: MatchIntroVideoProps) {
  return <ShuttleTransitionVideo onFinished={onFinished} />;
}
