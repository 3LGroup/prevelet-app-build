// IWBandBridge: the IWOWN B9 band through IWOWN's iOS SDK (BLEMidAutumn.framework), in
// Objective-C so every SDK callback is matched by its exact selector. IwownBandModule.swift
// exposes it to JS. Plain Foundation types only here: this header never imports the SDK, so
// the module still builds (with the B9 switched off) on a build machine without the SDK.

#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

@interface IWBandBridge : NSObject

+ (instancetype)shared;

/// YES when this build linked IWOWN's SDK (vendor/iwown, copied in by scripts/ci).
+ (BOOL)sdkAvailable;

/// A band answered a scan: @{ name, mac }.
@property (nonatomic, copy, nullable) void (^onDeviceFound)(NSDictionary *device);
/// The link changed (NO: dropped).
@property (nonatomic, copy, nullable) void (^onConnectionState)(BOOL connected);
/// A live value: @{ heartRate }.
@property (nonatomic, copy, nullable) void (^onVitals)(NSDictionary *vitals);

- (void)startScan;
- (void)stopScan;
/// Connect the band with this MAC (scanning for it first when needed). error is nil on success:
/// "not_found" (never seen), "not_iwown" (linked but never answered the SDK's handshake) or
/// "connect_failed".
- (void)connect:(NSString *)mac completion:(void (^)(NSString *_Nullable error))completion;
- (BOOL)isConnected;
/// The connected band's own Bluetooth name ("" when unknown).
- (NSString *)connectedName;
- (void)startVitals;
- (void)stopVitals;
/// Today's record from the band: steps, distanceKm, calories and the latest heart rate, blood
/// pressure, SpO2 and temperature, each with its time as ISO 8601. Empty when nothing came.
- (void)syncDay:(void (^)(NSDictionary *day))completion;
/// @{ level, charging } or nil.
- (void)readBattery:(void (^)(NSDictionary *_Nullable battery))completion;
- (void)disconnect;
/// The last few hundred SDK calls and answers, oldest first ("HH:mm:ss …"), for Band Test.
- (NSArray<NSString *> *)debugLog;

@end

NS_ASSUME_NONNULL_END
