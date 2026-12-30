#import "KCWXLegacy.h"

@implementation KCWXLegacy

+ (BOOL)registerAppIDOnly:(NSString *)appid {
    if ([WXApi respondsToSelector:@selector(registerAppID:)]) {
        return [WXApi registerAppID:appid];
    }
    return NO;
}

+ (void)sendForceScheme:(id)req completion:(void (^)(BOOL))completion {
    SEL sel = NSSelectorFromString(@"sendReq:isAutoResend:forceScheme:completion:");
    if (req && [WXApi respondsToSelector:sel]) {
        [WXApi sendReq:req isAutoResend:NO forceScheme:YES completion:^(BOOL ok) {
            if (completion) completion(ok);
        }];
        return;
    }
    if (completion) completion(NO);
}

@end
