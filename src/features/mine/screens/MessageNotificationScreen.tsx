import { router } from "expo-router";
import { useEffect, type ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { MotionSwitch } from "@/shared/motion/MotionSwitch";
import { showToast } from "@/shared/ui/app-toast";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  useSmsNotifyStatus,
  useUpdateSmsNotify,
} from "@/features/mine/hooks/use-sms-notify";

const backIcon = require("../../../../assets/svgs/icon-back.svg");

function MessageNotificationScreenImpl() {
  const insets = useSafeAreaInsets();
  // 状态通常已由基础设置页预热进缓存，此处命中后直接渲染，不再出现加载刷新
  const { data, isSuccess, isError, error } = useSmsNotifyStatus();
  const updateSmsNotify = useUpdateSmsNotify();
  const smsEnabled = data === 1;

  useEffect(() => {
    if (isError) {
      showToast(
        error instanceof Error
          ? error.message
          : "短信通知设置加载失败，请刷新重试",
      );
    }
  }, [isError, error]);

  const toggleSmsNotify = (next: boolean) => {
    if (!isSuccess || updateSmsNotify.isPending) {
      return;
    }
    updateSmsNotify.mutate(next, {
      onError: (mutationError) => {
        showToast(
          mutationError instanceof Error
            ? mutationError.message
            : "短信通知设置保存失败，请重试",
        );
      },
    });
  };

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title="消息通知"
        onBack={() => router.back()}
        backIcon={backIcon}
        titleStyle={styles.headerTitle}
        style={{ paddingTop: insets.top, height: insets.top + 44 }}
      />

      <ScrollView
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.settingsGroup}>
          <NotificationRow
            title="短信通知"
            subtitle="开启后，平台重要通知会通过短信推送"
            divider={false}
          >
            <MotionSwitch
              accessibilityLabel="短信通知"
              value={smsEnabled}
              disabled={!isSuccess}
              loading={updateSmsNotify.isPending}
              onValueChange={toggleSmsNotify}
            />
          </NotificationRow>
        </View>
      </ScrollView>
    </View>
  );
}

function NotificationRow({
  title,
  subtitle,
  divider = true,
  children,
}: {
  title: string;
  subtitle: string;
  divider?: boolean;
  children: ReactNode;
}) {
  return (
    <View>
      <View style={styles.row}>
        <View style={styles.rowText}>
          <Text style={styles.rowTitle}>{title}</Text>
          <Text style={styles.rowSubtitle}>{subtitle}</Text>
        </View>
        {children}
      </View>
      {divider ? <View style={styles.rowDivider} /> : null}
    </View>
  );
}

export default MessageNotificationScreenImpl;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F7F7F7" },
  headerTitle: {
    color: "#0A0A0A",
    fontWeight: "500",
    fontSize: 16,
    lineHeight: 24,
  },
  settingsGroup: { marginTop: 8, backgroundColor: "#FFF" },
  row: {
    paddingLeft: 16,
    paddingRight: 12,
    paddingVertical: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  rowText: { gap: 4, marginRight: 12, flexShrink: 1 },
  rowTitle: {
    color: "#333333",
    fontSize: 14,
    lineHeight: 22,
  },
  rowSubtitle: {
    color: "#999999",
    fontSize: 12,
    lineHeight: 18,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#EBEBEB",
    marginLeft: 16,
  },
});
