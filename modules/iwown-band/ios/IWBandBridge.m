// IWBandBridge: see IWBandBridge.h.
//
// Calls as IWOWN's own demo makes them (iwown_ble_demo_ios_260622, AutumnTest/Classes/BLE):
//   - Manager:  [BLEAutumn midAutumn:BLEProtocol_Any], discover + connect delegates
//   - Scan:     startScan (the SDK picks IWOWN's service UUIDs) -> solsticeDidDiscoverDeviceWithMAC:
//   - Connect:  bindDevice: -> solsticeDidConnectDevice: -> [autumn solstice],
//               resumeCmdQueueAfterResponse, registerSolsticeEquinox: -> readRequiredInfoAfterConnect
//               (the SDK's handshake is done: only then is the band ready)
//   - Battery:  readDeviceBattery -> readResponseFromDevice: CMD_RESPONSE_DEVICE_GET_BATTERY, ZRDeviceInfo.batLevel
//   - Record:   getDataStoreDate -> updateNormalHealthDataInfo: (the health index: one DDInfo per stored
//               day) -> startSpecialData:SD_TYPE_DATA_NORMAL withDate:startSeq:endSeq: per day
//               -> updateNormalHealthData: HDTypeHealthMinute (ZRData61Model: steps, heart rate,
//               blood pressure, SpO2, temperature) -> syscDataFinishedStateChange: KSyscDataState61End
//   - Live HR:  switchStandardHeartRate:YES -> responseHeartRateData:
//   - Auto HR:  readDeviceOptionWithBlock: -> ZRHWOption.autoHeartRate, switched on if off
// The B9 measures by itself every 30 minutes (IWOWN, 19 Oct 2026), so its record is the main source.
//
// Every SDK call and answer goes to a short log (debugLog), shown and shared from Band Test, so a
// real band's behaviour can be read without a Mac (first B9 test, 29 Nov 2026: paired, no data).

#import "IWBandBridge.h"
#import <CoreBluetooth/CoreBluetooth.h>

#if __has_include(<BLEMidAutumn/BLEMidAutumn.h>)
#import <BLEMidAutumn/BLEMidAutumn.h>
#define IW_HAS_SDK 1
#else
#define IW_HAS_SDK 0
#endif

static const NSUInteger LOG_MAX = 300;

@interface IWBandBridge ()
@property (nonatomic, strong) NSMutableArray<NSString *> *logLines;
@end

#if IW_HAS_SDK
@interface IWBandBridge () <BleDiscoverDelegate, BleConnectDelegate, BLEquinox>
@property (nonatomic, strong) BLEAutumn *autumn;
@property (nonatomic, strong, nullable) id<BLESolstice> solstice;
@property (nonatomic, strong) NSMutableDictionary<NSString *, ZRBlePeripheral *> *scanned;
@property (nonatomic, copy, nullable) NSString *connectedMac;
@property (nonatomic, copy, nullable) NSString *bandName;
@property (nonatomic, assign) BOOL ready;
// A connect waiting for its band to be found, linked and to finish the handshake.
@property (nonatomic, copy, nullable) NSString *pendingMac;
@property (nonatomic, copy, nullable) void (^pendingConnect)(NSString *_Nullable error);
@property (nonatomic, assign) NSInteger connectToken;
// Battery reads waiting for the band's answer.
@property (nonatomic, strong) NSMutableArray *batteryWaiters;
// The record sync in progress.
@property (nonatomic, copy, nullable) void (^pendingSync)(NSDictionary *day);
@property (nonatomic, strong) NSMutableArray<DDInfo *> *syncQueue;
@property (nonatomic, strong) NSMutableArray<ZRData61Model *> *syncRecords;
@property (nonatomic, assign) BOOL syncAwaitingIndex;
@property (nonatomic, assign) NSInteger syncToken;
@property (nonatomic, assign) NSInteger healthCount;
// The day being read: a "done" signal for an older day is ignored.
@property (nonatomic, assign) NSInteger dayToken;
// Automatic measuring checked on this connection, and the band's settings as it last sent them.
@property (nonatomic, assign) BOOL autoChecked;
@property (nonatomic, strong, nullable) ZRHWOption *lastOption;
@end
#endif

@implementation IWBandBridge

