package expo.modules.preveletalarm

import android.content.ActivityNotFoundException
import android.content.Intent
import android.provider.AlarmClock
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Android side of the Sleep Planner's wake-up alarm: opens the phone's Clock app with the
 * time filled in (AlarmClock.ACTION_SET_ALARM). React Native's Linking.sendIntent can't do
 * this, because it sends every number as a Double and the Clock app reads the hour and
 * minutes as Int (getIntExtra), so it ignored them. AlarmKit (iOS) is not here:
 * isAvailable() is false, so lib/sleep/alarm.ts keeps the 'clock' path.
 */
class PreveletAlarmModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PreveletAlarm")

    Function("isAvailable") { false }
    Function("scheduledIds") { emptyList<String>() }
    Function("cancel") { _: String -> }

    AsyncFunction("openClockAlarm") { hour: Int, minute: Int, message: String, days: List<Int>? ->
      val activity = appContext.currentActivity
      val intent = Intent(AlarmClock.ACTION_SET_ALARM).apply {
        putExtra(AlarmClock.EXTRA_HOUR, hour)
        putExtra(AlarmClock.EXTRA_MINUTES, minute)
        putExtra(AlarmClock.EXTRA_MESSAGE, message)
        if (!days.isNullOrEmpty()) putIntegerArrayListExtra(AlarmClock.EXTRA_DAYS, ArrayList(days))
        if (activity == null) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      try {
        (activity ?: appContext.reactContext)?.startActivity(intent)
          ?: throw CodedException("ERR_NO_CONTEXT", "No Android context", null)
      } catch (e: ActivityNotFoundException) {
        throw CodedException("ERR_NO_CLOCK_APP", "No Clock app takes alarms on this phone", e)
      }
    }
  }
}
