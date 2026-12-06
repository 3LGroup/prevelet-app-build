#import "VBAutoMeasure.h"
#import <VeepooBleSDK/VeepooBleSDK.h>

// Two ways the Veepoo SDK switches automatic measuring on (HBandSDK/iOS_Ble_SDK headers):
//  1. Newer firmware (VPPeripheralModel.autoMonitSwitchType != 0): veepooSDKReadAutoMonitSwitchInfo
//     returns one VPAutoMonitTestModel per measurement, each with on / timeInterval (minutes) /
//     start-end time; veepooSDKSetAutoMonitSwitchWithModel writes one back. Fields we don't touch
//     (haveD8 etc.) must go back as they were read, so we edit the models the band gave us.
//  2. Older firmware: the base switches VPSettingAutomaticHRTest / BPTest / TemperatureTest, and
//     veepooSDKSettingAllDayOxygenTest for SpO2 all day (falling back to the night-only switch).
// The band takes one command at a time, so every write waits for the previous answer.

static NSArray<NSNumber *> *wantedTypes(void) {
  return @[@(VPAutoMonitTestTypeHeartRate), @(VPAutoMonitTestTypeBloodPressure),
           @(VPAutoMonitTestTypeBloodOxygen), @(VPAutoMonitTestTypeBodyTemperature)];
}

static NSString *typeName(VPAutoMonitTestType t) {
  switch (t) {
    case VPAutoMonitTestTypeHeartRate: return @"HR";
    case VPAutoMonitTestTypeBloodPressure: return @"BP";
    case VPAutoMonitTestTypeBloodOxygen: return @"SpO2";
    case VPAutoMonitTestTypeBodyTemperature: return @"Temp";
    default: return [NSString stringWithFormat:@"type%lu", (unsigned long)t];
  }
}

/// Write todo[i], then the next one once the band has answered.
static void writeNext(VPPeripheralBaseManage *pm, NSArray<VPAutoMonitTestModel *> *todo, NSUInteger i,
                      NSMutableArray<NSString *> *log, void (^done)(NSString *)) {
  if (i >= todo.count) {
    done([@"auto: " stringByAppendingString:[log componentsJoinedByString:@", "]]);
    return;
  }
  VPAutoMonitTestModel *m = todo[i];
  [pm veepooSDKSetAutoMonitSwitchWithModel:m result:^(BOOL success, VPAutoMonitTestModel *saved) {
    VPAutoMonitTestModel *s = saved ?: m;
    [log addObject:[NSString stringWithFormat:@"%@ %@ %umin", typeName(m.type), success ? @"on" : @"FAILED", (unsigned)s.timeInterval]];
    dispatch_async(dispatch_get_main_queue(), ^{ writeNext(pm, todo, i + 1, log, done); });
  }];
}

@implementation VBAutoMeasure

+ (void)enableEveryMinutes:(NSInteger)minutes done:(void (^)(NSString *status))done {
  VPPeripheralBaseManage *pm = [VPBleCentralManage sharedBleManager].peripheralManage;
  VPPeripheralModel *model = [VPBleCentralManage sharedBleManager].peripheralModel;
  if (!pm || !model) { done(@"auto: not connected"); return; }

  if (model.autoMonitSwitchType != 0) {
    [pm veepooSDKReadAutoMonitSwitchInfo:^(NSArray<VPAutoMonitTestModel *> *items) {
      NSMutableArray<VPAutoMonitTestModel *> *todo = [NSMutableArray array];
      for (VPAutoMonitTestModel *m in items ?: @[]) {
        if (![wantedTypes() containsObject:@(m.type)]) continue;
        NSInteger step = m.minStepValue > 0 ? m.minStepValue : 1;
        NSInteger want = MAX(minutes, step);
        want = ((want + step - 1) / step) * step;  // a whole number of the band's steps
        m.on = YES;
        m.timeInterval = (uint16_t)want;
        if (m.supportRangeTime) {
          m.startHour = 0; m.startMinute = 0; m.endHour = 23; m.endMinute = 59;
        }
        [todo addObject:m];
      }
      if (todo.count == 0) { done(@"auto: band listed no HR/BP/SpO2/Temp"); return; }
      writeNext(pm, todo, 0, [NSMutableArray array], done);
    }];
    return;
  }

  // Older firmware: the base switches, one after another.
  NSMutableArray<NSString *> *log = [NSMutableArray array];
  [pm veepooSDKSettingBaseFunctionType:VPSettingAutomaticHRTest settingState:VPSettingFunctionOpen completeBlock:^(VPSettingFunctionCompleteState hr) {
    [log addObject:[NSString stringWithFormat:@"HR %ld", (long)hr]];
    [pm veepooSDKSettingBaseFunctionType:VPSettingAutomaticBPTest settingState:VPSettingFunctionOpen completeBlock:^(VPSettingFunctionCompleteState bp) {
      [log addObject:[NSString stringWithFormat:@"BP %ld", (long)bp]];
      void (^oxygen)(void) = ^{
        if (model.oxygenType == 0) { done([@"auto(old): " stringByAppendingString:[log componentsJoinedByString:@", "]]); return; }
        [pm veepooSDKSettingAllDayOxygenTest:VPSettingFunctionOpen result:^(VPSettingFunctionCompleteState ox) {
          [log addObject:[NSString stringWithFormat:@"SpO2 all-day %ld", (long)ox]];
          if (ox == VPFunctionCompleteOpen || ox == VPFunctionCompleteComplete) {
            done([@"auto(old): " stringByAppendingString:[log componentsJoinedByString:@", "]]);
            return;
          }
          // No all-day SpO2 on this firmware: at least the night-time automatic test.
          [pm veepooSDKSettingBaseFunctionType:VPSettingAutomaticOxygenTest settingState:VPSettingFunctionOpen completeBlock:^(VPSettingFunctionCompleteState night) {
            [log addObject:[NSString stringWithFormat:@"SpO2 night %ld", (long)night]];
            done([@"auto(old): " stringByAppendingString:[log componentsJoinedByString:@", "]]);
          }];
        }];
      };
      if (model.temperatureType == 0) { oxygen(); return; }
      [pm veepooSDKSettingBaseFunctionType:VPSettingAutomaticTemperatureTest settingState:VPSettingFunctionOpen completeBlock:^(VPSettingFunctionCompleteState t) {
        [log addObject:[NSString stringWithFormat:@"Temp %ld", (long)t]];
        oxygen();
      }];
    }];
  }];
}

@end