+ (instancetype)shared {
  static IWBandBridge *s;
  static dispatch_once_t once;
  dispatch_once(&once, ^{ s = [[IWBandBridge alloc] init]; });
  return s;
}

+ (BOOL)sdkAvailable { return IW_HAS_SDK ? YES : NO; }

#pragma mark - Log

- (void)log:(NSString *)line {
  static NSDateFormatter *f;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    f = [[NSDateFormatter alloc] init];
    f.locale = [NSLocale localeWithLocaleIdentifier:@"en_US_POSIX"];
    f.dateFormat = @"HH:mm:ss";
  });
  NSString *entry = [NSString stringWithFormat:@"%@ %@", [f stringFromDate:[NSDate date]], line];
  @synchronized (self) {
    if (!self.logLines) self.logLines = [NSMutableArray array];
    [self.logLines addObject:entry];
    if (self.logLines.count > LOG_MAX) [self.logLines removeObjectsInRange:NSMakeRange(0, self.logLines.count - LOG_MAX)];
  }
}

- (NSArray<NSString *> *)debugLog {
  @synchronized (self) { return [self.logLines copy] ?: @[]; }
}

#if IW_HAS_SDK

- (instancetype)init {
  if ((self = [super init])) {
    _scanned = [NSMutableDictionary dictionary];
    _batteryWaiters = [NSMutableArray array];
    _syncQueue = [NSMutableArray array];
    _syncRecords = [NSMutableArray array];
    _logLines = [NSMutableArray array];
  }
  return self;
}

/// Created on first use, so the Bluetooth manager starts only when the B9 family is used.
- (BLEAutumn *)manager {
  if (!_autumn) {
    _autumn = [BLEAutumn midAutumn:BLEProtocol_Any];
    _autumn.discoverDelegate = self;
    _autumn.connectDelegate = self;
    [self log:@"manager created (BLEProtocol_Any)"];
  }
  return _autumn;
}

/// The band's iPhone identifier: stable, and present from the first sighting. The SDK reports a
/// B9 first without its MAC, then with it; keying by MAC listed one band twice (29 Nov 2026).
static NSString *keyFor(ZRBlePeripheral *d) {
  NSString *key = d.uuidString.length ? d.uuidString : (d.cbDevice.identifier.UUIDString ?: d.mediaAC);
  return key ?: @"";
}

static void onMain(dispatch_block_t b) {
  if ([NSThread isMainThread]) b(); else dispatch_async(dispatch_get_main_queue(), b);
}

static NSString *stamp(NSDate *d) {
  if (!d) return @"nil";
  static NSDateFormatter *f;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    f = [[NSDateFormatter alloc] init];
    f.locale = [NSLocale localeWithLocaleIdentifier:@"en_US_POSIX"];
    f.calendar = [NSCalendar calendarWithIdentifier:NSCalendarIdentifierGregorian];
    f.dateFormat = @"yyyy-MM-dd HH:mm";
  });
  return [f stringFromDate:d];
}

#pragma mark - Scan

- (void)startScan {
  onMain(^{ [self log:@"startScan"]; [[self manager] startScan]; });
}

- (void)stopScan {
  onMain(^{ [[self manager] stopScan]; });
}

- (void)solsticeDidDiscoverDeviceWithMAC:(ZRBlePeripheral *)iwDevice {
  onMain(^{
    NSString *key = keyFor(iwDevice);
    if (!key.length) return;
    BOOL isNew = self.scanned[key] == nil;
    self.scanned[key] = iwDevice;
    NSString *name = iwDevice.deviceName.length ? iwDevice.deviceName : (iwDevice.cbDevice.name ?: @"");
    if (isNew) [self log:[NSString stringWithFormat:@"found '%@' mac=%@ uuid=%@ rssi=%@", name, iwDevice.mediaAC ?: @"-", iwDevice.uuidString ?: @"-", iwDevice.RSSI]];
    if (self.onDeviceFound) self.onDeviceFound(@{ @"name": name, @"mac": key });
    // A band saved by an earlier build under its MAC is still found by it.
    BOOL wanted = self.pendingMac && ([self.pendingMac caseInsensitiveCompare:key] == NSOrderedSame
      || (iwDevice.mediaAC.length && [self.pendingMac caseInsensitiveCompare:iwDevice.mediaAC] == NSOrderedSame));
    if (wanted) {
      [[self manager] stopScan];
      [self bind:iwDevice];
    }
  });
}

