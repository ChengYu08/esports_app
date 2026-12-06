旧版 Expo 首页 Tab 的验收记录基于本地 Metro 8081、首页热区需求及原型视频 0.6 秒处的关键帧。原始视频可在 Git 提交 `41b2358e` 的 `assets/videos/home_bg.mp4` 中查看。

visual:
- PASS 视频与热区使用同一个实际容器尺寸。
- PASS 热区基于 720x1280 原视频坐标，不依赖单台设备的屏幕百分比。
- PASS 缩放与 VideoView 的 cover 规则一致，并补偿水平或垂直居中裁切。
- PASS 320x640、360x720、390x780、412x840、430x880 五组手机内容尺寸通过坐标矩阵测试。

behavior:
- PASS 四个建筑热区与画面中的建筑和文案区域对齐。
- PASS 四个道路角色热区与画面中的角色区域对齐。
- PASS 裁切到屏幕外的热区部分会同步裁掉，不会在无对应画面的区域保留点击响应。

requirements:
- PASS 更换手机尺寸后，热区中心仍绑定同一个视频特征点。
- PASS 每个可见热区在测试尺寸下均不小于 44x44。

a11y:
- PASS 每个透明热区均声明 button 角色和中文可访问名称。
- MANUAL 仍需在 iOS VoiceOver 与 Android TalkBack 真机确认透明热区的焦点顺序和读屏体验。

verdict: READY - 手机竖屏尺寸适配通过；横屏不属于当前首页设计范围。
