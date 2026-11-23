import { Modal } from "react-native";

import { ShuttleTransitionVideo } from "@/shared/ui/ShuttleTransitionVideo";

type HomeHouseTransitionProps = {
  visible: boolean;
  onFinished: () => void;
};

export function HomeHouseTransition({
  visible,
  onFinished,
}: HomeHouseTransitionProps) {
  return (
    <Modal
      animationType="none"
      hardwareAccelerated
      navigationBarTranslucent
      onRequestClose={() => undefined}
      presentationStyle="fullScreen"
      statusBarTranslucent
      visible={visible}
    >
      {visible ? <ShuttleTransitionVideo onFinished={onFinished} /> : null}
    </Modal>
  );
}
