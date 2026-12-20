import ExpoModulesCore
import CoreBluetooth

// The Veepoo iOS SDK (vendored framework, fetched by scripts/ci/fetch-veepoo-ios-sdk.sh).
import VeepooBleSDK

/**
 * VeepooBandModule: Expo native module wrapping the Veepoo / HBand iOS BLE SDK for the
 * VB10 health band (the MF91 PRO in Prevelet's box: Nordic 54L15 + TI AFE4950, BLE 6.0).
 * Small promise / event surface used by lib/ble/veepoo/VeepooBand.ts.
 *
 * Calls as Veepoo's own Swift demo writes them (VeepooBleSDKDemo, HBandSDK/iOS_Ble_SDK):
 *   - Manager:  VPBleCentralManage.sharedBleManager()   (optional in Swift)
 *   - Scan:     veepooSDKStartScanDeviceAndReceiveScanningDevice { (m: VPPeripheralModel) in }
 *   - Connect:  veepooSDKConnectDevice(model) { state in }   default password "0000" sent by the SDK;
 *               success == .BleVerifyPasswordSuccess
 *   - HR / SpO2 / temperature / blood pressure: one-shot tests, ONE at a time (the band runs
 *     one test at a time), in sequence every 4 min
 *   - History:  peripheralManage.veepooSdkStartReadDeviceAllData { state, ... in .complete }
 *               then VPDataBaseOperation.veepooSDKGetStepData(withDate:andTableID:changeUserStature:)
 *               ("Step" / "Dis" / "Cal", as strings) and veepooSDKGetSleepData /
 *               veepooSDKGetAccurateSleepData(withDate:andTableID:) by the band's MAC
 *   - Battery:  veepooSDKReadDeviceBatteryAndChargeInfo { isPercent, chargeState, isLow, battery in }
 */
public class VeepooBandModule: Module {
  // Scanned peripherals cached by MAC so connect(mac) can resolve the model object.
  private var scanned: [String: VPPeripheralModel] = [:]
  // The SDK's Test*Start calls are one-shot manual tests, so the module owns the cycle:
  // every REARM_INTERVAL stop the tests, let the stop's BLE write settle, restart.
  // (Re-arming from JS proved fragile: reloads and screen locks kill JS timers.)
  private var rearmTimer: Timer?
  private let REARM_INTERVAL: TimeInterval = 240
  private let SETTLE: TimeInterval = 2
  // A sync in progress (history read). The band answers one read at a time.
  private var syncing = false
  // The band's own automatic measuring (2 Dec 2026, Wonlex: "it supports, please check SDK"): switched
  // on at every connect for heart rate, BP, SpO2 and temperature, every AUTO_MINUTES (raised to the
  // band's own minimum step), all day, so the band measures and stores them while Prevelet is
  // closed. autoStatus says what the band accepted; it travels with the sync result.
  private let AUTO_MINUTES = 5
  private var autoStatus: String?

  private func enableAutoMeasure() {
    DispatchQueue.main.asyncAfter(deadline: .now() + SETTLE) { [weak self] in
      self?.autoStatus = "auto: asked"
      VBAutoMeasure.enableEveryMinutes(self?.AUTO_MINUTES ?? 5) { status in
        DispatchQueue.main.async { self?.autoStatus = status }
      }
    }
  }

  // The band runs ONE manual test at a time: started together, the last one (temperature)
  // won and heart rate / SpO2 never arrived (first VB10 test, 25 Nov 2026). So each cycle
  // runs them one after another: heart rate, SpO2, temperature, then blood pressure (about
  // 3 min 15 s, inside the 4-minute re-arm). cycleId cancels the steps of a cycle that was stopped.
  private var cycleId = 0
  private let HR_SECONDS: TimeInterval = 45
  private let SPO2_SECONDS: TimeInterval = 45
  private let TEMP_SECONDS: TimeInterval = 40
  // The SDK: a blood pressure test takes about 50-55 s and answers once, at the end.
  private let BP_SECONDS: TimeInterval = 58

