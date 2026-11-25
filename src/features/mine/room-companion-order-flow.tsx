import { router } from "expo-router";
import { useEffect, useState } from "react";

import type { ProfileDetail, ProfileSkillCard } from "@/features/mine/api/profile.types";
import { CompanionOrderSheet } from "@/features/mine/components/CompanionOrderSheet";
import { StarPaymentSheet } from "@/features/mine/components/StarPaymentSheet";
import { afterOrderPaidOpenChat } from "@/features/order/notify-order-paid";
import { invalidateOrderQueries } from "@/features/order/order-query";

export type RoomCompanionOrderData = {
  profile: ProfileDetail;
  choices: { gameId: number; gameName: string; iconUrl?: string; card: ProfileSkillCard }[];
};

export function RoomCompanionOrderFlow({ data, token, buyerUserId, onClose }: {
  data: RoomCompanionOrderData;
  token: string | null;
  buyerUserId: number;
  onClose: () => void;
}) {
  const [sheetOpen, setSheetOpen] = useState(true);
  const [payment, setPayment] = useState<{ orderId: number; total: number } | null>(null);
  useEffect(() => {
    if (!sheetOpen && !payment) {
      onClose();
    }
  }, [sheetOpen, payment, onClose]);
  const first = data.choices[0];
  if (!first) {
    return null;
  }
  return <>
    {sheetOpen ? <CompanionOrderSheet
      card={first.card}
      profile={data.profile}
      gameName={first.gameName}
      choices={data.choices}
      context={{ serviceUserId: data.profile.userId, clubId: data.profile.clubId, gameId: first.gameId, gameLevelId: first.card.gameLevelId, gameModeName: first.card.modeName, gameLevelName: first.card.levelName, buyerUserId }}
      token={token}
      onClose={() => setSheetOpen(false)}
      onRealNameVerificationRequired={() => router.push("/account-settings")}
      onOrderCreated={setPayment}
    /> : null}
    {payment ? <StarPaymentSheet
      order={payment}
      visible
      token={token}
      onClose={() => {
        invalidateOrderQueries(payment.orderId);
        setPayment(null);
        onClose();
      }}
      onPaid={() => {
        invalidateOrderQueries(payment.orderId);
        setPayment(null);
        onClose();
        afterOrderPaidOpenChat({
          companionUserIds: [String(data.profile.userId)],
          token,
          chat: { id: String(data.profile.userId), title: data.profile.nickname, avatar: data.profile.headImage, clubId: String(data.profile.clubId) },
        });
      }}
    /> : null}
  </>;
}

