//
//  DTFTopView.h
//  DTFUtility
//
//  Created by 程佳兵(威琦) on 2025/11/19.
//  Copyright © 2025 com.alipay.iphoneclient.zoloz. All rights reserved.
//

#import <UIKit/UIKit.h>

NS_ASSUME_NONNULL_BEGIN

@interface DTFTopView : UIView

@property(nonatomic, strong, readonly) UIButton *backButton;

@property(nonatomic, strong, readonly) UIButton *closeButton;

@property(nonatomic, strong, readonly) UILabel *titleLabel;

- (void)canGoback:(BOOL)canGoback;

@end

NS_ASSUME_NONNULL_END
