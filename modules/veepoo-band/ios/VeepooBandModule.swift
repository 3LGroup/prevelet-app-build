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
 *   - HR / SpO2 / temperature: one-shot tests (~60 s), re-armed here every 3 min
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
  private let REARM_INTERVAL: TimeInterval = 180
  private let SETTLE: TimeInterval = 2
  // A sync in progress (history read). The band answers one read at a time.
  private var syncing = false

  private func startTests() {
    let pm = VPBleCentralManage.sharedBleManager()?.peripheralManage
    pm?.veepooSDKTestHeartStart(true) { [weak self] (_, bpm) in
      self?.sendEvent("onVitals", ["heartRate": Int(bpm)])
    }
    pm?.veepooSDKTestOxygenStart(true) { [weak self] (_, spo2) in
      self?.sendEvent("onVitals", ["spo2": Int(spo2)])
    }
    pm?.veepooSDK_temperatureTestStart(true, result: { [weak self] (_, _, _, tempValue, _) in
      self?.sendEvent("onVitals", ["temperature": Double(tempValue) / 10.0])
    })
  }

  private func stopTests() {
    let pm = VPBleCentralManage.sharedBleManager()?.peripheralManage
    pm?.veepooSDKTestHeartStart(false, testResult: nil)
    pm?.veepooSDKTestOxygenStart(false, testResult: nil)
    pm?.veepooSDK_temperatureTestStart(false, result: nil)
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

  /// Minutes slept in the segments the SDK filed under `date` (0 when none).
  private func sleepMinutes(date: String, mac: String, accurate: Bool) -> Int {
    if accurate {
      let rows = VPDataBaseOperation.veepooSDKGetAccurateSleepData(withDate: date, andTableID: mac) ?? []
      var total = 0.0
      for m in rows { total += number(m.sleepDuration) ?? 0 }
      return Int(total.rounded())
    }
    let rows = VPDataBaseOperation.veepooSDKGetSleepData(withDate: date, andTableID: mac) ?? []
    var total = 0.0
    for case let d as [AnyHashable: Any] in rows {
      total += (number(d["SLE_HOUR"]) ?? 0) * 60 + (number(d["SLE_MINUTE"]) ?? 0)
    }
    return Int(total.rounded())
  }

  /// Today's steps / distance / calories and last night's sleep, from the SDK database.
  private func dayTotals(promise: Promise) {
    guard let mgr = VPBleCentralManage.sharedBleManager(), let model = mgr.peripheralModel,
          let mac = model.deviceAddress else {
      promise.resolve([String: Any]())
      return
    }
    // Accurate (precise) sleep on newer bands: sleepType other than 0 and 2.
    let accurate = model.sleepType != 0 && model.sleepType != 2
    // The SDK files a night under the day it ended, so "today" is last night. No
    // fallback to the day before: that night belongs to yesterday's row.
    let sleep = sleepMinutes(date: dayString(0), mac: mac, accurate: accurate)
    let stature = model.deviceStature > 0 ? model.deviceStature : 170
    VPDataBaseOperation.veepooSDKGetStepData(withDate: dayString(0), andTableID: mac, changeUserStature: stature) { [weak self] stepDict in
      var out: [String: Any] = ["sleepMinutes": sleep]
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
        self.syncing = false
        self.dayTotals(promise: promise)
        DispatchQueue.main.asyncAfter(deadline: .now() + self.SETTLE) { [weak self] in
          if self?.rearmTimer != nil { self?.startTests() }
        }
      }
      pm.veepooSdkStartReadDeviceAllData { (state, _, _, _) in
        switch state {
        case .complete, .invalid:
          DispatchQueue.main.async { finish() }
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
