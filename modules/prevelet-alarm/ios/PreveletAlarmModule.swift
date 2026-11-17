import ExpoModulesCore
import Foundation
import SwiftUI
#if canImport(AlarmKit)
import AlarmKit
#endif

/**
 * The Sleep screen's wake-up alarm (17 Nov 2026) through Apple's AlarmKit, iOS 26+:
 * a real alarm that rings on silent and in Focus and fills the lock screen, like
 * the Clock app's. Alert only, with a Stop button: no countdown or snooze, which
 * would need a Live Activity widget extension. JS (lib/sleep/alarm.ts) falls back
 * to a notification on older iPhones, where `isAvailable` is false.
 */
public class PreveletAlarmModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PreveletAlarm")

    Function("isAvailable") { () -> Bool in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { return true }
      #endif
      return false
    }

    /** "authorized", "denied" or "notDetermined" ("unavailable" below iOS 26). */
    AsyncFunction("requestAuthorization") { () async -> String in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { return await PreveletAlarms.requestAuthorization() }
      #endif
      return "unavailable"
    }

    /** Schedules one alarm at hour:minute (repeats = every day) and returns its id. */
    AsyncFunction("schedule") { (hour: Int, minute: Int, repeats: Bool, title: String, stopLabel: String) async throws -> String in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        return try await PreveletAlarms.schedule(hour: hour, minute: minute, repeats: repeats, title: title, stopLabel: stopLabel)
      }
      #endif
      throw Exception(name: "Unavailable", description: "AlarmKit needs iOS 26 or newer")
    }

    Function("cancel") { (id: String) in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { PreveletAlarms.cancel(id: id) }
      #endif
    }

    /** Ids of the alarms this app has scheduled that the system still holds. */
    Function("scheduledIds") { () -> [String] in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { return PreveletAlarms.scheduledIds() }
      #endif
      return []
    }
  }
}

#if canImport(AlarmKit)
@available(iOS 26.0, *)
struct PreveletAlarmData: AlarmMetadata {}

@available(iOS 26.0, *)
enum PreveletAlarms {
  static func requestAuthorization() async -> String {
    let manager = AlarmManager.shared
    var state = manager.authorizationState
    if state == .notDetermined {
      state = (try? await manager.requestAuthorization()) ?? .denied
    }
    switch state {
    case .authorized: return "authorized"
    case .denied: return "denied"
    default: return "notDetermined"
    }
  }

  static func schedule(hour: Int, minute: Int, repeats: Bool, title: String, stopLabel: String) async throws -> String {
    let stop = AlarmButton(
      text: LocalizedStringResource(stringLiteral: stopLabel),
      textColor: .white,
      systemImageName: "stop.circle"
    )
    let alert = AlarmPresentation.Alert(title: LocalizedStringResource(stringLiteral: title), stopButton: stop)
    // Prevelet periwinkle (theme brand.tintText, #5A61AC).
    let tint = Color(red: 90.0 / 255.0, green: 97.0 / 255.0, blue: 172.0 / 255.0)
    let attributes = AlarmAttributes<PreveletAlarmData>(
      presentation: AlarmPresentation(alert: alert),
      metadata: PreveletAlarmData(),
      tintColor: tint
    )
    let everyDay: [Locale.Weekday] = [.sunday, .monday, .tuesday, .wednesday, .thursday, .friday, .saturday]
    let time = Alarm.Schedule.Relative.Time(hour: hour, minute: minute)
    let schedule = Alarm.Schedule.relative(
      Alarm.Schedule.Relative(time: time, repeats: repeats ? .weekly(everyDay) : .never)
    )
    let configuration = AlarmManager.AlarmConfiguration<PreveletAlarmData>(
      countdownDuration: nil,
      schedule: schedule,
      attributes: attributes,
      stopIntent: nil,
      secondaryIntent: nil,
      sound: .default
    )
    let id = UUID()
    _ = try await AlarmManager.shared.schedule(id: id, configuration: configuration)
    return id.uuidString
  }

  static func cancel(id: String) {
    guard let uuid = UUID(uuidString: id) else { return }
    try? AlarmManager.shared.cancel(id: uuid)
  }

  static func scheduledIds() -> [String] {
    ((try? AlarmManager.shared.alarms) ?? []).map { $0.id.uuidString }
  }
}
#endif
