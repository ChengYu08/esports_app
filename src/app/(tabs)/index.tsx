import { HomeHouseTransition } from "@/features/home/components/home-house-transition";
import { HomeVideoHotspots } from "@/features/home/components/home-video-hotspots";
import { useHomeBackgroundVideo } from "@/features/home/hooks/use-home-background-video";
import { useHomeHotspotNavigation } from "@/features/home/hooks/use-home-hotspot-navigation";
import { Platform, StyleSheet, View } from "react-native";
import { useVideoPlayer, VideoView } from "react-native-video";

const homeBackgroundVideo = require("../../../assets/videos/home_bg.mp4");

export default function HomeTabScreen() {
  const player = useVideoPlayer(homeBackgroundVideo, (currentPlayer) => {
    currentPlayer.loop = true;
    currentPlayer.muted = true;
    currentPlayer.playInBackground = false;
    currentPlayer.playWhenInactive = false;
    currentPlayer.disableAudioSessionManagement = true;
  });

  useHomeBackgroundVideo(player);
  const navigation = useHomeHotspotNavigation();

  return (
    <View style={styles.root}>
      <VideoView
        controls={false}
        keepScreenAwake
        player={player}
        pointerEvents="none"
        resizeMode="cover"
        style={StyleSheet.absoluteFill}
        surfaceType={Platform.OS === "android" ? "texture" : undefined}
      />
      <HomeVideoHotspots
        onGameClubPress={navigation.openGameClub}
        onPanzhiClubPress={navigation.openPanzhiClub}
        onGameGodPress={navigation.openGameGod}
        onRankingPress={navigation.openRanking}
        onQuickMatchPress={navigation.openQuickMatch}
      />
      <HomeHouseTransition
        visible={navigation.houseTransitionVisible}
        onFinished={navigation.finishHouseTransition}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#F5F6F7",
  },
});
