package expo.modules.veepooband

import android.os.Handler
import android.os.Looper
import com.inuker.bluetooth.library.Code
import com.inuker.bluetooth.library.Constants
import com.inuker.bluetooth.library.search.SearchResult
import com.inuker.bluetooth.library.search.response.SearchResponse
import com.veepoo.protocol.VPOperateManager
import com.veepoo.protocol.listener.base.IABleConnectStatusListener
import com.veepoo.protocol.listener.base.IBleWriteResponse
import com.veepoo.protocol.listener.data.IAutoMeasureSettingDataListener
import com.veepoo.protocol.listener.data.IBPDetectDataListener
import com.veepoo.protocol.listener.data.IBatteryDataListener
import com.veepoo.protocol.listener.data.IDeviceFuctionDataListener
import com.veepoo.protocol.listener.data.IHeartDataListener
import com.veepoo.protocol.listener.data.IOriginData3Listener
import com.veepoo.protocol.listener.data.IOriginDataListener
import com.veepoo.protocol.listener.data.IPwdDataListener
import com.veepoo.protocol.listener.data.ISleepDataListener
import com.veepoo.protocol.listener.data.ISocialMsgDataListener
import com.veepoo.protocol.listener.data.ISpo2hDataListener
import com.veepoo.protocol.listener.data.ISportDataListener
import com.veepoo.protocol.listener.data.ISportModelOriginListener
import com.veepoo.protocol.listener.data.ITemptureDetectDataListener
import com.veepoo.protocol.model.datas.AutoMeasureData
import com.veepoo.protocol.model.datas.BatteryData
import com.veepoo.protocol.model.datas.BpData
import com.veepoo.protocol.model.datas.DeviceFunctionPackage1
import com.veepoo.protocol.model.datas.DeviceFunctionPackage2
import com.veepoo.protocol.model.datas.DeviceFunctionPackage3
import com.veepoo.protocol.model.datas.DeviceFunctionPackage4
import com.veepoo.protocol.model.datas.DeviceFunctionPackage5
import com.veepoo.protocol.model.datas.FunctionDeviceSupportData
import com.veepoo.protocol.model.datas.FunctionSocailMsgData
import com.veepoo.protocol.model.datas.HRVOriginData
import com.veepoo.protocol.model.datas.HeartData
import com.veepoo.protocol.model.datas.OriginData
import com.veepoo.protocol.model.datas.OriginData3
import com.veepoo.protocol.model.datas.OriginHalfHourData
import com.veepoo.protocol.model.datas.PwdData
import com.veepoo.protocol.model.datas.SleepData
import com.veepoo.protocol.model.datas.Spo2hData
import com.veepoo.protocol.model.datas.Spo2hOriginData
import com.veepoo.protocol.model.datas.SportData
import com.veepoo.protocol.model.datas.SportModelGPSWatchOriginHeadData
import com.veepoo.protocol.model.datas.SportModelOriginHeadData
import com.veepoo.protocol.model.datas.SportModelOriginItemData
import com.veepoo.protocol.model.datas.TimeData
import com.veepoo.protocol.model.datas.TemptureDetectData
import com.veepoo.protocol.model.enums.EAutoMeasureType
import com.veepoo.protocol.model.enums.EBPDetectModel
import com.veepoo.protocol.model.enums.EPwdStatus
import com.veepoo.protocol.util.VpBleByteUtil
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * VeepooBandModule (Android): the VB10 band (sold as MF91 PRO) through Veepoo's Android SDK
 * (HBandSDK/Android_Ble_SDK, Apache-2.0; the .aar files are fetched by
 * scripts/ci/fetch-veepoo-android-sdk.sh and never committed).
 *
 * The same promise / event surface as the iOS module (ios/VeepooBandModule.swift), used by
 * lib/ble/veepoo/VeepooBand.ts, and the same behaviour:
 *   - connect: connectDevice, then on the notify answer confirmDevicePwd("0000"); verified = connected
 *   - live tests ONE at a time (the band runs one test at a time): heart rate 45 s, SpO2 45 s,
 *     temperature 40 s, blood pressure 58 s, re-armed every 4 minutes by this module
 *   - syncDay: the band's stored 5-minute record (readOriginData), then sleep (readSleepData), then
 *     today's steps (readSportStep). Android's SDK keeps no database, so the record is gathered
 *     from the read's callbacks.
 *   - automatic measuring switched on at connect for heart rate, BP, SpO2 and temperature, every
 *     5 minutes (raised to the band's own step), all day
 *
 * Signatures are from the SDK's own classes (vpprotocol 2.3.98.15, vpbluetooth 1.20). NOT YET RUN
 * ON A REAL BAND: Veepoo's scan filter, the record's units and the sleep date are taken from the
 * SDK's demo and must be confirmed on a VB10.
 */
class VeepooBandModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private val mgr: VPOperateManager get() = VPOperateManager.getInstance()
  private val write = IBleWriteResponse { }

  private val scanned = mutableMapOf<String, String>()
  private var connectedMac: String? = null
  private var watchDays = 3
  private var originProtocol = 3

  // Live tests: cycleId cancels the steps of a stopped cycle (as on iOS).
  private var cycleId = 0
  private var rearming = false
  private var syncing = false
  private var autoStatus: String? = null

  private val HR_MS = 45_000L
  private val SPO2_MS = 45_000L
  private val TEMP_MS = 40_000L
  private val BP_MS = 58_000L
  private val SETTLE_MS = 2_000L
  private val REARM_MS = 240_000L
  private val AUTO_MINUTES = 5

  private val rearm: Runnable = object : Runnable {
    override fun run() {
      if (!rearming) return
      if (!syncing) {
        stopTests()
        main.postDelayed({ if (rearming) startTests() }, SETTLE_MS)
      }
      main.postDelayed(this, REARM_MS)
    }
  }

  private fun later(delay: Long, id: Int, step: () -> Unit) {
    main.postDelayed({ if (cycleId == id) step() }, delay)
  }

  private fun vitals(map: Map<String, Any>) = sendEvent("onVitals", map)

  private fun startTests() {
    main.post {
      cycleId += 1
      val id = cycleId
      mgr.startDetectHeart(write, IHeartDataListener { h: HeartData ->
        if (h.data > 0) vitals(mapOf("heartRate" to h.data))
      })
      later(HR_MS, id) {
        mgr.stopDetectHeart(write)
        later(SETTLE_MS, id) {
          mgr.startDetectSPO2H(write, ISpo2hDataListener { s: Spo2hData ->
            if (s.value > 0) vitals(mapOf("spo2" to s.value))
          })
          later(SPO2_MS, id) {
            mgr.stopDetectSPO2H(write, ISpo2hDataListener { })
            later(SETTLE_MS, id) {
              mgr.startDetectTempture(write, ITemptureDetectDataListener { t: TemptureDetectData ->
                // The temperature arrives with the test's progress; the final value at 100 %.
                if (t.progress >= 100 && t.tempture > 0f) vitals(mapOf("temperature" to (t.tempture * 10).roundToInt() / 10.0))
              })
              later(TEMP_MS, id) {
                mgr.stopDetectTempture(write, ITemptureDetectDataListener { })
                later(SETTLE_MS, id) {
                  mgr.startDetectBP(write, IBPDetectDataListener { bp: BpData ->
                    val hi = bp.highPressure
                    val lo = bp.lowPressure
                    // One answer at the end of the ~55 s test (with progress, at 100 %).
                    if (hi > 0 && lo > 0 && (!bp.isHaveProgress || bp.progress >= 100)) {
                      vitals(mapOf("systolic" to max(hi, lo), "diastolic" to min(hi, lo)))
                    }
                  }, EBPDetectModel.DETECT_MODEL_PUBLIC)
                  later(BP_MS, id) { mgr.stopDetectBP(write, EBPDetectModel.DETECT_MODEL_PUBLIC) }
                }
              }
            }
          }
        }
      }
    }
  }

  private fun stopTests() {
    main.post { cycleId += 1 }
    try {
      mgr.stopDetectHeart(write)
      mgr.stopDetectSPO2H(write, ISpo2hDataListener { })
      mgr.stopDetectTempture(write, ITemptureDetectDataListener { })
      mgr.stopDetectBP(write, EBPDetectModel.DETECT_MODEL_PUBLIC)
    } catch (_: Throwable) { }
  }

  private fun stopRearm() {
    rearming = false
    main.removeCallbacks(rearm)
  }

  /** The band's own measuring, every AUTO_MINUTES (or its minimum step), all day, for four vitals. */
  private fun enableAutoMeasure() {
    autoStatus = "auto: asked"
    val wanted = setOf(EAutoMeasureType.PULSE_RATE, EAutoMeasureType.BLOOD_PRESSURE, EAutoMeasureType.BLOOD_OXYGEN, EAutoMeasureType.BODY_TEMPERATURE)
    main.postDelayed({
      mgr.readAutoMeasureSettingData(write, object : IAutoMeasureSettingDataListener {
        override fun onSettingDataChange(list: MutableList<AutoMeasureData>?) {
          val todo = (list ?: mutableListOf()).filter { it.funType in wanted }.toMutableList()
          if (todo.isEmpty()) { autoStatus = "auto: none offered"; return }
          val done = mutableListOf<String>()
          fun next() {
            if (todo.isEmpty()) { autoStatus = "auto: " + done.joinToString(", "); return }
            val d = todo.removeAt(0)
            val step = if (d.stepUnit > 0) d.stepUnit else 1
            d.measureInterval = ((AUTO_MINUTES + step - 1) / step) * step
            d.isSwitchOpen = true
            if (d.supportStartMinute != 0 || d.supportEndMinute != 0) {
              d.currentStartMinute = d.supportStartMinute
              d.currentEndMinute = d.supportEndMinute
            } else {
              d.currentStartMinute = 0
              d.currentEndMinute = 23 * 60 + 59
            }
            mgr.setAutoMeasureSettingData(write, d, object : IAutoMeasureSettingDataListener {
              override fun onSettingDataChange(l: MutableList<AutoMeasureData>?) { }
              override fun onSettingDataChangeFail() { done.add("${d.funType} failed"); main.postDelayed({ next() }, 500) }
              override fun onSettingDataChangeSuccess() { done.add("${d.funType} ${d.measureInterval}m"); main.postDelayed({ next() }, 500) }
            })
          }
          next()
        }
        override fun onSettingDataChangeFail() { autoStatus = "auto: read failed" }
        override fun onSettingDataChangeSuccess() { }
      })
    }, SETTLE_MS)
  }

  private fun day(back: Int): String {
    val c = Calendar.getInstance()
    c.add(Calendar.DAY_OF_YEAR, -back)
    return SimpleDateFormat("yyyy-MM-dd", Locale.US).format(c.time)
  }

  private fun hhmm(h: Int, m: Int) = String.format(Locale.US, "%02d:%02d", h, m)

  /**
   * One 5-minute slot of the band's record into history points (heart rate, BP, SpO2, temperature).
   * Only yesterday and today are kept, as on iOS.
   */
  private fun slot(o: OriginData, keep: Set<String>, out: MutableList<Map<String, Any>>, last: MutableMap<String, Any>) {
    val date = o.date ?: return
    if (date !in keep) return
    val t = o.getmTime() ?: return
    val time = hhmm(t.hour, t.minute)
    val today = date == day(0)
    var hr = o.rateValue.toDouble()
    if (hr <= 0 && o is OriginData3) {
      val ppg = (o.ppgs ?: IntArray(0)).filter { it > 0 }
      if (ppg.isNotEmpty()) hr = ppg.average()
    }
    if (hr > 0) {
      val v = hr.roundToInt()
      out.add(mapOf("date" to date, "time" to time, "heartRate" to v))
      if (today && (last["lastHeartTime"] as? String ?: "") <= time) { last["lastHeartRate"] = v; last["lastHeartTime"] = time }
    }
    val hi = o.highValue
    val lo = o.lowValue
    if (hi > 0 && lo > 0) {
      out.add(mapOf("date" to date, "time" to time, "systolic" to max(hi, lo), "diastolic" to min(hi, lo)))
      if (today && (last["lastBpTime"] as? String ?: "") <= time) {
        last["lastSystolic"] = max(hi, lo); last["lastDiastolic"] = min(hi, lo); last["lastBpTime"] = time
      }
    }
    if (o is OriginData3) {
      val ox = (o.oxygens ?: IntArray(0)).filter { it in 70..100 }
      if (ox.isNotEmpty()) {
        val v = ox.average().roundToInt()
        out.add(mapOf("date" to date, "time" to time, "spo2" to v))
        if (today && (last["lastSpo2Time"] as? String ?: "") <= time) { last["lastSpo2"] = v; last["lastSpo2Time"] = time }
      }
    }
    var temp = o.temperature
    if (temp > 100) temp /= 10.0  // some firmware sends tenths
    if (temp in 30.0..43.0) {
      val v = (temp * 10).roundToInt() / 10.0
      out.add(mapOf("date" to date, "time" to time, "temperature" to v))
      if (today && (last["lastTemperatureTime"] as? String ?: "") <= time) { last["lastTemperature"] = v; last["lastTemperatureTime"] = time }
    }
  }

  /** The band's TimeData as "yyyy-MM-dd HH:mm" (or with seconds), band local time; null when unset. */
  private fun stamp(t: TimeData?, seconds: Boolean = false): String? {
    if (t == null || t.year < 2020 || t.month !in 1..12 || t.day !in 1..31) return null
    return if (seconds) String.format(Locale.US, "%04d-%02d-%02d %02d:%02d:%02d", t.year, t.month, t.day, t.hour, t.minute, t.second)
    else String.format(Locale.US, "%04d-%02d-%02d %02d:%02d", t.year, t.month, t.day, t.hour, t.minute)
  }

  /** Workout sessions already read on this phone (their checksums), so each is sent once per run. */
  private val readSportCrcs = mutableSetOf<Int>()

  /** Read the record, then sleep, then today's steps, then workouts, one after another (the band answers one read at a time). */
  private fun sync(promise: Promise) {
    val today = day(0)
    val keep = setOf(today, day(1))
    val history = mutableListOf<Map<String, Any>>()
    val out = mutableMapOf<String, Any>()
    var sleep = 0
    // Last night's details (founder, 19 Dec 2026); the band's quality grade is left out on purpose.
    var deep = 0
    var light = 0
    var wakes = 0
    var fell: String? = null
    var woke: String? = null
    val workouts = mutableListOf<Map<String, Any>>()
    var finished = false
    fun finish() {
      if (finished) return
      finished = true
      syncing = false
      out["history"] = history
      out["sleepMinutes"] = sleep
      if (sleep > 0) {
        val night = mutableMapOf<String, Any>(
          "date" to today, "totalMinutes" to sleep, "deepMinutes" to deep, "lightMinutes" to light, "wakeCount" to wakes,
        )
        fell?.let { night["fellAsleep"] = it }
        woke?.let { night["wokeUp"] = it }
        out["sleepNight"] = night
      }
      if (workouts.isNotEmpty()) out["workouts"] = workouts
      autoStatus?.let { out["autoMeasure"] = it }
      promise.resolve(out)
      main.postDelayed({ if (rearming) startTests() }, SETTLE_MS)
    }
    main.postDelayed({ finish() }, 90_000)

    // Exercise sessions the person started on the band (its sport mode), the ones not read yet.
    fun sportRead() {
      var done = false
      fun next() { if (!done) { done = true; main.post { finish() } } }
      main.postDelayed({ next() }, 30_000)
      mgr.readSportModelOrigin(write, object : ISportModelOriginListener {
        override fun onReadOriginProgress(progress: Float) { }
        override fun onReadOriginProgressDetail(day: Int, date: String?, all: Int, current: Int) { }
        override fun onHeadChangeListListener(h: SportModelOriginHeadData?) {
          if (h == null || readSportCrcs.contains(h.crc)) return
          readSportCrcs.add(h.crc)
          val start = stamp(h.startTime, seconds = true) ?: return
          val from = h.startTime?.timestampSeconds ?: 0
          val to = h.stopTime?.timestampSeconds ?: 0
          val seconds = if (to > from) to - from else h.sportTime
          if (seconds <= 0) return
          val w = mutableMapOf<String, Any>(
            "start" to start, "sport" to h.sportType, "duration" to seconds,
            "steps" to h.stepCount, "distanceKm" to h.distance, "calories" to h.kcals,
          )
          stamp(h.stopTime, seconds = true)?.let { w["end"] = it }
          if (h.averRate > 0) w["avgHeartRate"] = h.averRate
          workouts.add(w)
        }
        override fun onGPSWatchSportModeHeadChange(h: SportModelGPSWatchOriginHeadData?) { }
        override fun onItemChangeListListener(items: MutableList<SportModelOriginItemData>?) { }
        override fun onReadOriginComplete() { next() }
      })
    }

    fun steps() {
      mgr.readSportStep(write, ISportDataListener { s: SportData ->
        out["steps"] = s.step
        out["distanceKm"] = s.dis
        out["calories"] = s.kcal
        main.post { sportRead() }
      })
    }

    fun sleepRead() {
      mgr.readSleepData(write, object : ISleepDataListener {
        override fun onSleepDataChange(dateKey: String?, data: SleepData?) {
          // A night is filed under the day it ended, as on iOS: today's rows are last night.
          if (data != null && (data.date ?: dateKey) == today) {
            sleep += max(0, data.allSleepTime)
            deep += max(0, data.deepSleepTime)
            light += max(0, data.lowSleepTime)
            wakes += max(0, data.wakeCount)
            stamp(data.sleepDown)?.let { if (fell == null || it < fell!!) fell = it }
            stamp(data.sleepUp)?.let { if (woke == null || it > woke!!) woke = it }
          }
        }
        override fun onSleepProgress(progress: Float) { }
        override fun onSleepProgressDetail(dateKey: String?, packages: Int) { }
        override fun onReadSleepComplete() { main.post { steps() } }
      }, watchDays)
    }

    val record = object : IOriginDataListener, IOriginData3Listener {
      override fun onOringinFiveMinuteDataChange(o: OriginData?) { if (o != null) slot(o, keep, history, out) }
      override fun onOringinHalfHourDataChange(h: OriginHalfHourData?) { }
      override fun onOriginFiveMinuteListDataChange(list: MutableList<OriginData3>?) { list?.forEach { slot(it, keep, history, out) } }
      override fun onOriginHalfHourDataChange(h: OriginHalfHourData?) { }
      override fun onOriginHRVOriginListDataChange(list: MutableList<HRVOriginData>?) { }
      override fun onOriginSpo2OriginListDataChange(list: MutableList<Spo2hOriginData>?) { }
      override fun onReadOriginProgressDetail(dayIndex: Int, date: String?, all: Int, current: Int) { }
      override fun onReadOriginProgress(progress: Float) { }
      override fun onReadOriginComplete() { main.post { sleepRead() } }
      override fun onReadTimeout(dayIndex: Int) { main.post { sleepRead() } }
    }
    mgr.readOriginData(write, record, watchDays)
  }

  override fun definition() = ModuleDefinition {
    Name("VeepooBand")

    Events("onDeviceFound", "onConnectionState", "onVitals")

    OnCreate {
      appContext.reactContext?.applicationContext?.let { ctx ->
        mgr.init(ctx)
        mgr.setAutoConnectBTBySdk(false)
      }
    }

    AsyncFunction("startScan") {
      scanned.clear()
      mgr.startScanDevice(object : SearchResponse {
        override fun onSearchStarted() { }
        override fun onDeviceFounded(r: SearchResult?) {
          val mac = r?.address ?: return
          // Veepoo's scanner reports every Bluetooth device; keep Veepoo bands only (as iOS does).
          val record = r.scanRecord
          val veepoo = try { record != null && (VpBleByteUtil.isBeyondVp(record) || VpBleByteUtil.isBeyondVpV2(record)) } catch (_: Throwable) { false }
          if (!veepoo || scanned.containsKey(mac)) return
          val name = r.name ?: ""
          scanned[mac] = name
          sendEvent("onDeviceFound", mapOf("name" to name, "mac" to mac))
        }
        override fun onSearchStopped() { }
        override fun onSearchCanceled() { }
      })
    }

    AsyncFunction("stopScan") {
      mgr.stopScanDevice()
    }

    AsyncFunction("connect") { mac: String, promise: Promise ->
      val name = scanned[mac]
      if (name == null) {
        promise.reject("no_device", "Device $mac not found in scan results; scan first.", null)
        return@AsyncFunction
      }
      mgr.stopScanDevice()
      var settled = false
      fun fail(why: String) {
        if (settled) return
        settled = true
        promise.reject("connect_failed", why, null)
      }
      mgr.registerConnectStatusListener(mac, object : IABleConnectStatusListener() {
        override fun onConnectStatusChanged(address: String?, status: Int) {
          val connected = status == Constants.STATUS_CONNECTED
          sendEvent("onConnectionState", mapOf("state" to "$status", "connected" to connected))
          if (status == Constants.STATUS_DISCONNECTED) { stopRearm(); connectedMac = null }
        }
      })
      main.postDelayed({ fail("Connection timed out.") }, 20_000)
      mgr.connectDevice(mac, name, { code, _, _ ->
        if (code != Code.REQUEST_SUCCESS) fail("Connection failed (code $code).")
      }, { state ->
        if (state != Code.REQUEST_SUCCESS) { fail("Notify failed (state $state)."); return@connectDevice }
        // The SDK's first step after the link: the band's password (default "0000"), 24-hour clock.
        mgr.confirmDevicePwd(write, object : IPwdDataListener {
          override fun onPwdDataChange(p: PwdData?) {
            val st = p?.getmStatus()
            if (st == EPwdStatus.CHECK_SUCCESS || st == EPwdStatus.CHECK_AND_TIME_SUCCESS) {
              if (settled) return
              settled = true
              connectedMac = mac
              promise.resolve(true)
              enableAutoMeasure()
            } else if (st == EPwdStatus.CHECK_FAIL) {
              fail("Password verification failed.")
            }
          }
          override fun onConnectionConfirmTimeout() { fail("Password verification timed out.") }
        }, object : IDeviceFuctionDataListener {
          override fun onFunctionSupportDataChange(f: FunctionDeviceSupportData?) {
            if (f != null) {
              if (f.wathcDay > 0) watchDays = f.wathcDay
              originProtocol = f.originProtcolVersion
            }
          }
          override fun onDeviceFunctionPackage1Report(p: DeviceFunctionPackage1?) { }
          override fun onDeviceFunctionPackage2Report(p: DeviceFunctionPackage2?) { }
          override fun onDeviceFunctionPackage3Report(p: DeviceFunctionPackage3?) { }
          override fun onDeviceFunctionPackage4Report(p: DeviceFunctionPackage4?) { }
          override fun onDeviceFunctionPackage5Report(p: DeviceFunctionPackage5?) { }
        }, object : ISocialMsgDataListener {
          override fun onSocialMsgSupportDataChange(d: FunctionSocailMsgData?) { }
          override fun onSocialMsgSupportDataChange2(d: FunctionSocailMsgData?) { }
        }, "0000", true)
      })
    }

    AsyncFunction("isConnected") {
      val mac = connectedMac ?: return@AsyncFunction false
      mgr.isDeviceConnected(mac)
    }

    AsyncFunction("startVitals") {
      startTests()
      rearming = true
      main.removeCallbacks(rearm)
      main.postDelayed(rearm, REARM_MS)
    }

    AsyncFunction("stopVitals") {
      stopRearm()
      stopTests()
    }

    AsyncFunction("syncDay") { promise: Promise ->
      if (connectedMac == null || syncing) {
        promise.resolve(mapOf<String, Any>())
        return@AsyncFunction
      }
      syncing = true
      stopTests()
      main.postDelayed({ sync(promise) }, SETTLE_MS)
    }

    AsyncFunction("readBattery") { promise: Promise ->
      if (connectedMac == null) {
        promise.resolve(null)
        return@AsyncFunction
      }
      var answered = false
      mgr.readBattery(write, IBatteryDataListener { b: BatteryData ->
        if (answered) return@IBatteryDataListener
        answered = true
        // Older firmware reports a 0-4 level instead of a percentage.
        val pct = if (b.isPercent) b.batteryPercent else min(100, b.batteryLevel * 25)
        // State: the SDK demo does not document it; charging stays false until confirmed on a band.
        promise.resolve(mapOf("level" to pct, "charging" to false))
      })
      main.postDelayed({ if (!answered) { answered = true; promise.resolve(null) } }, 10_000)
    }

    AsyncFunction("disconnect") {
      stopRearm()
      mgr.stopScanDevice()
      stopTests()
      mgr.disconnectWatch(write)
      connectedMac = null
    }
  }
}
