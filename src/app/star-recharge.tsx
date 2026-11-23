import StarRechargeEntry from "@/features/mine/screens/StarRechargeEntry";

/** iOS 使用苹果内购充值页，其他平台由入口层阻止跳转。 */
export default function StarRechargeRoute() {
  return <StarRechargeEntry />;
}
