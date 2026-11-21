import { StyleSheet, Text, View } from "react-native";

export function MessageHeader() {
  return (
    <View style={styles.header}>
      <View pointerEvents="none" style={styles.titleWrap}>
        <Text accessibilityRole="header" style={styles.title}>
          消息
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    width: "100%",
    height: 44,
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
  },
  // 标题绝对居中，左右两侧宽度不对称也不影响居中；pointerEvents="none" 不遮挡右侧按钮点击
  titleWrap: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 88,
  },
  title: {
    color: "#333333",
    fontSize: 20,
    lineHeight: 28,
    fontWeight: "600",
    textAlign: "center",
  },
});
