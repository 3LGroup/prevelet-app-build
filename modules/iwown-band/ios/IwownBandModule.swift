import ExpoModulesCore

/**
 * IwownBandModule: the IWOWN B9 band for JS (lib/ble/iwown/IwownBand.ts), through IWBandBridge
 * (Objective-C, same pod), which drives IWOWN's iOS SDK. The same small surface as the VB10's
 * VeepooBandModule, so the band family code reads alike.
 *
 * hasSdk() is false in a build without IWOWN's SDK (it is copied in from vendor/iwown by
 * scripts/ci/fetch-iwown-ios-sdk.sh, and never published with the public build copy): the B9
 * is then switched off and every call answers "nothing".
 */
public class IwownBandModule: Module {
  private let bridge = IWBandBridge.shared()

  public func definition() -> ModuleDefinition {
    Name("IwownBand")

    Events("onDeviceFound", "onConnectionState", "onVitals")

    OnCreate {
      self.bridge.onDeviceFound = { [weak self] device in
        self?.sendEvent("onDeviceFound", device as? [String: Any] ?? [:])
      }
      self.bridge.onConnectionState = { [weak self] connected in
        self?.sendEvent("onConnectionState", ["connected": connected])
      }
      self.bridge.onVitals = { [weak self] vitals in
        self?.sendEvent("onVitals", vitals as? [String: Any] ?? [:])
      }
    }

    Function("hasSdk") { () -> Bool in
      return IWBandBridge.sdkAvailable()
    }

    // The bridge's log of SDK calls and answers (Band Test shows and shares it).
    Function("debugLog") { () -> [String] in
      return self.bridge.debugLog()
    }

    AsyncFunction("startScan") {
      self.bridge.startScan()
    }

    AsyncFunction("stopScan") {
      self.bridge.stopScan()
    }

    // Resolves with the band's own name once it is linked AND the SDK's handshake is done;
    // rejects with the bridge's reason ("not_found", "not_iwown", "connect_failed", "not_available").
    AsyncFunction("connect") { (mac: String, promise: Promise) in
      self.bridge.connect(mac) { [weak self] error in
        if let error = error {
          promise.reject(error, "B9 connect: \(error)")
        } else {
          promise.resolve(self?.bridge.connectedName() ?? "")
        }
      }
    }

    AsyncFunction("isConnected") { () -> Bool in
      return self.bridge.isConnected()
    }

    AsyncFunction("startVitals") {
      self.bridge.startVitals()
    }

    AsyncFunction("stopVitals") {
      self.bridge.stopVitals()
    }

    AsyncFunction("syncDay") { (promise: Promise) in
      self.bridge.syncDay { day in
        promise.resolve(day as? [String: Any] ?? [:])
      }
    }

    AsyncFunction("readBattery") { (promise: Promise) in
      self.bridge.readBattery { battery in
        if let b = battery as? [String: Any] {
          promise.resolve(b)
        } else {
          promise.resolve(nil)
        }
      }
    }

    AsyncFunction("disconnect") {
      self.bridge.disconnect()
    }
  }
}