- (void)solsticeStopScan {}

#pragma mark - Connect

- (void)finishConnect:(NSString *_Nullable)error {
  void (^cb)(NSString *_Nullable) = self.pendingConnect;
  self.pendingConnect = nil;
  self.pendingMac = nil;
  self.connectToken += 1;
  [self log:[NSString stringWithFormat:@"connect -> %@", error ?: @"ok"]];
  if (cb) cb(error);
}

- (void)bind:(ZRBlePeripheral *)device {
  self.connectedMac = keyFor(device);
  self.bandName = device.deviceName.length ? device.deviceName : (device.cbDevice.name ?: @"");
  self.ready = NO;
  [self log:[NSString stringWithFormat:@"bindDevice '%@' %@", self.bandName, self.connectedMac]];
  [[self manager] bindDevice:device];
}

- (void)connect:(NSString *)mac completion:(void (^)(NSString *_Nullable))completion {
  onMain(^{
    [self log:[NSString stringWithFormat:@"connect(%@)", mac]];
    if (self.pendingConnect) [self finishConnect:@"connect_failed"];
    if (self.ready && self.connectedMac && [self.connectedMac caseInsensitiveCompare:mac] == NSOrderedSame
        && [[self manager] getPeripheralState] == CBPeripheralStateConnected) {
      [self log:@"already connected"];
      completion(nil);
      return;
    }
    self.pendingConnect = completion;
    self.pendingMac = mac;
    NSInteger token = ++self.connectToken;
    ZRBlePeripheral *known = nil;
    for (NSString *k in self.scanned) {
      if ([k caseInsensitiveCompare:mac] == NSOrderedSame) { known = self.scanned[k]; break; }
    }
    if (known) [self bind:known]; else { [self log:@"not seen yet: scanning"]; [[self manager] startScan]; }
    // Found and linked but no handshake within 25 s: not a band this SDK speaks.
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(25 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
      if (self.connectToken != token || !self.pendingConnect) return;
      BOOL linked = self.solstice != nil;
      [[self manager] stopScan];
      [[self manager] cancelConnect];
      [self finishConnect:linked ? @"not_iwown" : @"not_found"];
    });
  });
}

- (void)solsticeDidConnectDevice:(ZRBlePeripheral *)device {
  onMain(^{
    [self log:[NSString stringWithFormat:@"didConnect '%@'", device.deviceName ?: @""]];
    self.autoChecked = NO;
    self.lastOption = nil;
    self.solstice = [[self manager] solstice];
    [[self manager] resumeCmdQueueAfterResponse];
    BOOL ok = [[self manager] registerSolsticeEquinox:self];
    [self log:[NSString stringWithFormat:@"solstice=%@ registered=%d protocol=%ld", self.solstice ? @"yes" : @"nil", ok, (long)[[self manager] getBleProtocolType]]];
  });
}

- (void)readRequiredInfoAfterConnect {
  onMain(^{
    [self log:@"handshake done (readRequiredInfoAfterConnect)"];
    self.ready = YES;
    [self.solstice syscTimeAtOnce];
    [self.solstice readDeviceInfo];
    [self ensureAutoHeartRate];
    if (self.onConnectionState) self.onConnectionState(YES);
    [self finishConnect:nil];
  });
}

/// A new band may ship with automatic measuring off; without it the record stays empty. The band's
/// settings come back through readResponseFromDevice: (response 25, ZRHWOption), not through the
/// read's block (1 Dec 2026 log: the block never ran, every stored minute was empty).
- (void)ensureAutoHeartRate {
  // The settings already came during the handshake: apply them now that the band takes commands.
  if (self.lastOption) { [self applyAutoMeasure:self.lastOption]; return; }
  id<BLESolstice> s = self.solstice;
  if (!s) return;
  // Ask for them as IWOWN's demo does (the answer comes through readResponseFromDevice:). A B9
  // reconnecting often sends nothing (1 Dec 2026, build 329): then write the SDK's default
  // settings with automatic measuring on, as the demo's "set option" does.
  [self log:@"reading device option"];
  [s readDeviceOption];
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(5 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    if (self.autoChecked || !self.ready || !self.solstice) return;
    self.autoChecked = YES;
    ZRHWOption *opt = [ZRHWOption defaultModel];
    opt.autoHeartRate = YES;
    opt.autoHeartRateStart = 0;
    opt.autoHeartRateEnd = 23;
    opt.autoSleep = YES;
    [self.solstice setDeviceOption:opt];
    [self log:@"no device option from the band: wrote defaults with autoHeartRate on, 0-23"];
  });
}

