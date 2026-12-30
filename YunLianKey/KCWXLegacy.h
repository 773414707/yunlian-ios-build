//
//  KCWXLegacy.h
//  微信 SDK 里存在、但官方头文件没暴露的两个老接口。
//  用途：在没有配置好 Universal Link（苹果后台 Associated Domains + 域名下 AASA）时，
//  用「只登记 appid」的方式注册，并强制走 URL Scheme 发送 —— 也就是安卓那种"填了 AppID 就能发"的路子。
//  声明成分类、不实现，运行时会落到 SDK 自带的真实实现上。
//
#import <Foundation/Foundation.h>
#import <WechatOpenSDK/WXApi.h>

NS_ASSUME_NONNULL_BEGIN

@interface WXApi (KCLegacy)

/// 老接口：不校验 Universal Link，只按 appid 注册
+ (BOOL)registerAppID:(NSString *)appid;

/// 强制走 URL Scheme 发送（forceScheme = YES 时不再依赖 Universal Link）
+ (void)sendReq:(BaseReq *)req
   isAutoResend:(BOOL)autoResend
    forceScheme:(BOOL)forceScheme
     completion:(void (^ __nullable)(BOOL success))completion;

@end

/// Swift 侧统一用这个门面，避免分类方法在 Swift 里不可见
@interface KCWXLegacy : NSObject
+ (BOOL)registerAppIDOnly:(NSString *)appid;
+ (void)sendForceScheme:(id)req completion:(void (^)(BOOL ok))completion;
@end

NS_ASSUME_NONNULL_END
