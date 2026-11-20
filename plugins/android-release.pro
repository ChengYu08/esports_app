# RongCloud's native library resolves Java classes and members by name in JNI.
# Without these SDK keep rules, R8 removes NativeObject$QuotingMessageInfo and
# JNI_OnLoad aborts the process when IM initializes after login.
# https://docs.rongcloud.cn/android-imlib/proguard
-keepattributes Exceptions,InnerClasses,EnclosingMethod,Signature
-keep class io.rong.** { *; }
-keep class cn.rongcloud.** { *; }
-keep class * extends io.rong.imlib.model.MessageContent { *; }

# Message registration also reads MessageTag at runtime. Preserve annotations
# and annotated custom messages, including classes outside the SDK packages.
-keepattributes RuntimeVisibleAnnotations,AnnotationDefault
-keep @interface io.rong.imlib.MessageTag { *; }
-keep @io.rong.imlib.MessageTag class * { *; }

# RongCloud references these optional push provider SDKs, which are not installed.
# Only suppress the exact absent types reported by R8; do not ignore all warnings.
# Add the actual provider SDK/configuration before enabling vendor offline push.
-dontwarn com.google.android.gms.common.GoogleApiAvailability
-dontwarn com.google.android.gms.gcm.GcmListenerService
-dontwarn com.google.android.gms.iid.InstanceID
-dontwarn com.google.android.gms.iid.InstanceIDListenerService
-dontwarn com.google.android.gms.tasks.OnCompleteListener
-dontwarn com.google.android.gms.tasks.Task
-dontwarn com.google.firebase.FirebaseApp
-dontwarn com.google.firebase.FirebaseOptions
-dontwarn com.google.firebase.messaging.FirebaseMessaging
-dontwarn com.google.firebase.messaging.FirebaseMessagingService
-dontwarn com.google.firebase.messaging.RemoteMessage
-dontwarn com.heytap.msp.push.HeytapPushManager
-dontwarn com.heytap.msp.push.callback.ICallBackResultService
# OPPO OpenID（oppo_sdk）引用 ColorOS 私有类，标准 SDK 不存在，R8 需忽略
-dontwarn android.app.OplusNotificationManager
-dontwarn com.android.id.impl.IdProviderImpl
# 荣耀通道已集成；保留 SDK 及回调，缺失依赖时应让构建失败。
-keep class com.hihonor.push.** { *; }
-dontwarn com.huawei.agconnect.config.AGConnectServicesConfig
-dontwarn com.huawei.hms.aaid.HmsInstanceId
-dontwarn com.huawei.hms.common.ApiException
-dontwarn com.huawei.hms.push.HmsMessageService
-dontwarn com.huawei.hms.push.RemoteMessage
# Huawei HMS 依赖的厂商/分析可选类，本机无对应 SDK，R8 需忽略
-dontwarn android.telephony.HwTelephonyManager
-dontwarn com.huawei.android.os.BuildEx$VERSION
-dontwarn com.huawei.hianalytics.process.HiAnalyticsConfig$Builder
-dontwarn com.huawei.hianalytics.process.HiAnalyticsConfig
-dontwarn com.huawei.hianalytics.process.HiAnalyticsInstance$Builder
-dontwarn com.huawei.hianalytics.process.HiAnalyticsInstance
-dontwarn com.huawei.hianalytics.process.HiAnalyticsManager
-dontwarn com.huawei.hianalytics.util.HiAnalyticTools
-dontwarn com.huawei.hms.availableupdate.UpdateAdapterMgr
-dontwarn com.huawei.libcore.io.ExternalStorageFile
-dontwarn com.huawei.libcore.io.ExternalStorageFileInputStream
-dontwarn com.huawei.libcore.io.ExternalStorageFileOutputStream
-dontwarn com.huawei.libcore.io.ExternalStorageRandomAccessFile
# 已移除 meizu 厂商 AAR，但 im_libcore 仍保留
# io.rong.push.platform.meizu.MeizuPush/MeiZuReceiver 引用这些类型，不能删除
-dontwarn com.meizu.cloud.pushsdk.PushManager
-dontwarn com.meizu.cloud.pushsdk.MzPushMessageReceiver
-dontwarn com.meizu.cloud.pushsdk.handler.MzPushMessage
-dontwarn com.meizu.cloud.pushsdk.platform.message.PushSwitchStatus
-dontwarn com.meizu.cloud.pushsdk.platform.message.RegisterStatus
-dontwarn com.meizu.cloud.pushsdk.platform.message.SubAliasStatus
-dontwarn com.meizu.cloud.pushsdk.platform.message.SubTagsStatus
-dontwarn com.meizu.cloud.pushsdk.platform.message.UnRegisterStatus
-dontwarn com.vivo.push.IPushActionListener
-dontwarn com.vivo.push.PushClient
-dontwarn com.vivo.push.PushConfig$Builder
-dontwarn com.vivo.push.PushConfig
-dontwarn com.vivo.push.listener.IPushQueryActionListener
-dontwarn com.vivo.push.model.UPSNotificationMessage
-dontwarn com.vivo.push.sdk.OpenClientPushMessageReceiver
-dontwarn com.vivo.push.util.VivoPushException
-dontwarn com.xiaomi.mipush.sdk.MiPushClient
-dontwarn com.xiaomi.mipush.sdk.MiPushMessage
-dontwarn com.xiaomi.mipush.sdk.MiPushCommandMessage
-dontwarn com.xiaomi.mipush.sdk.PushMessageReceiver

