1、盼友圈-自己给自己点赞，自己在移动端看到了 2次，别人在pc端看到了是1 意思是我自己的视频给自己点赞,然后 看到实际增加了两次 ✅

2、盼友圈-顶部tab 顺序修改 移动端是，热门，最新，关注 修改为和pc一致 pc，端是 最新，最热，关注 默认选中最新，tab到盼友圈 视频是自动播放的，除非自己暂停，下次到盼友圈还是自动播放 ✅

3、盼友圈 点击视频评论底部弹窗 评论过长时没有折叠展示，现在整改意见是 输入框评论最多500字 ；做出评论后没有及时同步数量， 需要修复 ✅

4、盼友圈 当视频底部文案展示的时候， 需要设置一个最小高度，设定为120 ，超出的高度进行滚动 ✅

5、 盼友圈 新增关注或取消关注的人之后切换到关注tab，发现 关注tab的 内容没有及时更新 参考pc是怎么做的 ✅

6、：在个人主页进入盼友圈视频点赞或评论之后返回主页没有自动更新点赞和回复的数量（主页与盼友圈不同入口的点赞/评论数据不同步）

7、盼友圈 评论底部弹窗 选择表情输入时，键盘没有自动收起

8、频道大厅房间-更多设置：设备下拉不是真实设备列表（写死「手机/耳机」两项），未插耳机也能选「耳机」，且显示不了真实设备名。根因：expo-audio 57/58 均无设备枚举 API（useAudioDevices/getAudioDevicesAsync 不存在），react-native-agora 4.6.4 的 RN 桥未转发 onAudioRouteChanged，纯 JS 无法感知耳机连接状态与名称。已按 B 方案兜底（文案诚实化：扬声器「耳机」→「听筒/耳机」，麦克风设备行改静态「跟随系统」不再可选）。根治走 A 方案（待办）：
   自写原生检测模块 modules/audio-route——Android：AudioManager.getDevices(OUTPUTS) 枚举输出设备（TYPE_WIRED_HEADSET / TYPE_WIRED_HEADPHONES / TYPE_BLUETOOTH_A2DP / TYPE_BLUETOOTH_SCO，蓝牙取 getProductName() 真实名称）+ AudioDeviceCallback 监听插拔；iOS：AVAudioSession.currentRoute.outputs（portType 判类型、portName 取真实名称，蓝牙可到型号级）+ routeChangeNotification 监听切换。JS 侧暴露「查询一次 + 插拔事件订阅」两个接口；「更多设置」设备下拉按检测结果动态过滤「耳机」项并显示真实设备名（蓝牙显示真实名称、有线显示「有线耳机」、无线 AirPods 类显示型号）；音频路由切换仍走声网 setEnableSpeakerphone，不碰 AVAudioSession/AudioFocus，避免与声网引擎冲突。验证注意：原生变更必须重编 dev 包或走 CI 测试包才能装机验证。