/// Switch automatic measuring on (all day) if the band has it off. Once per connection.
- (void)applyAutoMeasure:(ZRHWOption *)opt {
  if (self.autoChecked || !self.solstice || !self.ready) return;
  self.autoChecked = YES;
  [self log:[NSString stringWithFormat:@"device option: autoHeartRate=%d %ld-%ld wearRecognize=%d",
             opt.autoHeartRate, (long)opt.autoHeartRateStart, (long)opt.autoHeartRateEnd, opt.wearRecognize]];
  if (!opt.autoHeartRate || opt.autoHeartRateEnd <= opt.autoHeartRateStart) {
    opt.autoHeartRate = YES;
    opt.autoHeartRateStart = 0;
    opt.autoHeartRateEnd = 23;
    [self.solstice setDeviceOption:opt];
    [self log:@"autoHeartRate switched on, 0-23"];
  }
}

- (void)solsticeDidDisConnectWithDevice:(ZRBlePeripheral *)device andError:(NSError *)error {
  onMain(^{
    [self log:[NSString stringWithFormat:@"disconnected: %@", error.localizedDescription ?: @"-"]];
    self.ready = NO;
    self.solstice = nil;
    if (self.onConnectionState) self.onConnectionState(NO);
    if (self.pendingConnect) [self finishConnect:@"connect_failed"];
    [self finishSync];
    [self answerBattery:nil];
  });
}

- (void)solsticeDidFailToConnectDevice:(ZRBlePeripheral *)device andError:(NSError *)error {
  onMain(^{
    [self log:[NSString stringWithFormat:@"failed to connect: %@", error.localizedDescription ?: @"-"]];
    if (self.pendingConnect) [self finishConnect:@"connect_failed"];
  });
}

- (void)solsticeConnectTimeOut {
  onMain(^{
    [self log:@"connect timeout (SDK)"];
    if (self.pendingConnect) [self finishConnect:@"connect_failed"];
  });
}

- (BOOL)isConnected {
  return self.ready && self.solstice != nil;
}

- (NSString *)connectedName {
  return self.bandName ?: @"";
}

- (void)disconnect {
  onMain(^{
    [self log:@"disconnect"];
    if (self.pendingConnect) [self finishConnect:@"connect_failed"];
    [self finishSync];
    if (self.solstice) [self.solstice switchStandardHeartRate:NO];
    [[self manager] stopScan];
    [[self manager] cancelConnect];
    self.ready = NO;
    self.solstice = nil;
  });
}

#pragma mark - Live heart rate

- (void)startVitals {
  onMain(^{
    [self log:[NSString stringWithFormat:@"startVitals (standard HR on) solstice=%@", self.solstice ? @"yes" : @"nil"]];
    if (self.solstice) [self.solstice switchStandardHeartRate:YES];
  });
}

- (void)stopVitals {
  onMain(^{ if (self.solstice) [self.solstice switchStandardHeartRate:NO]; });
}

- (void)responseHeartRateData:(NSInteger)hr {
  onMain(^{
    [self log:[NSString stringWithFormat:@"live heart rate %ld", (long)hr]];
    if (hr > 0 && self.onVitals) self.onVitals(@{ @"heartRate": @(hr) });
  });
}

#pragma mark - Battery and device info

- (void)readBattery:(void (^)(NSDictionary *_Nullable))completion {
  onMain(^{
    if (!self.solstice) { completion(nil); return; }
    [self.batteryWaiters addObject:[completion copy]];
    [self.solstice readDeviceBattery];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(6 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
      if (self.batteryWaiters.count) [self log:@"battery: no answer in 6 s"];
      [self answerBattery:nil];
    });
  });
}

- (void)answerBattery:(NSDictionary *_Nullable)battery {
  NSArray *waiters = [self.batteryWaiters copy];
  [self.batteryWaiters removeAllObjects];
  for (void (^cb)(NSDictionary *_Nullable) in waiters) cb(battery);
}

