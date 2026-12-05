import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { parsePropGrantNotification } from "../prop-grant-notification";

type Grant = NonNullable<ReturnType<typeof parsePropGrantNotification>>;

let grantRequestSequence = 0;

export function openGrantedProp(propName: string) {
  grantRequestSequence += 1;
  router.push({ pathname: "/my-backpack", params: { propName, grantRequest: `${Date.now()}-${grantRequestSequence}` } });
}

export function PropGrantCard({ grant }: { grant: Grant }) {
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{grant.title}</Text>
      <Text style={styles.body}>{grant.body}</Text>
      <View style={styles.footer}>
        <Pressable accessibilityRole="button" onPress={() => openGrantedProp(grant.propName)} style={styles.button}>
          <Text style={styles.buttonText}>查看</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#FFFFFF", borderRadius: 8, padding: 12, gap: 8 },
  title: { color: "#0A0A0A", fontSize: 14, lineHeight: 22, fontWeight: "500" },
  body: { color: "#0A0A0A", fontSize: 12, lineHeight: 18 },
  footer: { alignItems: "flex-end", marginTop: 4 },
  button: { width: 72, height: 26, borderRadius: 99, borderWidth: 0.5, borderColor: "#FE1F4C", alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#FE1F4C", fontSize: 12, lineHeight: 18, fontWeight: "500" },
});
