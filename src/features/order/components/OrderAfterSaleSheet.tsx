import { SYSTEM_FONT } from "@/shared/theme/typography";
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { CachedImage } from "@/shared/ui/CachedImage";
import { StyleSheet, Text, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { AfterSaleMember } from "../order.api";

export function OrderAfterSaleSheet({
  visible,
  loading,
  members,
  onClose,
  onContact,
  onCustomerService,
}: {
  visible: boolean;
  loading: boolean;
  members: AfterSaleMember[];
  onClose: () => void;
  onContact: (member: AfterSaleMember) => void;
  onCustomerService: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <BottomSheet
      scrollable
      visible={visible}
      onClose={onClose}
      contentStyle={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}
    >
      <View style={styles.header}>
        <Text style={styles.title}>申请售后</Text>
        <Pressable onPress={onClose}>
          <Text style={styles.close}>×</Text>
        </Pressable>
      </View>
      {loading ? (
        <Text style={styles.tip}>加载中...</Text>
      ) : members.length === 0 ? (
        <Text style={styles.tip}>暂无售后客服</Text>
      ) : (
        members.map((member) => (
          <View style={styles.row} key={member.userId}>
            <CachedImage
              contentFit="cover"
              source={member.headImage}
              style={styles.avatar}
            />
            <View style={styles.copy}>
              <Text style={styles.name}>{member.nickname || "售后客服"}</Text>
              <Text style={styles.status}>
                {Number(member.onlineStatus) === 1 ? "在线中" : "离线"}
              </Text>
            </View>
            <Pressable style={styles.contact} onPress={() => onContact(member)}>
              <Text style={styles.contactText}>联系</Text>
            </Pressable>
          </View>
        ))
      )}
      <View style={styles.footerWrap}>
        <Text style={styles.footer}>如果还无法解决您的问题，可</Text>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="联系在线客服"
          onPress={() => {
            onClose();
            onCustomerService();
          }}
        >
          <Text style={styles.footerLink}>联系在线客服</Text>
        </Pressable>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: "#fff",
    padding: 20,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  title: { fontSize: 18, fontWeight: "700", color: "#111" },
  close: { fontSize: 28, color: "#777" },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 10 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#eee" },
  copy: { flex: 1, marginLeft: 10 },
  name: { fontSize: 15, color: "#111" },
  status: { marginTop: 4, fontSize: 12, color: "#999" },
  contact: {
    paddingHorizontal: 18,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#FE1F4C",
    justifyContent: "center",
  },
  contactText: { color: "#fff", fontWeight: "600" },
  tip: { paddingVertical: 28, color: "#999", textAlign: "center" },
  footerWrap: {
    marginTop: 16,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 4,
  },
  footer: {
    color: "#999",
    fontFamily: SYSTEM_FONT,
    fontSize: 12,
    lineHeight: 18,
  },
  footerLink: {
    color: "#C26F45",
    fontFamily: SYSTEM_FONT,
    fontSize: 12,
    fontWeight: "500",
    lineHeight: 18,
  },
});