- (void)readResponseFromDevice:(ZRReadResponse *)response {
  onMain(^{
    id data = response.data;
    if ([data isKindOfClass:[ZRDeviceInfo class]]) {
      ZRDeviceInfo *info = (ZRDeviceInfo *)data;
      [self log:[NSString stringWithFormat:@"response %ld: model=%@ version=%@ protocol=%@ battery=%lu mac=%@",
                 (long)response.cmdResponse, info.model ?: @"-", info.version ?: @"-", info.protocolVer ?: @"-",
                 (unsigned long)info.batLevel, info.bleAddr ?: @"-"]];
    } else {
      [self log:[NSString stringWithFormat:@"response %ld: %@", (long)response.cmdResponse, data ? NSStringFromClass([data class]) : @"nil"]];
    }
    if ([data isKindOfClass:[ZRHWOption class]]) {
      self.lastOption = (ZRHWOption *)data;
      [self applyAutoMeasure:self.lastOption];  // waits for the handshake (ready) if it came during it
      return;
    }
    if (response.cmdResponse != CMD_RESPONSE_DEVICE_GET_BATTERY) return;
    if (![data isKindOfClass:[ZRDeviceInfo class]]) { [self answerBattery:nil]; return; }
    // 0 and anything over 100 (0xFF) mean "not known", not a level (B9, 29 Nov 2026: 0).
    NSInteger level = (NSInteger)((ZRDeviceInfo *)data).batLevel;
    if (level <= 0 || level > 100) { [self answerBattery:nil]; return; }
    [self answerBattery:@{ @"level": @(level), @"charging": @NO }];
  });
}

#pragma mark - Record (today's stored minutes)

- (void)syncDay:(void (^)(NSDictionary *))completion {
  onMain(^{
    if (!self.solstice || self.pendingSync) {
      [self log:[NSString stringWithFormat:@"syncDay skipped (solstice=%@, busy=%d)", self.solstice ? @"yes" : @"nil", self.pendingSync != nil]];
      completion(@{});
      return;
    }
    [self log:@"syncDay: getDataStoreDate"];
    self.pendingSync = completion;
    [self.syncQueue removeAllObjects];
    [self.syncRecords removeAllObjects];
    self.healthCount = 0;
    self.syncAwaitingIndex = YES;
    NSInteger token = ++self.syncToken;
    [self.solstice getDataStoreDate];
    // Never hang on a band that stops answering mid-read.
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(120 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
      if (self.syncToken != token) return;
      [self log:@"syncDay: 120 s timeout"];
      [self finishSync];
    });
  });
}

- (void)updateNormalHealthDataInfo:(ZRDataInfo *)zrDInfo {
  onMain(^{
    NSMutableArray *days = [NSMutableArray array];
    for (DDInfo *d in zrDInfo.ddInfos) [days addObject:[NSString stringWithFormat:@"%@[%ld-%ld]", stamp(d.date), (long)d.seqStart, (long)d.seqEnd]];
    [self log:[NSString stringWithFormat:@"index type 0x%lx: %lu day(s) %@", (unsigned long)zrDInfo.dataType, (unsigned long)zrDInfo.ddInfos.count, [days componentsJoinedByString:@" "]]];
    // The health index: 0x61 in the SDK's naming; protobuf bands call it 0x80 (IWOWN's guide).
    if (!self.pendingSync || !self.syncAwaitingIndex || (zrDInfo.dataType != 0x61 && zrDInfo.dataType != 0x80)) return;
    self.syncAwaitingIndex = NO;
    NSCalendar *cal = [NSCalendar calendarWithIdentifier:NSCalendarIdentifierGregorian];
    for (DDInfo *d in zrDInfo.ddInfos) {
      // Yesterday too: everything the band kept while the app was closed is saved (1 Dec 2026).
      if (d.date && ([cal isDateInToday:d.date] || [cal isDateInYesterday:d.date])) [self.syncQueue addObject:d];
    }
    // Today first: it matters most, and a slow yesterday must never keep today out (1 Dec 2026).
    [self.syncQueue sortUsingComparator:^NSComparisonResult(DDInfo *a, DDInfo *b) { return [b.date compare:a.date]; }];
    [self log:[NSString stringWithFormat:@"syncing %lu day(s), today first", (unsigned long)self.syncQueue.count]];
    [self syncNext];
  });
}

