/**
 * Web stub for GlucoseMeter. Metro picks this on web so react-native-ble-plx
 * is never bundled for the web build. Use the simulator (lib/glucose-simulator)
 * or manual entry on web; real meter pairing is native-only.
 */
const NOT_SUPPORTED = 'A Bluetooth glucose meter connects over Bluetooth, which is not available on web. Use the iOS/Android app, the simulator, or manual entry.'

export interface GlucoseSample {
  value_mgdl: number
}

export class GlucoseMeter {
  static async requestPermissions(): Promise<boolean> {
    return false
  }
  async connect(): Promise<string> {
    throw new Error(NOT_SUPPORTED)
  }
  streamReadings(_onReading: (s: GlucoseSample) => void): () => void {
    return () => {}
  }
  async disconnect(): Promise<void> {}
  destroy(): void {}
}
