// VBAutoMeasure: switches on the VB10's own automatic measuring (heart rate, blood pressure,
// SpO2, temperature) so the band measures and stores them while the app is closed. In
// Objective-C so each Veepoo SDK selector is called exactly as declared. Plain Foundation types
// here: VeepooBandModule.swift calls it.

#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

@interface VBAutoMeasure : NSObject

/// Turn automatic measuring on for every vital the band supports, every `minutes` (raised to the
/// band's own minimum step), all day. `done` gets a short line saying what the band accepted.
+ (void)enableEveryMinutes:(NSInteger)minutes done:(void (^)(NSString *status))done;

@end

NS_ASSUME_NONNULL_END
