// 格航控车蓝牙收发日志注入库（自签、不越狱）
// 作用：把 App 与车机之间每一条 BLE 写入/通知原样写进 Documents/ghlog.txt，
//       用户在「文件」App 里就能把它导出来，不用连电脑。
// 做法：swizzle CoreBluetooth 的 writeValue / setDelegate，用 delegate 代理截 didUpdateValue。
// 原则：只记日志，绝不吃掉原来的调用；任何异常都不能让 App 崩。

#import <Foundation/Foundation.h>
#import <CoreBluetooth/CoreBluetooth.h>
#import <objc/runtime.h>

static NSString *GHTag(id obj) {
    @try {
        if ([obj isKindOfClass:[CBPeripheral class]]) {
            CBPeripheral *p = (CBPeripheral *)obj;
            NSString *n = p.name ?: @"";
            return [NSString stringWithFormat:@"%@(%@)", n, p.identifier.UUIDString];
        }
        if ([obj isKindOfClass:[CBCharacteristic class]]) {
            CBCharacteristic *c = (CBCharacteristic *)obj;
            return [NSString stringWithFormat:@"chr=%@", c.UUID.UUIDString];
        }
        if ([obj isKindOfClass:[CBService class]]) {
            CBService *sv = (CBService *)obj;
            return [NSString stringWithFormat:@"svc=%@", sv.UUID.UUIDString];
        }
    } @catch (__unused NSException *e) {}
    return @"";
}

static void GHLog(NSString *line) {
    @try {
        static dispatch_queue_t q;
        static NSString *path;
        static dispatch_once_t once;
        dispatch_once(&once, ^{
            q = dispatch_queue_create("gh.blelog", DISPATCH_QUEUE_SERIAL);
            NSString *docs = NSSearchPathForDirectoriesInDomains(NSDocumentDirectory, NSUserDomainMask, YES).firstObject;
            path = [docs stringByAppendingPathComponent:@"ghlog.txt"];
        });
        NSDateFormatter *df = [[NSDateFormatter alloc] init];
        df.dateFormat = @"HH:mm:ss.SSS";
        NSString *stamp = [df stringFromDate:[NSDate date]];
        NSString *full = [NSString stringWithFormat:@"%@ %@\n", stamp, line];
        dispatch_async(q, ^{
            NSFileHandle *fh = [NSFileHandle fileHandleForWritingAtPath:path];
            if (!fh) {
                [full writeToFile:path atomically:YES encoding:NSUTF8StringEncoding error:nil];
            } else {
                @try {
                    [fh seekToEndOfFile];
                    [fh writeData:[full dataUsingEncoding:NSUTF8StringEncoding]];
                    [fh closeFile];
                } @catch (__unused NSException *e) {}
            }
        });
    } @catch (__unused NSException *e) {}
}

#pragma mark - delegate 代理

@interface GHDelegateProxy : NSObject
@property (nonatomic, weak) id target;
@end

@implementation GHDelegateProxy

- (BOOL)respondsToSelector:(SEL)sel {
    if ([super respondsToSelector:sel]) return YES;
    return [self.target respondsToSelector:sel];
}

- (NSMethodSignature *)methodSignatureForSelector:(SEL)sel {
    NSMethodSignature *s = [self.target methodSignatureForSelector:sel];
    if (s) return s;
    return [super methodSignatureForSelector:sel];
}

- (void)forwardInvocation:(NSInvocation *)inv {
    @try {
        NSString *name = NSStringFromSelector(inv.selector);
        if ([name isEqualToString:@"peripheral:didUpdateValueForCharacteristic:error:"]) {
            id ch = nil;
            [inv getArgument:&ch atIndex:3];
            if ([ch isKindOfClass:[CBCharacteristic class]]) {
                NSData *d = ((CBCharacteristic *)ch).value;
                GHLog([NSString stringWithFormat:@"RX %@ %@", GHTag(ch), d ? [d description] : @"(nil)"]);
            }
        } else if ([name isEqualToString:@"peripheral:didWriteValueForCharacteristic:error:"]) {
            id ch = nil; id err = nil;
            [inv getArgument:&ch atIndex:3];
            [inv getArgument:&err atIndex:4];
            GHLog([NSString stringWithFormat:@"TX-ack %@ %@", GHTag(ch), err ?: @"ok"]);
        } else if ([name isEqualToString:@"peripheral:didDiscoverCharacteristicsForService:error:"]) {
            id svc = nil;
            [inv getArgument:&svc atIndex:3];
            GHLog([NSString stringWithFormat:@"发现服务特征 %@", GHTag(svc)]);
        } else if ([name hasPrefix:@"centralManager:"]) {
            GHLog([NSString stringWithFormat:@"事件 %@", name]);
        }
    } @catch (__unused NSException *e) {}

    if ([self.target respondsToSelector:inv.selector]) {
        [inv invokeWithTarget:self.target];
    }
}

