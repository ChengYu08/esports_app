//
//  DTFIdentityProtocol.h
//  DTFUtility
//
//  Created by mengbingchuan on 2023/6/7.
//  Copyright © 2023 com.alipay.iphoneclient.zoloz. All rights reserved.
//
#import <Foundation/Foundation.h>
#import "ZIMResponse.h"
#import "DTFRPCProxyProtocol.h"

typedef NS_OPTIONS(NSUInteger, ZIMGetMetaInfoOptions) {
    ZIMGetMetaInfoOptionNone            = 0,
    ZIMGetMetaInfoOptionGuardToken      = 1 << 0,
    ZIMGetMetaInfoOptionGuardTokenInfo  = 1 << 1,
};

@protocol DTFFaceIdentityProtocol <NSObject>

- (void)initSDK;

- (void)initIPv6;

- (NSString *)getVersion;

- (void)setDataProtocolVersion:(NSString *)version;

- (void)setRpcProxy:(id<DTFRPCProxyProtocol>)proxy;

- (NSDictionary *)getMetaInfo;
- (NSDictionary *)getMetaInfoWithOptions:(ZIMGetMetaInfoOptions)options;

- (void)getMetaInfoWithCompletion:(void (^)(NSDictionary *metaInfo))completion;

- (void)preload:(NSDictionary *)param completion:(void (^)(BOOL success))completion;

- (void)verifyWith:(NSString *)zimId
         extParams:(NSDictionary *)params
      onCompletion:(void (^)(ZIMResponse *response))callback;
-(BOOL)isBusyWithVerifing:(NSString *)newZimId;

@end
