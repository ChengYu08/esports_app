#import "MemberVapHostView.h"

#import <AVFoundation/AVFoundation.h>
#import <Metal/Metal.h>
#import "QGVAPConfigModel.h"
#import "UIView+VAP.h"

@class MemberVapHostView;

@interface MemberVapSession : NSObject <HWDMP4PlayDelegate>
@property (nonatomic, weak) MemberVapHostView *host;
@property (nonatomic, strong) UIView *canvas;
@property (nonatomic, assign) CGSize contentSize;
@property (nonatomic, assign) NSInteger remainingLoops;
@property (nonatomic, assign) BOOL loaded;
@property (nonatomic, assign) BOOL ended;
@end

@interface MemberVapHostView ()
@property (nonatomic, copy, nullable) NSString *source;
@property (nonatomic, copy) NSString *mode;
@property (nonatomic, assign) NSInteger loops;
@property (nonatomic, assign) BOOL attempted;
@property (nonatomic, strong, nullable) MemberVapSession *session;
- (void)failSession:(MemberVapSession *)session message:(NSString *)message;
@end

@implementation MemberVapHostView

- (instancetype)initWithFrame:(CGRect)frame {
    self = [super initWithFrame:frame];
    if (self) {
        _mode = @"fit";
        self.clipsToBounds = YES;
        self.opaque = NO;
        self.userInteractionEnabled = NO;
    }
    return self;
}

- (void)updateSource:(NSString *)source mode:(NSString *)mode loops:(NSInteger)loops {
    if ((_source == source || [_source isEqualToString:source]) && [_mode isEqualToString:mode] && _loops == loops) {
        return;
    }
    [self stopSession];
    _source = [source copy];
    _mode = [mode copy];
    _loops = loops;
    _attempted = NO;
    [self startIfReady];
}

- (void)didMoveToWindow {
    [super didMoveToWindow];
    if (!self.window) {
        [self stopSession];
        self.attempted = NO;
        return;
    }
    [self startIfReady];
}

- (void)layoutSubviews {
    [super layoutSubviews];
    [self startIfReady];
    [self layoutCanvas];
}

- (void)layoutCanvas {
    CGRect frame = self.bounds;
    CGSize contentSize = self.session.contentSize;
    if ([self.mode isEqualToString:@"fit"] && contentSize.width > 0 && contentSize.height > 0 &&
        CGRectGetWidth(frame) > 0 && CGRectGetHeight(frame) > 0) {
        frame = AVMakeRectWithAspectRatioInsideRect(contentSize, frame);
    }
    self.session.canvas.frame = frame;
}

- (void)startIfReady {
    if (self.attempted || self.source.length == 0 || !self.window ||
        CGRectGetWidth(self.bounds) <= 0 || CGRectGetHeight(self.bounds) <= 0) {
        return;
    }
    self.attempted = YES;
    NSURL *url = [NSURL URLWithString:self.source];
    BOOL isDirectory = NO;
    if (!url.isFileURL || ![[NSFileManager defaultManager] fileExistsAtPath:url.path isDirectory:&isDirectory] || isDirectory) {
        [self emitFailure:@"VAP 本地文件不可用"];
        return;
    }
    if (!MTLCreateSystemDefaultDevice()) {
        [self emitFailure:@"当前设备无法使用 Metal 播放 VAP"];
        return;
    }

    MemberVapSession *session = [MemberVapSession new];
    session.host = self;
    session.remainingLoops = self.loops;
    session.canvas = [[UIView alloc] initWithFrame:self.bounds];
    session.canvas.userInteractionEnabled = NO;
    session.canvas.opaque = NO;
    session.canvas.vap_memberNineSlice = [self.mode isEqualToString:@"nineSlice"];
    session.canvas.hwd_enterBackgroundOP = HWDMP4EBOperationTypePauseAndResume;
    [session.canvas setMute:YES];
    self.session = session;
    [self addSubview:session.canvas];
    [session.canvas playHWDMP4:url.path repeatCount:self.loops == 0 ? -1 : self.loops - 1 delegate:session];
}

- (void)stopSession {
    MemberVapSession *session = self.session;
    self.session = nil;
    session.canvas.hwd_Delegate = nil;
    [session.canvas stopHWDMP4];
    [session.canvas removeFromSuperview];
}

- (void)emitFailure:(NSString *)message {
    if (self.didFail) {
        self.didFail(message);
    }
}

- (void)failSession:(MemberVapSession *)session message:(NSString *)message {
    if (self.session != session || session.ended) {
        return;
    }
    [self stopSession];
    [self emitFailure:message];
}

@end

@implementation MemberVapSession

- (BOOL)shouldStartPlayMP4:(UIView *)container config:(QGVAPConfigModel *)config {
    if (self.host.session != self) {
        return NO;
    }
    self.contentSize = config.info.size;
    [self.host layoutCanvas];
    return YES;
}

- (void)viewDidStartPlayMP4:(UIView *)container {
    dispatch_async(dispatch_get_main_queue(), ^{
        MemberVapHostView *host = self.host;
        if (host.session == self && !self.loaded && !self.ended) {
            self.loaded = YES;
            if (host.didLoad) {
                host.didLoad();
            }
        }
    });
}

- (void)viewDidFinishPlayMP4:(NSInteger)totalFrameCount view:(UIView *)container {
    dispatch_async(dispatch_get_main_queue(), ^{
        MemberVapHostView *host = self.host;
        if (host.session != self || self.ended) {
            return;
        }
        if (!self.loaded) {
            [host failSession:self message:@"VAP 没有可显示的帧"];
            return;
        }
        if (self.remainingLoops > 0 && --self.remainingLoops == 0) {
            self.ended = YES;
            if (host.didFinish) {
                host.didFinish();
            }
        }
    });
}

- (void)viewDidStopPlayMP4:(NSInteger)lastFrameIndex view:(UIView *)container {
    dispatch_async(dispatch_get_main_queue(), ^{
        [self.host failSession:self message:@"VAP 播放已中止"];
    });
}

- (void)viewDidFailPlayMP4:(NSError *)error {
    dispatch_async(dispatch_get_main_queue(), ^{
        [self.host failSession:self message:error.localizedDescription ?: @"VAP 解码失败"];
    });
}

@end