- (void)syncNext {
  if (!self.pendingSync) return;
  NSInteger day = ++self.dayToken;
  if (self.syncQueue.count == 0) { [self finishSync]; return; }
  DDInfo *d = self.syncQueue.firstObject;
  [self.syncQueue removeObjectAtIndex:0];
  [self log:[NSString stringWithFormat:@"startSpecialData 0x80 %@ [%ld-%ld]", stamp(d.date), (long)d.seqStart, (long)d.seqEnd]];
  [self.solstice startSpecialData:SD_TYPE_DATA_NORMAL withDate:d.date startSeq:d.seqStart endSeq:d.seqEnd];
  // A day that never says it is finished moves on after 40 s.
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(40 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    if (self.dayToken != day || !self.pendingSync) return;
    [self log:@"day: 40 s without an end, next"];
    [self syncNext];
  });
}

/// The day being read has ended (its end state, or progress 100): read the next one, once.
- (void)dayDone {
  NSInteger day = self.dayToken;
  // A moment for the last records of the day to arrive.
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.8 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    if (self.dayToken != day || !self.pendingSync || self.syncAwaitingIndex) return;
    [self syncNext];
  });
}

- (void)updateNormalHealthData:(ZRHealthData *)zrhData {
  onMain(^{
    self.healthCount += 1;
    if (self.healthCount <= 3 || self.healthCount % 50 == 0) {
      NSString *detail = @"";
      if ([zrhData isKindOfClass:[ZRData61Model class]]) {
        ZRData61Model *r = (ZRData61Model *)zrhData;
        detail = [NSString stringWithFormat:@" step=%ld hr=%ld bp=%ld/%ld spo2=%ld t=%.1f/%.1f",
                  (long)r.step, (long)r.avg_bpm, (long)r.sbp, (long)r.dbp, (long)r.avgOxy, r.est_t, r.axillary_t];
      }
      [self log:[NSString stringWithFormat:@"data #%ld type 0x%x %@ %@ %d/%d%@", (long)self.healthCount, (unsigned)zrhData.hdInfo.hdType,
                 NSStringFromClass([zrhData class]), stamp(zrhData.recordDate), zrhData.hdInfo.number, zrhData.hdInfo.total, detail]];
    }
    if (!self.pendingSync || zrhData.hdInfo.hdType != HDTypeHealthMinute) return;
    if ([zrhData isKindOfClass:[ZRData61Model class]]) [self.syncRecords addObject:(ZRData61Model *)zrhData];
  });
}

- (void)syscDataFinishedStateChange:(KSyscDataState)ksdState {
  onMain(^{
    [self log:[NSString stringWithFormat:@"sync state 0x%lx", (long)ksdState]];
    if (!self.pendingSync || self.syncAwaitingIndex) return;
    if (ksdState == KSyscDataState61End || ksdState == KSyscDataStateIsFinished) [self dayDone];
  });
}

- (void)responseOfGetDataTimeOutWithDataType:(NSInteger)type {
  onMain(^{ [self log:[NSString stringWithFormat:@"data timeout, type 0x%lx", (long)type]]; });
}

- (void)updateDataProgress:(NSInteger)progress {
  onMain(^{
    if (progress % 25 == 0) [self log:[NSString stringWithFormat:@"progress %ld", (long)progress]];
    // The B9 ends a day with progress 100 and no end state (1 Dec 2026 log): that is the end too.
    if (progress >= 100 && self.pendingSync && !self.syncAwaitingIndex) [self dayDone];
  });
}

static NSString *isoOf(NSDate *d) {
  static NSISO8601DateFormatter *f;
  static dispatch_once_t once;
  dispatch_once(&once, ^{ f = [[NSISO8601DateFormatter alloc] init]; });
  return [f stringFromDate:d];
}

