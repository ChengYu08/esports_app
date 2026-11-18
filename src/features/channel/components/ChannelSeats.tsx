import { MicOff16Regular, Person24Regular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { ChannelMicState } from "../api/channel.api";

type Member = { userId: string; nickname?: string; headImage?: string; roleName?: string; roleCode?: string };

export const ChannelSeats = memo(function ChannelSeats({ state, members, speaking, onSeatPress, onMemberPress }: {
  state: ChannelMicState;
  members: Member[];
  speaking: string[];
  onSeatPress: (seatNo: number) => void;
  /** 点击已上麦成员：弹成员信息卡（空位仍走 onSeatPress 上麦） */
  onMemberPress?: (member: { userId: string; nickname?: string; headImage?: string; roleName?: string; roleCode?: string; micId?: string }) => void;
}) {
  return (
    <View style={styles.grid}>
      {Array.from({ length: state.micCount }, (_, index) => {
        const number = index + 1;
        const seat = state.seats.find((item) => item.seatNo === number);
        const member = seat && members.find((item) => String(item.userId) === String(seat.userId));
        const reserved = state.queue.some((entry) => entry.state === "WAIT_CONFIRM" && entry.offerSeatNo === number);
        const enabled = !seat && !reserved && state.micMode === "FREE";
        return (
          <Pressable
            key={number}
            style={styles.slot}
            disabled={!enabled && !seat}
            onPress={() => {
              if (seat) {
                onMemberPress?.({ userId: String(seat.userId), nickname: member?.nickname, headImage: member?.headImage, roleName: member?.roleName, roleCode: member?.roleCode, micId: seat.micId });
                return;
              }
              onSeatPress(number);
            }}
          >
            <View style={styles.avatarWrap}>
              {seat ? (
                <>
                  <Image source={member?.headImage ? { uri: member.headImage } : require("../../../../assets/images/avatar_default.webp")} style={styles.avatar} contentFit="cover" />
                  {!seat.muted && speaking.includes(String(seat.userId)) ? <View pointerEvents="none" style={styles.speaking} /> : null}
                  {seat.muted ? <View style={styles.muted}><MicOff16Regular color="#fff" width={10} height={10} /></View> : null}
                </>
              ) : (
                <View style={styles.emptyAvatar}><Person24Regular color="rgba(255,255,255,0.6)" /></View>
              )}
            </View>
            <View style={styles.nameRow}>
              <Text numberOfLines={1} style={styles.name}>{seat ? member?.nickname || `用户${seat.userId}` : reserved ? "" : state.micMode === "FREE" ? "点击上麦" : "空闲"}</Text>
              {member?.roleName ? <View style={[styles.tag, member.roleCode === "CLUB_OWNER" && styles.ownerTag]}><Text style={[styles.tagText, member.roleCode === "CLUB_OWNER" && styles.ownerTagText]}>{member.roleName}</Text></View> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 8, rowGap: 16 },
  slot: { width: "25%", height: 66, alignItems: "center", gap: 2 },
  avatarWrap: { width: 48, height: 48, justifyContent: "center", alignItems: "center" },
  avatar: { width: 36, height: 36, borderRadius: 18, borderColor: "#fff", borderWidth: 1 },
  speaking: { position: "absolute", width: 48, height: 48, borderRadius: 24, borderWidth: 3, borderColor: "rgba(47,194,115,0.45)" },
  muted: { position: "absolute", right: 0, bottom: 2, width: 14, height: 14, borderRadius: 7, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center" },
  emptyAvatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: "rgba(255,255,255,0.08)", alignItems: "center", justifyContent: "center" },
  nameRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2, maxWidth: "100%" },
  name: { color: "#fff", fontSize: 10, lineHeight: 14, flexShrink: 1 },
  tag: { backgroundColor: "#E5EDFF", borderRadius: 2, paddingHorizontal: 2 },
  tagText: { color: "#1E5EFF", fontSize: 8, lineHeight: 12 },
  ownerTag: { backgroundColor: "#FFF4EB" },
  ownerTagText: { color: "#FF943D" },
});
