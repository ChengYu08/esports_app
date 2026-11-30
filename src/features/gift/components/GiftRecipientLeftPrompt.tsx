import { AppPrompt } from "@/shared/ui/AppPrompt";

export function GiftRecipientLeftPrompt({ visible, onDismiss }: {
  visible: boolean;
  onDismiss: () => void;
}) {
  return (
    <AppPrompt
      visible={visible}
      title="成员已离房"
      message="成员已离开房间，请重新确认赠送对象"
      confirmText="确认"
      cancelText="取消"
      onConfirm={onDismiss}
      onCancel={onDismiss}
    />
  );
}