- (void)finishSync {
  void (^cb)(NSDictionary *) = self.pendingSync;
  if (!cb) return;
  self.pendingSync = nil;
  self.syncToken += 1;
  self.dayToken += 1;
  [self.syncQueue removeAllObjects];

  NSCalendar *cal = [NSCalendar calendarWithIdentifier:NSCalendarIdentifierGregorian];
  NSArray<ZRData61Model *> *today = [[self.syncRecords filteredArrayUsingPredicate:
    [NSPredicate predicateWithBlock:^BOOL(ZRData61Model *r, NSDictionary *bindings) {
      return r.recordDate && [cal isDateInToday:r.recordDate];
    }]] sortedArrayUsingComparator:^NSComparisonResult(ZRData61Model *a, ZRData61Model *b) {
      return [a.recordDate compare:b.recordDate];
    }];
  NSUInteger all = self.syncRecords.count;
  // Every stored minute with a vital, yesterday and today: the app saves what isn't saved yet.
  NSMutableArray *history = [NSMutableArray array];
  for (ZRData61Model *r in self.syncRecords) {
    if (!r.recordDate || !([cal isDateInToday:r.recordDate] || [cal isDateInYesterday:r.recordDate])) continue;
    NSMutableDictionary *h = [NSMutableDictionary dictionaryWithObject:isoOf(r.recordDate) forKey:@"at"];
    if (r.avg_bpm > 0) h[@"heartRate"] = @(r.avg_bpm);
    if (r.sbp > 0 && r.dbp > 0) { h[@"systolic"] = @(MAX(r.sbp, r.dbp)); h[@"diastolic"] = @(MIN(r.sbp, r.dbp)); }
    if (r.avgOxy > 0) h[@"spo2"] = @(r.avgOxy);
    float temp = r.est_t > 0 ? r.est_t : r.axillary_t;
    if (temp > 0) h[@"temperature"] = @(temp);
    if (h.count > 1) [history addObject:h];
  }
  [self.syncRecords removeAllObjects];

  NSMutableDictionary *out = [NSMutableDictionary dictionary];
  NSInteger steps = 0;
  double meters = 0, kcal = 0;
  for (ZRData61Model *r in today) {
    if (r.step > 0) steps += r.step;
    if (r.distance > 0) meters += r.distance;
    if (r.calorie > 0) kcal += r.calorie;
  }
  if (steps > 0) {
    out[@"steps"] = @(steps);
    out[@"distanceKm"] = @(meters / 1000.0);
    out[@"calories"] = @(kcal);
  }
  // The newest value of each vital, with the minute it was measured.
  for (ZRData61Model *r in [today reverseObjectEnumerator]) {
    if (!out[@"lastHeartRate"] && r.avg_bpm > 0) {
      out[@"lastHeartRate"] = @(r.avg_bpm); out[@"lastHeartTime"] = isoOf(r.recordDate);
    }
    if (!out[@"lastSystolic"] && r.sbp > 0 && r.dbp > 0) {
      out[@"lastSystolic"] = @(MAX(r.sbp, r.dbp)); out[@"lastDiastolic"] = @(MIN(r.sbp, r.dbp));
      out[@"lastBpTime"] = isoOf(r.recordDate);
    }
    if (!out[@"lastSpo2"] && r.avgOxy > 0) {
      out[@"lastSpo2"] = @(r.avgOxy); out[@"lastSpo2Time"] = isoOf(r.recordDate);
    }
    // The band's estimate of body temperature; the skin reading (shell_t) is not body temperature.
    float t = r.est_t > 0 ? r.est_t : r.axillary_t;
    if (!out[@"lastTemperature"] && t > 0) {
      out[@"lastTemperature"] = @(t); out[@"lastTemperatureTime"] = isoOf(r.recordDate);
    }
  }
  out[@"history"] = history;
  [self log:[NSString stringWithFormat:@"syncDay done: %lu record(s), %lu today, %lu with vitals -> %@", (unsigned long)all, (unsigned long)today.count, (unsigned long)history.count,
             [[out.allKeys sortedArrayUsingSelector:@selector(compare:)] componentsJoinedByString:@","]]];
  cb(out);
}

#else  // No IWOWN SDK in this build: the B9 is switched off, everything answers "nothing".

- (void)startScan {}
- (void)stopScan {}
- (void)connect:(NSString *)mac completion:(void (^)(NSString *_Nullable))completion { completion(@"not_available"); }
- (BOOL)isConnected { return NO; }
- (NSString *)connectedName { return @""; }
- (void)startVitals {}
- (void)stopVitals {}
- (void)syncDay:(void (^)(NSDictionary *))completion { completion(@{}); }
- (void)readBattery:(void (^)(NSDictionary *_Nullable))completion { completion(nil); }
- (void)disconnect {}

#endif

@end