  /// Run `step` after `delay` on the main queue, unless the cycle was stopped meanwhile.
  private func later(_ delay: TimeInterval, _ id: Int, _ step: @escaping () -> Void) {
    DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
      guard let self = self, self.cycleId == id else { return }
      step()
    }
  }

  private func startTests() {
    DispatchQueue.main.async { [weak self] in
      guard let self = self else { return }
      self.cycleId += 1
      let id = self.cycleId
      let pm = VPBleCentralManage.sharedBleManager()?.peripheralManage
      pm?.veepooSDKTestHeartStart(true) { [weak self] (_, bpm) in
        if bpm > 0 { self?.sendEvent("onVitals", ["heartRate": Int(bpm)]) }
      }
      self.later(self.HR_SECONDS, id) {
        pm?.veepooSDKTestHeartStart(false, testResult: nil)
        self.later(self.SETTLE, id) {
          pm?.veepooSDKTestOxygenStart(true) { [weak self] (_, spo2) in
            if spo2 > 0 { self?.sendEvent("onVitals", ["spo2": Int(spo2)]) }
          }
          self.later(self.SPO2_SECONDS, id) {
            pm?.veepooSDKTestOxygenStart(false, testResult: nil)
            self.later(self.SETTLE, id) {
              pm?.veepooSDK_temperatureTestStart(true, result: { [weak self] (_, _, _, tempValue, _) in
                if tempValue > 0 { self?.sendEvent("onVitals", ["temperature": Double(tempValue) / 10.0]) }
              })
              self.later(self.TEMP_SECONDS, id) {
                pm?.veepooSDK_temperatureTestStart(false, result: nil)
                self.later(self.SETTLE, id) {
                  // VPTestBloodState: 4 complete, 5 the band has no blood pressure function.
                  pm?.veepooSDKTestBloodStart(true, testMode: 0) { [weak self] (state, _, high, low) in
                    if state.rawValue == 4, high > 0, low > 0 {
                      self?.sendEvent("onVitals", ["systolic": Int(max(high, low)), "diastolic": Int(min(high, low))])
                    }
                  }
                  self.later(self.BP_SECONDS, id) {
                    pm?.veepooSDKTestBloodStart(false, testMode: 0, testResult: nil)
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  private func stopTests() {
    DispatchQueue.main.async { [weak self] in
      self?.cycleId += 1  // cancels the steps still queued
    }
    let pm = VPBleCentralManage.sharedBleManager()?.peripheralManage
    pm?.veepooSDKTestHeartStart(false, testResult: nil)
    pm?.veepooSDKTestOxygenStart(false, testResult: nil)
    pm?.veepooSDK_temperatureTestStart(false, result: nil)
    pm?.veepooSDKTestBloodStart(false, testMode: 0, testResult: nil)
  }

  private func startRearmLoop() {
    DispatchQueue.main.async { [weak self] in
      guard let self = self else { return }
      self.rearmTimer?.invalidate()
      self.rearmTimer = Timer.scheduledTimer(withTimeInterval: self.REARM_INTERVAL, repeats: true) { [weak self] _ in
        guard let self = self, !self.syncing else { return }
        self.stopTests()
        DispatchQueue.main.asyncAfter(deadline: .now() + self.SETTLE) { [weak self] in
          self?.startTests()
        }
      }
    }
  }

  private func stopRearmLoop() {
    DispatchQueue.main.async { [weak self] in
      self?.rearmTimer?.invalidate()
      self?.rearmTimer = nil
    }
  }

  /// "yyyy-MM-dd" for today (0) or N days back, as the SDK database keys its days.
  private func dayString(_ daysBack: Int) -> String {
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.calendar = Calendar(identifier: .gregorian)
    f.dateFormat = "yyyy-MM-dd"
    let d = Calendar(identifier: .gregorian).date(byAdding: .day, value: -daysBack, to: Date()) ?? Date()
    return f.string(from: d)
  }

  private func number(_ v: Any?) -> Double? {
    if let n = v as? NSNumber { return n.doubleValue }
    if let s = v as? String { return Double(s.trimmingCharacters(in: .whitespaces)) }
    return nil
  }

  /// Last night from the segments the SDK filed under `date` (the day the night ended): total,
  /// deep and light minutes, times woken, and when the person fell asleep and woke up (the band's
  /// local "yyyy-MM-dd HH:mm" or "yyyy/MM/dd HH:mm"). The band's quality grade is left out on
  /// purpose (founder, 19 Dec 2026: to be discussed). Empty when the band filed nothing.
  private func sleepNight(date: String, mac: String, accurate: Bool) -> [String: Any] {
    var total = 0.0, deep = 0.0, light = 0.0, wakes = 0.0
    var hasDeep = false, hasWakes = false
    var fell: String? = nil, woke: String? = nil
    func times(_ start: Any?, _ end: Any?) {
      if let a = start as? String, !a.isEmpty, fell == nil || a < fell! { fell = a }
      if let b = end as? String, !b.isEmpty, woke == nil || b > woke! { woke = b }
    }
    if accurate {
      let rows = VPDataBaseOperation.veepooSDKGetAccurateSleepData(withDate: date, andTableID: mac) ?? []
      for m in rows {
        total += number(m.sleepDuration) ?? 0
        if let d = number(m.deepDuration) { deep += d; hasDeep = true }
        if let l = number(m.lightDuration) { light += l; hasDeep = true }
        if let w = number(m.getUpTimes) { wakes += w; hasWakes = true }
        times(m.sleepTime, m.wakeTime)
      }
    } else {
      let rows = VPDataBaseOperation.veepooSDKGetSleepData(withDate: date, andTableID: mac) ?? []
      for case let d as [AnyHashable: Any] in rows {
        total += (number(d["SLE_HOUR"]) ?? 0) * 60 + (number(d["SLE_MINUTE"]) ?? 0)
        // Deep and light come in hours here ("2.833").
        if let h = number(d["DEEP_HOUR"]) { deep += h * 60; hasDeep = true }
        if let h = number(d["LIGHT_HOUR"]) { light += h * 60; hasDeep = true }
        if let w = number(d["WakeUpTime"]) { wakes += w; hasWakes = true }
        times(d["SLEEP_TIME"], d["WAKE_TIME"])
      }
    }
    guard total > 0 else { return [:] }
    var out: [String: Any] = ["date": date, "totalMinutes": Int(total.rounded())]
    if hasDeep { out["deepMinutes"] = Int(deep.rounded()); out["lightMinutes"] = Int(light.rounded()) }
    if hasWakes { out["wakeCount"] = Int(wakes.rounded()) }
    if let f = fell { out["fellAsleep"] = f }
    if let w = woke { out["wokeUp"] = w }
    return out
  }

  /// Exercise sessions the person started on the band (its sport mode), with the CRCs already
  /// read on this phone skipped. Each: sport code, start / end ("2023-03-24 14:38:42", band time),
  /// seconds, steps, metres, kcal, average heart rate.
  private var readSportCrcs = Set<UInt16>()
  private func readWorkouts(_ pm: VPPeripheralBaseManage, done: @escaping ([[String: Any]]) -> Void) {
    var finished = false
    let finish: ([[String: Any]]) -> Void = { list in
      DispatchQueue.main.async {
        guard !finished else { return }
        finished = true
        done(list)
      }
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 30) { finish([]) }
    pm.readDeviceSportCRCArr { [weak self] success, crcs in
      guard let self = self else { finish([]); return }
      let fresh = (crcs ?? []).filter { !self.readSportCrcs.contains($0.uint16Value) }
      guard success, !fresh.isEmpty else { finish([]); return }
      pm.readDeviceSport(withCRC: fresh) { [weak self] models, _ in
        var out: [[String: Any]] = []
        for m in models ?? [] {
          self?.readSportCrcs.insert(m.crc)
          // beginTime / endTime are non-null strings in the SDK (NS_ASSUME_NONNULL).
          let begin: String = m.beginTime, end: String = m.endTime
          guard !begin.isEmpty, m.totalTime > 0 else { continue }
          var w: [String: Any] = [
            "start": begin, "sport": Int(m.type), "duration": Int(m.totalTime),
            "steps": Int(m.totalStep), "distance": Int(m.totalDis), "calories": Int(m.totalCal),
          ]
          if !end.isEmpty { w["end"] = end }
          if m.averHeart > 0 { w["avgHeartRate"] = Int(m.averHeart) }
          out.append(w)
        }
        finish(out)
      }
    }
  }

  /// "HH:MM" from the SDK's time strings ("07:05", "07:05:00" or "2026-12-02 07:05"), or nil.
  private func hhmm(_ raw: Any?) -> String? {
    guard let s = raw as? String,
          let r = s.range(of: "\\d{1,2}:\\d{2}", options: .regularExpression) else { return nil }
    let parts = s[r].split(separator: ":")
    guard parts.count == 2, let h = Int(parts[0]), let m = Int(parts[1]), h < 24, m < 60 else { return nil }
    return String(format: "%02d:%02d", h, m)
  }

  /// The SpO2 the band stored on `date` (per minute, "Time" / "OxygenValue"), one value per
  /// 5-minute slot, oldest first.
  private func storedOxygen(date: String, mac: String) -> [(time: String, value: Int)] {
    let rows = (VPDataBaseOperation.veepooSDKGetDeviceOxygenData(withDate: date, andTableID: mac) as? [[String: Any]]) ?? []
    var bySlot: [String: (time: String, value: Int)] = [:]
    for row in rows {
      guard let t = hhmm(row["Time"]), let v = number(row["OxygenValue"]), v >= 70, v <= 100 else { continue }
      let p = t.split(separator: ":")
      let slot = String(p[0]) + ":" + String(format: "%02d", (Int(p[1]) ?? 0) / 5 * 5)
      if bySlot[slot] == nil { bySlot[slot] = (t, Int(v.rounded())) }
    }
    return bySlot.values.sorted { $0.time < $1.time }
  }

  /// The body temperature the band stored on `date` (every 5 min: "hour" / "minute" / "value", °C).
  private func storedTemperature(date: String, mac: String) -> [(time: String, value: Double)] {
    let rows = (VPDataBaseOperation.veepooSDKGetDeviceTemperatureData(withDate: date, andTableID: mac) as? [[String: Any]]) ?? []
    var out: [(time: String, value: Double)] = []
    for row in rows {
      guard let h = number(row["hour"]), let m = number(row["minute"]), var v = number(row["value"]) else { continue }
      if v > 100 { v /= 10 }  // some firmware sends tenths
      guard v >= 30, v <= 43, h >= 0, h < 24, m >= 0, m < 60 else { continue }
      out.append((String(format: "%02d:%02d", Int(h), Int(m)), (v * 10).rounded() / 10))
    }
    return out.sorted { $0.time < $1.time }
  }

  /// Today's steps / distance / calories and last night's sleep, from the SDK database.
  private func dayTotals(promise: Promise, workouts: [[String: Any]] = []) {
    guard let mgr = VPBleCentralManage.sharedBleManager(), let model = mgr.peripheralModel,
          let mac = model.deviceAddress else {
      promise.resolve([String: Any]())
      return
    }
    // Accurate (precise) sleep on newer bands: sleepType other than 0 and 2.
    let accurate = model.sleepType != 0 && model.sleepType != 2
    // The SDK files a night under the day it ended, so "today" is last night. No
    // fallback to the day before: that night belongs to yesterday's row.
    let night = sleepNight(date: dayString(0), mac: mac, accurate: accurate)
    let sleep = night["totalMinutes"] as? Int ?? 0
    let stature = model.deviceStature > 0 ? model.deviceStature : 170
    VPDataBaseOperation.veepooSDKGetStepData(withDate: dayString(0), andTableID: mac, changeUserStature: stature) { [weak self] stepDict in
      var out: [String: Any] = ["sleepMinutes": sleep]
      if !night.isEmpty { out["sleepNight"] = night }
      // The band's own record ("original data", 5-minute slots keyed "HH:MM"): the latest slot
      // with a heart rate. Used when the live test gives none, and while Prevelet was closed.
      if let orig = VPDataBaseOperation.veepooSDKGetOriginalData(withDate: self?.dayString(0) ?? "", andTableID: mac) as? [String: Any] {
        for k in orig.keys.sorted().reversed() {
          guard let slot = orig[k] as? [String: Any] else { continue }
          var hr = self?.number(slot["heartValue"]) ?? 0
          if hr <= 0 {
            let ppg = ((slot["ppgs"] as? [Any]) ?? []).compactMap { self?.number($0) }.filter { $0 > 0 }
            if !ppg.isEmpty { hr = ppg.reduce(0, +) / Double(ppg.count) }
          }
          if hr > 0 {
            out["lastHeartRate"] = Int(hr.rounded())
            out["lastHeartTime"] = k
            break
          }
        }
      }
      // The band's own blood pressure record today: the latest entry ("Time" = "HH:MM").
      let blood = (VPDataBaseOperation.veepooSDKGetBloodData(withDate: self?.dayString(0) ?? "", andTableID: mac) as? [[String: Any]]) ?? []
      for row in blood.sorted(by: { ($0["Time"] as? String ?? "") > ($1["Time"] as? String ?? "") }) {
        let a = self?.number(row["systolic"]) ?? 0, b = self?.number(row["diastolic"]) ?? 0
        if a > 0, b > 0, let t = row["Time"] as? String {
          out["lastSystolic"] = Int(max(a, b)); out["lastDiastolic"] = Int(min(a, b)); out["lastBpTime"] = t
          break
        }
      }
      // Everything the band stored by itself yesterday and today (1 Dec 2026: the app saved only the
      // newest value): every 5-minute heart-rate slot and every blood pressure entry. The app saves
      // what isn't saved yet (lib/bands/history.ts); times are the band's "HH:MM" on that date.
      var history: [[String: Any]] = []
      for back in [1, 0] {
        guard let date = self?.dayString(back) else { continue }
        if let slots = VPDataBaseOperation.veepooSDKGetOriginalData(withDate: date, andTableID: mac) as? [String: Any] {
          for (time, value) in slots {
            guard let slot = value as? [String: Any] else { continue }
            var hr = self?.number(slot["heartValue"]) ?? 0
            if hr <= 0 {
              let ppg = ((slot["ppgs"] as? [Any]) ?? []).compactMap { self?.number($0) }.filter { $0 > 0 }
              if !ppg.isEmpty { hr = ppg.reduce(0, +) / Double(ppg.count) }
            }
            if hr > 0 { history.append(["date": date, "time": time, "heartRate": Int(hr.rounded())]) }
          }
        }
        let bloodRows = (VPDataBaseOperation.veepooSDKGetBloodData(withDate: date, andTableID: mac) as? [[String: Any]]) ?? []
        for row in bloodRows {
          let a = self?.number(row["systolic"]) ?? 0, b = self?.number(row["diastolic"]) ?? 0
          if a > 0, b > 0, let t = row["Time"] as? String {
            history.append(["date": date, "time": t, "systolic": Int(max(a, b)), "diastolic": Int(min(a, b))])
          }
        }
      }
      // SpO2 and temperature the band measured by itself (automatic measuring, switched on at
      // connect by VBAutoMeasure). SpO2 comes per minute; one value per 5-minute slot is kept.
      for back in [1, 0] {
        guard let self = self else { break }
        let date = self.dayString(back)
        for p in self.storedOxygen(date: date, mac: mac) {
          history.append(["date": date, "time": p.time, "spo2": p.value])
          if back == 0 { out["lastSpo2"] = p.value; out["lastSpo2Time"] = p.time }
        }
        for p in self.storedTemperature(date: date, mac: mac) {
          history.append(["date": date, "time": p.time, "temperature": p.value])
          if back == 0 { out["lastTemperature"] = p.value; out["lastTemperatureTime"] = p.time }
        }
      }
      out["history"] = history
      if !workouts.isEmpty { out["workouts"] = workouts }
      if let s = self?.autoStatus { out["autoMeasure"] = s }
      if let d = stepDict {
        if let s = self?.number(d["Step"]) { out["steps"] = Int(s) }
        if let k = self?.number(d["Dis"]) { out["distanceKm"] = k }
        if let c = self?.number(d["Cal"]) { out["calories"] = c }
      }
      promise.resolve(out)
    }
  }

  public func definition() -> ModuleDefinition {
    Name("VeepooBand")

    Events("onDeviceFound", "onConnectionState", "onVitals")

    // Every later change of the link (a drop, a reconnect by the SDK) reaches JS, so the
    // hook can reconnect. VPDeviceConnectState: 0 disconnected, 3 password verified.
    OnCreate {
      VPBleCentralManage.sharedBleManager()?.vpBleConnectStateChangeBlock = { [weak self] st in
        self?.sendEvent("onConnectionState", [
          "state": "\(st.rawValue)",
          "connected": st.rawValue != 0 && (VPBleCentralManage.sharedBleManager()?.isConnected ?? false)
        ])
        if st.rawValue == 0 { self?.stopRearmLoop() }
      }
    }

    AsyncFunction("startScan") {
      self.scanned.removeAll()
      VPBleCentralManage.sharedBleManager()?.veepooSDKStartScanDeviceAndReceiveScanningDevice { [weak self] model in
        guard let self = self, let model = model, let mac = model.deviceAddress else { return }
        self.scanned[mac] = model
        self.sendEvent("onDeviceFound", [
          "name": model.deviceName ?? "",
          "mac": mac
        ])
      }
    }

    AsyncFunction("stopScan") {
      VPBleCentralManage.sharedBleManager()?.veepooSDKStopScanDevice()
    }

    // Connect by MAC. The SDK sends the default password ("0000") on service discovery,
    // so success is signalled by .BleVerifyPasswordSuccess. A drop after that is
    // reported as onConnectionState so the app can reconnect.
    AsyncFunction("connect") { (mac: String, promise: Promise) in
      guard let model = self.scanned[mac] else {
        promise.reject("no_device", "Device \(mac) not found in scan results; scan first.")
        return
      }
      guard let mgr = VPBleCentralManage.sharedBleManager() else {
        promise.reject("no_manager", "Bluetooth manager unavailable.")
        return
      }
      mgr.veepooSDKStopScanDevice()
      var settled = false
      mgr.veepooSDKConnectDevice(model) { [weak self] state in
        self?.sendEvent("onConnectionState", ["state": "\(state.rawValue)", "connected": mgr.isConnected])
        if settled { return }
        // DeviceConnectState (VPPublicDefine.h): 0 powered off, 1 connecting, 2 connected,
        // 3 failed, 4 password verified, 5 password failed, 6 timeout, 7 confirm timeout.
        // Compared by raw value: the C names have no prefix Swift can strip.
        switch state.rawValue {
        case 4:
          settled = true
          promise.resolve(true)
          self?.enableAutoMeasure()
        case 0, 3, 5, 6, 7:
          settled = true
          promise.reject("connect_failed", "Connection/verification failed (state \(state.rawValue)).")
        default:
          break
        }
      }
    }

    AsyncFunction("isConnected") { () -> Bool in
      return VPBleCentralManage.sharedBleManager()?.isConnected ?? false
    }

    // Real-time HR + SpO2 + temperature and the native re-arm loop. 0 is forwarded too:
    // the SDK reports 0 while measuring or off-wrist, and the JS side maps 0 to "no reading".
    AsyncFunction("startVitals") {
      self.startTests()
      self.startRearmLoop()
    }

    AsyncFunction("stopVitals") {
      self.stopRearmLoop()
      self.stopTests()
    }

    // Pull the band's stored history into the SDK database, then answer with today's
    // steps (and distance / calories) and last night's sleep. The live tests pause
    // while the band is busy sending history, and resume afterwards.
    AsyncFunction("syncDay") { (promise: Promise) in
      guard let pm = VPBleCentralManage.sharedBleManager()?.peripheralManage, !self.syncing else {
        self.dayTotals(promise: promise)
        return
      }
      self.syncing = true
      self.stopTests()
      var finished = false
      let finish = { [weak self] in
        guard let self = self, !finished else { return }
        finished = true
        // Then the workouts the band kept (its sport mode), before the live tests resume.
        self.readWorkouts(pm) { [weak self] workouts in
          guard let self = self else { return }
          self.syncing = false
          self.dayTotals(promise: promise, workouts: workouts)
          DispatchQueue.main.asyncAfter(deadline: .now() + self.SETTLE) { [weak self] in
            if self?.rearmTimer != nil { self?.startTests() }
          }
        }
      }
      // The all-data read covers steps, sleep, heart rate, BP and SpO2, and temperature only when
      // temperatureType is 5; any other temperature band keeps its record in a separate read.
      let tempType = VPBleCentralManage.sharedBleManager()?.peripheralModel?.temperatureType ?? 0
      pm.veepooSdkStartReadDeviceAllData { (state, _, _, _) in
        switch state {
        case .complete, .invalid:
          if tempType != 0 && tempType != 5 {
            pm.veepooSdkStartReadDeviceTemperatureData { (tState, _, _, _) in
              switch tState {
              case .complete, .invalid: DispatchQueue.main.async { finish() }
              default: break
              }
            }
          } else {
            DispatchQueue.main.async { finish() }
          }
        default:
          break
        }
      }
      // Never hang on a band that stops answering mid-read.
      DispatchQueue.main.asyncAfter(deadline: .now() + 90) { finish() }
    }

    AsyncFunction("readBattery") { (promise: Promise) in
      guard let pm = VPBleCentralManage.sharedBleManager()?.peripheralManage else {
        promise.resolve(nil)
        return
      }
      pm.veepooSDKReadDeviceBatteryAndChargeInfo { (isPercent, chargeState, _, battery) in
        // Older firmware reports a 0-4 level instead of a percentage.
        let pct = isPercent ? Int(battery) : min(100, Int(battery) * 25)
        promise.resolve(["level": pct, "charging": chargeState == .charging || chargeState == .full])
      }
    }

    AsyncFunction("disconnect") {
      self.stopRearmLoop()
      let mgr = VPBleCentralManage.sharedBleManager()
      mgr?.veepooSDKStopScanDevice()
      self.stopTests()
      mgr?.veepooSDKDisconnectDevice()
    }
  }
}
