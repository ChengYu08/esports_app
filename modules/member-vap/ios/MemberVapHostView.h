#import <UIKit/UIKit.h>

NS_ASSUME_NONNULL_BEGIN

@interface MemberVapHostView : UIView

@property (nonatomic, copy, nullable) void (^didLoad)(void);
@property (nonatomic, copy, nullable) void (^didFinish)(void);
@property (nonatomic, copy, nullable) void (^didFail)(NSString *message);

- (void)updateSource:(NSString * _Nullable)source mode:(NSString *)mode loops:(NSInteger)loops
    NS_SWIFT_NAME(update(source:mode:loops:));

@end

NS_ASSUME_NONNULL_END