@end

// peripheral / central 对象 -> proxy 的强引用表（proxy 若被释放，CoreBluetooth 回调会丢）
static NSMapTable *GHProxies(void) {
    static NSMapTable *m;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        m = [NSMapTable mapTableWithKeyOptions:NSPointerFunctionsStrongMemory
                                   valueOptions:NSPointerFunctionsStrongMemory];
    });
    return m;
}

#pragma mark - swizzle

static void GHInstall(void) {
    @try {
        // 1. 写入帧（发送方向）
        Method w1 = class_getInstanceMethod([CBPeripheral class], @selector(writeValue:forCharacteristic:type:));
        Method w2 = class_getInstanceMethod([CBPeripheral class], @selector(gh_writeValue:forCharacteristic:type:));
        if (w1 && w2) method_exchangeImplementations(w1, w2);

        Method d1 = class_getInstanceMethod([CBPeripheral class], @selector(setDelegate:));
        Method d2 = class_getInstanceMethod([CBPeripheral class], @selector(gh_setDelegate:));
        if (d1 && d2) method_exchangeImplementations(d1, d2);

        Method c1 = class_getInstanceMethod([CBCentralManager class], @selector(setDelegate:));
        Method c2 = class_getInstanceMethod([CBCentralManager class], @selector(gh_centralSetDelegate:));
        if (c1 && c2) method_exchangeImplementations(c1, c2);

        Method n1 = class_getInstanceMethod([CBPeripheral class], @selector(setNotifyValue:forCharacteristic:));
        Method n2 = class_getInstanceMethod([CBPeripheral class], @selector(gh_setNotifyValue:forCharacteristic:));
        if (n1 && n2) method_exchangeImplementations(n1, n2);

        GHLog(@"=== ghlog 注入成功，开始记录蓝牙 ===");
    } @catch (__unused NSException *e) {
        GHLog([NSString stringWithFormat:@"注入失败 %@", e]);
    }
}

@implementation CBPeripheral (GHLog)

- (void)gh_writeValue:(NSData *)data forCharacteristic:(CBCharacteristic *)ch type:(CBCharacteristicWriteType)type {
    @try {
        GHLog([NSString stringWithFormat:@"TX %@ len=%lu type=%ld %@",
               GHTag(ch), (unsigned long)data.length, (long)type, [data description]]);
    } @catch (__unused NSException *e) {}
    [self gh_writeValue:data forCharacteristic:ch type:type];
}

- (void)gh_setNotifyValue:(BOOL)on forCharacteristic:(CBCharacteristic *)ch {
    @try { GHLog([NSString stringWithFormat:@"订阅通知 %@ on=%d", GHTag(ch), on]); } @catch (__unused NSException *e) {}
    [self gh_setNotifyValue:on forCharacteristic:ch];
}

- (void)gh_setDelegate:(id<CBPeripheralDelegate>)delegate {
    @try {
        if (delegate && ![delegate isKindOfClass:[GHDelegateProxy class]]) {
            GHDelegateProxy *px = [[GHDelegateProxy alloc] init];
            px.target = delegate;
            [GHProxies() setObject:px forKey:self];
            [self gh_setDelegate:(id<CBPeripheralDelegate>)px];
            return;
        }
    } @catch (__unused NSException *e) {}
    [self gh_setDelegate:delegate];
}

@end

@implementation CBCentralManager (GHLog)

- (void)gh_centralSetDelegate:(id<CBCentralManagerDelegate>)delegate {
    @try {
        if (delegate && ![delegate isKindOfClass:[GHDelegateProxy class]]) {
            GHDelegateProxy *px = [[GHDelegateProxy alloc] init];
            px.target = delegate;
            [GHProxies() setObject:px forKey:self];
            [self gh_centralSetDelegate:(id<CBCentralManagerDelegate>)px];
            return;
        }
    } @catch (__unused NSException *e) {}
    [self gh_centralSetDelegate:delegate];
}

@end

__attribute__((constructor))
static void GHInit(void) {
    @autoreleasepool { GHInstall(); }
}