# Aliyun FaceVerify (ZIM) SDK uses reflection and JNI throughout; R8 trimming
# breaks verify() at runtime while debug builds keep working.
# https://help.aliyun.com/zh/id-verification/financial-grade-id-verification/integrate-sdk-for-android-into-an-android-application
-keep class com.alipay.face.api.** { *; }
-keep class com.dtf.face.** { *; }
-keep class com.alipay.zoloz.toyger.** { *; }
-keep class com.alipay.deviceid.** { *; }
-keep class net.security.device.api.** { *; }
-keep class face.security.device.api.** { *; }
-keep class com.alibaba.fastjson.** { *; }
-keepclassmembers class * {
    @com.alibaba.fastjson.annotation.JSONField <fields>;
}
-keep class com.alipay.face.network.PopNetHelper { *; }
-keep class com.dtf.face.ui.widget.ToygerWebView { *; }
-keep class com.dtf.face.camera.ICameraCallback {
    void onPreviewFrame*(...);
}
-dontwarn okio.**
-dontwarn org.apache.commons.codec.binary.**
-dontwarn javax.annotation.**

# 阿里云人脸 SDK 裁剪后未打包的可选模块，以及 fastjson 的桌面/服务端可选依赖。
# 来源：android/app/build/outputs/mapping/release/missing_rules.txt（R8 自动生成）
-dontwarn com.dtf.face.camera.render.BeautyPreviewHelper$OnPreviewSwitchFailedListener
-dontwarn com.dtf.face.sms.verify.DTFSMSFacade
-dontwarn com.dtf.wish.ui.WishFragment
-dontwarn com.dtf.wish.ui.WishShowPresenter
-dontwarn java.awt.Color
-dontwarn java.awt.Font
-dontwarn java.awt.Point
-dontwarn java.awt.Rectangle
-dontwarn javax.money.CurrencyUnit
-dontwarn javax.money.Monetary
-dontwarn javax.servlet.ServletOutputStream
-dontwarn javax.servlet.http.HttpServletRequest
-dontwarn javax.servlet.http.HttpServletResponse
-dontwarn javax.ws.rs.Consumes
-dontwarn javax.ws.rs.Produces
-dontwarn javax.ws.rs.RuntimeType
-dontwarn javax.ws.rs.WebApplicationException
-dontwarn javax.ws.rs.core.Configurable
-dontwarn javax.ws.rs.core.Configuration
-dontwarn javax.ws.rs.core.Context
-dontwarn javax.ws.rs.core.Feature
-dontwarn javax.ws.rs.core.FeatureContext
-dontwarn javax.ws.rs.core.MediaType
-dontwarn javax.ws.rs.core.MultivaluedMap
-dontwarn javax.ws.rs.core.Response
-dontwarn javax.ws.rs.core.StreamingOutput
-dontwarn javax.ws.rs.ext.ContextResolver
-dontwarn javax.ws.rs.ext.MessageBodyReader
-dontwarn javax.ws.rs.ext.MessageBodyWriter
-dontwarn javax.ws.rs.ext.Provider
-dontwarn javax.ws.rs.ext.Providers
-dontwarn org.glassfish.jersey.CommonProperties
-dontwarn org.glassfish.jersey.internal.spi.AutoDiscoverable
-dontwarn org.glassfish.jersey.internal.util.PropertiesHelper
-dontwarn org.javamoney.moneta.Money
-dontwarn org.joda.time.DateTime
-dontwarn org.joda.time.DateTimeZone
-dontwarn org.joda.time.Duration
-dontwarn org.joda.time.Instant
-dontwarn org.joda.time.LocalDate
-dontwarn org.joda.time.LocalDateTime
-dontwarn org.joda.time.LocalTime
-dontwarn org.joda.time.Period
-dontwarn org.joda.time.ReadablePartial
-dontwarn org.joda.time.format.DateTimeFormat
-dontwarn org.joda.time.format.DateTimeFormatter
-dontwarn org.springframework.core.MethodParameter
-dontwarn org.springframework.core.ResolvableType
-dontwarn org.springframework.core.annotation.Order
-dontwarn org.springframework.data.redis.serializer.RedisSerializer
-dontwarn org.springframework.data.redis.serializer.SerializationException
-dontwarn org.springframework.http.HttpHeaders
-dontwarn org.springframework.http.HttpInputMessage
-dontwarn org.springframework.http.HttpOutputMessage
-dontwarn org.springframework.http.MediaType
-dontwarn org.springframework.http.converter.AbstractHttpMessageConverter
-dontwarn org.springframework.http.converter.GenericHttpMessageConverter
-dontwarn org.springframework.http.converter.HttpMessageNotReadableException
-dontwarn org.springframework.http.converter.HttpMessageNotWritableException
-dontwarn org.springframework.http.server.ServerHttpRequest
-dontwarn org.springframework.http.server.ServerHttpResponse
-dontwarn org.springframework.http.server.ServletServerHttpRequest
-dontwarn org.springframework.messaging.Message
-dontwarn org.springframework.messaging.MessageHeaders
-dontwarn org.springframework.messaging.converter.AbstractMessageConverter
-dontwarn org.springframework.util.Assert
-dontwarn org.springframework.util.CollectionUtils
-dontwarn org.springframework.util.MimeType
-dontwarn org.springframework.util.ObjectUtils
-dontwarn org.springframework.util.StringUtils
-dontwarn org.springframework.validation.BindingResult
-dontwarn org.springframework.web.bind.annotation.ControllerAdvice
-dontwarn org.springframework.web.bind.annotation.ResponseBody
-dontwarn org.springframework.web.servlet.mvc.method.annotation.ResponseBodyAdvice
-dontwarn org.springframework.web.servlet.view.AbstractView
-dontwarn org.springframework.web.socket.sockjs.frame.AbstractSockJsMessageCodec
-dontwarn retrofit2.Converter$Factory
-dontwarn retrofit2.Converter
-dontwarn retrofit2.Retrofit
-dontwarn springfox.documentation.spring.web.json.Json
-dontwarn xnn.DynamicLibUtil
-dontwarn xnn.XNNWrapper

# 保留 vivo 推送 SDK，避免 Release 混淆影响注册和回调。
-dontwarn com.vivo.push.**
-keep class com.vivo.push.** { *; }
-keep class com.vivo.vms.** { *; }
