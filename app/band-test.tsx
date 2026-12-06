/**
 * /band-test — a Bluetooth probe for bands we don't support yet (the J-Style V8 first).
 *
 * iPhone / Android (TestFlight builds included): open `vitala://band-test` (type it into
 * Safari), signed in. Scan lists every Bluetooth device nearby; tap the band to connect.
 * Web: Chrome or Edge at http://localhost/band-test (dev builds), the browser's chooser.
 *
 * Connected, it shows:
 *   - every service and characteristic (tap Read on a readable one)
 *   - battery and live heart rate where the band speaks the H59 codec or standard GATT
 *   - every raw notification as hex, and lets you send hex to a writable characteristic
 *   - Share: the whole report as text, to send to an engineer for decoding
 *
 * Diagnostics only: nothing here is saved to the database. Not linked from any screen.
 */
import React, { useCallback, useMemo, useRef, useState } from 'react'
import { View, Pressable, ScrollView, Platform, Share } from 'react-native'
import { Text, TextInput } from '../components/ui/Text'
import { Ionicons } from '@expo/vector-icons'
import { Stack } from 'expo-router'
import { Card, CardContent } from '../components/ui'
import { H59Device, type NearbyDevice } from '../lib/ble/H59Device'
import { parseHex, probeReport, writableChars, type ProbeLine, type ProbeService } from '../lib/ble/probe'
import * as V8 from '../lib/ble/jstyle/protocol'
import { IwownBand } from '../lib/ble/iwown/IwownBand'
import { VeepooBand, type VeepooDay } from '../lib/ble/veepoo/VeepooBand'

/** One-tap J-Style V8 commands (battery / version / clock proven 26 Nov 2026; the record reads and live data follow J-Style's published protocol, 1 Dec 2026). */
const V8_BUTTONS: { label: string; bytes: () => Uint8Array }[] = [
  { label: 'Battery', bytes: V8.cmdBattery },
  { label: 'Version', bytes: V8.cmdVersion },
  { label: 'Clock', bytes: V8.cmdGetTime },
  { label: 'Set clock', bytes: () => V8.cmdSetTime(new Date()) },
  { label: 'Live on', bytes: () => V8.cmdRealTime(true) },
  { label: 'Live off', bytes: () => V8.cmdRealTime(false) },
  { label: 'HR records', bytes: () => V8.cmdHistory(V8.Cmd.STATIC_HR) },
  { label: 'HRV + BP records', bytes: () => V8.cmdHistory(V8.Cmd.HRV) },
  { label: 'SpO2 records', bytes: () => V8.cmdHistory(V8.Cmd.SPO2) },
  { label: 'Temp records', bytes: () => V8.cmdHistory(V8.Cmd.TEMPERATURE) },
  { label: 'Auto-measure HR 10 min', bytes: () => V8.cmdAutoMonitor(1, 10) },
  { label: 'HR test (guess)', bytes: () => V8.packet(0x28, [0x02, 0x01, 0x1e]) },
]
import { theme } from '../lib/theme'

const PRIMARY = theme.text.primary
const b16 = (x: string) => `0000${x}-0000-1000-8000-00805f9b34fb`
const NATIVE = Platform.OS !== 'web'
const SCAN_MS = 8000

const KNOWN: Record<string, string> = {
  [b16('180d')]: 'Heart Rate (standard)',
  [b16('180f')]: 'Battery (standard)',
  [b16('180a')]: 'Device Info',
  [b16('1810')]: 'Blood Pressure (standard)',
  [b16('1809')]: 'Thermometer (standard)',
  [b16('1800')]: 'Generic Access',
  [b16('1801')]: 'Generic Attribute',
  '6e40fff0-b5a3-f393-e0a9-e50e24dcca9e': 'H59 command',
  'de5bf728-d711-4e47-af26-65e3012a5dc7': 'H59 big-data',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e': 'Nordic UART',
}
const label = (uuid: string) => KNOWN[uuid.toLowerCase()] ?? 'Vendor / unknown'
const short = (uuid: string) => (uuid.length > 8 ? `…${uuid.slice(4, 8)}` : uuid)
const clock = (t: number) => new Date(t).toISOString().slice(11, 23)
const ARROW: Record<ProbeLine['dir'], string> = { in: '←', out: '→', read: 'rd', note: '#' }

type State = 'idle' | 'scanning' | 'connecting' | 'connected' | 'error'

/**
 * The IWOWN B9 goes through IWOWN's SDK, not this screen's raw Bluetooth, so its card shows the
 * SDK's own log instead: what Home's connection to the band asked and what the band answered.
 * Sync now reads today's record on that same connection.
 */
function IwownLogCard() {
  const [lines, setLines] = useState<string[]>(() => IwownBand.debugLog())
  const [busy, setBusy] = useState(false)
  const refresh = useCallback(() => setLines(IwownBand.debugLog()), [])
  const syncNow = useCallback(async () => {
    setBusy(true)
    try { await IwownBand.syncDay() } finally { setBusy(false); setLines(IwownBand.debugLog()) }
  }, [])
  const share = useCallback(async () => {
    const message = ['IWOWN B9 log (Prevelet Band Test)', ...IwownBand.debugLog()].join('\n')
    try { await Share.share({ message }) } catch { /* cancelled */ }
  }, [])
  if (!IwownBand.available()) return null
  const shown = lines.slice(-60)
  return (
    <Card>
      <CardContent>
        <Text className="text-base font-semibold text-text mb-1">IWOWN B9 (SDK log)</Text>
        <Text className="text-sm text-muted-foreground dark:text-dark-ink-dim mb-2">
          {lines.length ? `${lines.length} lines, newest last` : 'Nothing yet: connect the B9, then open Home once.'}
        </Text>
        <View className="flex-row flex-wrap gap-2 mb-2">
          {[
            { label: 'Refresh', onPress: refresh },
            { label: busy ? 'Syncing…' : 'Sync now', onPress: syncNow },
            { label: 'Share log', onPress: share },
          ].map((b) => (
            <Pressable key={b.label} onPress={b.onPress} disabled={busy} accessibilityRole="button"
              className="px-3 py-2 rounded-full bg-primary/10">
              <Text className="text-sm text-primary dark:text-dark-tint font-semibold">{b.label}</Text>
            </Pressable>
          ))}
        </View>
        {shown.map((l, i) => (
          <Text key={i} className="text-xs text-text" style={{ fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }}>{l}</Text>
        ))}
      </CardContent>
    </Card>
  )
}

/**
 * The VB10 (Veepoo SDK): Sync now reads the band's own record on Home's connection and shows what
 * automatic measuring the band accepted at connect, and what it stored (2 Dec 2026).
 */
function VeepooCard() {
  const [day, setDay] = useState<VeepooDay | null>(null)
  const [busy, setBusy] = useState(false)
  const syncNow = useCallback(async () => {
    setBusy(true)
    try { setDay(await VeepooBand.syncDay()) } finally { setBusy(false) }
  }, [])
  if (!VeepooBand.available()) return null
  const h = day?.history ?? []
  const count = (k: 'heart_rate' | 'systolic' | 'spo2' | 'body_temperature') => h.filter((p) => p[k] != null).length
  const lines = day ? [
    day.autoMeasure ?? 'auto: no answer yet (connect the VB10, then open Home)',
    `stored, yesterday + today: HR ${count('heart_rate')}, BP ${count('systolic')}, SpO2 ${count('spo2')}, Temp ${count('body_temperature')}`,
    `latest SpO2: ${day.lastSpo2 ?? '-'} at ${day.lastSpo2Time ?? '-'}`,
    `latest temperature: ${day.lastTemperature ?? '-'} at ${day.lastTemperatureTime ?? '-'}`,
  ] : []
  return (
    <Card>
      <CardContent>
        <Text className="text-base font-semibold text-text mb-1">VB10 (automatic measuring)</Text>
        <Text className="text-sm text-muted-foreground dark:text-dark-ink-dim mb-2">
          Connect the VB10 on Home first, then Sync now.
        </Text>
        <Pressable onPress={syncNow} disabled={busy} accessibilityRole="button"
          className="self-start px-3 py-2 rounded-full bg-primary/10 mb-2">
          <Text className="text-sm text-primary dark:text-dark-tint font-semibold">{busy ? 'Syncing…' : 'Sync now'}</Text>
        </Pressable>
        {lines.map((l, i) => (
          <Text key={i} className="text-xs text-text" style={{ fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }}>{l}</Text>
        ))}
      </CardContent>
    </Card>
  )
}

export default function BandTest() {
  const available = (H59Device as any).available?.() ?? false
  const deviceRef = useRef<any>(null)
  const stopHrRef = useRef<null | (() => void)>(null)

  const [state, setState] = useState<State>('idle')
  const [name, setName] = useState<string | null>(null)
  const [bandId, setBandId] = useState<string | null>(null)
  const [mode, setMode] = useState<string>('unknown')
  const [nearby, setNearby] = useState<NearbyDevice[]>([])
  const [services, setServices] = useState<ProbeService[]>([])
  const [battery, setBattery] = useState<{ levelPct: number; charging: boolean } | null>(null)
  const [bpm, setBpm] = useState<number | null>(null)
  const [hrOn, setHrOn] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [log, setLog] = useState<ProbeLine[]>([])
  const [hex, setHex] = useState('')
  const [target, setTarget] = useState(0)
  // A busy room lists dozens of devices: filter by name, unnamed ones hidden unless asked.
  const [filter, setFilter] = useState('')
  const [showUnnamed, setShowUnnamed] = useState(false)
  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return nearby.filter((d) => (d.name ? !q || d.name.toLowerCase().includes(q) || d.id.toLowerCase().includes(q) : showUnnamed && !q))
  }, [nearby, filter, showUnnamed])

  const writable = useMemo(() => writableChars(services), [services])
  const add = useCallback((l: ProbeLine) => setLog((prev) => [l, ...prev].slice(0, 400)), [])
  const fail = useCallback((e: unknown) => setError(e instanceof Error ? e.message : String(e)), [])

  /** A fresh device object wired to the log. */
  const makeDevice = useCallback(() => {
    const device = new H59Device() as any
    deviceRef.current = device
    device.onRaw?.((p: { char: string; hex: string; at: number }) => add({ at: p.at, dir: 'in', char: p.char, hex: p.hex }))
    return device
  }, [add])

  /** After a link is up: discovery results, battery, and every notification. */
  const afterConnect = useCallback(async (device: any, nm: string, id: string | null) => {
    device.onDisconnected?.(() => { setState('idle'); setBpm(null); setHrOn(false) })
    setName(nm)
    setBandId(id)
    setMode(device.mode ?? 'unknown')
    setServices(device.services ?? [])
    setTarget(0)
    setState('connected')
    device.readBattery?.().then(setBattery).catch(() => {})
    const n = await device.listenAllNotifications?.().catch(() => 0)
    add({ at: Date.now(), dir: 'note', char: '', hex: `connected ${nm}; listening on ${n ?? 0} characteristics` })
  }, [add])

  /** Web: the browser chooser. Native: list everything nearby. */
  const start = useCallback(async () => {
    setError(null)
    if (!NATIVE) {
      setState('connecting')
      try {
        const device = makeDevice()
        const nm = await device.connect() // browser device chooser opens here
        await afterConnect(device, nm, null)
      } catch (e) { fail(e); setState('error') }
      return
    }
    setState('scanning')
    setNearby([])
    try {
      const device = deviceRef.current ?? makeDevice()
      setNearby(await device.scanNearby(SCAN_MS))
      setState('idle')
    } catch (e) { fail(e); setState('error') }
  }, [makeDevice, afterConnect, fail])

  const connectTo = useCallback(async (d: NearbyDevice) => {
    setError(null)
    setState('connecting')
    try {
      const device = deviceRef.current ?? makeDevice()
      const nm = await device.connectTo(d.id)
      await afterConnect(device, nm, d.id)
      setNearby([])
    } catch (e) { fail(e); setState('error') }
  }, [makeDevice, afterConnect, fail])

  const send = useCallback(async () => {
    const bytes = parseHex(hex)
    const w = writable[target]
    if (!bytes) { setError('Type whole bytes of hex, e.g. "AB 01 FF"'); return }
    if (!w) { setError('This band has no writable characteristic'); return }
    setError(null)
    try {
      await deviceRef.current?.writeRaw(w.service, w.char, bytes)
      add({ at: Date.now(), dir: 'out', char: w.char, hex: Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join(' ') })
    } catch (e) { fail(e) }
  }, [hex, writable, target, add, fail])

  /** A V8 quick command, always to FFF6. */
  const sendV8 = useCallback(async (bytes: Uint8Array) => {
    setError(null)
    try {
      await deviceRef.current?.writeRaw(V8.SERVICE_UUID, V8.WRITE_UUID, bytes)
      add({ at: Date.now(), dir: 'out', char: V8.WRITE_UUID, hex: V8.hex(bytes) })
    } catch (e) { fail(e) }
  }, [add, fail])
  const isV8 = !!name && name.toUpperCase().startsWith(V8.NAME_PREFIX)
    && services.some((s) => s.uuid.toLowerCase() === V8.SERVICE_UUID)

  const read = useCallback(async (service: string, char: string) => {
    try {
      const v = await deviceRef.current?.readRaw(service, char)
      add({ at: Date.now(), dir: 'read', char, hex: v || '(empty)' })
    } catch (e) { fail(e) }
  }, [add, fail])

  const share = useCallback(async () => {
    const message = probeReport({ name, id: bandId }, services, log)
    try {
      if (Platform.OS === 'web') await (navigator as any).clipboard?.writeText(message)
      else await Share.share({ message })
    } catch (e) { fail(e) }
  }, [name, bandId, services, log, fail])

  const readBattery = useCallback(async () => {
    try { setBattery(await deviceRef.current?.readBattery()) } catch (e) { fail(e) }
  }, [fail])

  const toggleHr = useCallback(() => {
    const d = deviceRef.current
    if (!d) return
    if (hrOn) { stopHrRef.current?.(); stopHrRef.current = null; setHrOn(false); return }
    stopHrRef.current = d.streamHeartRate((v: number) => setBpm(v))
    setHrOn(true)
  }, [hrOn])

  const disconnect = useCallback(async () => {
    stopHrRef.current?.(); stopHrRef.current = null
    await deviceRef.current?.disconnect?.()
    setState('idle'); setBpm(null); setHrOn(false); setBattery(null); setServices([]); setName(null); setBandId(null)
  }, [])

  const busy = state === 'scanning' || state === 'connecting'
  const mainLabel = state === 'scanning' ? 'Scanning…' : state === 'connecting' ? 'Connecting…'
    : state === 'connected' ? 'Disconnect' : NATIVE ? 'Scan for bands' : 'Connect a watch'

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Band Test' }} />
      <ScrollView className="flex-1 bg-background dark:bg-dark-bg" contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        <View>
          <Text className="text-2xl font-bold text-text">Band connection test</Text>
          <Text className="text-sm text-muted-foreground dark:text-dark-ink-dim mt-1">
            {NATIVE
              ? 'Bluetooth · scan, tap your band, then Share the report'
              : 'Web Bluetooth · Chrome / Edge · open via http://localhost/band-test'}
          </Text>
        </View>

        {NATIVE && <VeepooCard />}
        {NATIVE && <IwownLogCard />}

        {!available && (
          <Card>
            <CardContent>
              <View className="flex-row items-start gap-2">
                <Ionicons name="warning" size={20} color={theme.status.orange} />
                <Text className="flex-1 text-sm text-text">
                  {NATIVE
                    ? 'Bluetooth isn’t available in this build (Expo Go). Use the TestFlight app.'
                    : 'Web Bluetooth isn’t available here. Open this page in Chrome or Edge on a Bluetooth-capable computer, via http://localhost.'}
                </Text>
              </View>
            </CardContent>
          </Card>
        )}

        {/* Scan / connect / status */}
        <Card>
          <CardContent>
            <Pressable
              onPress={state === 'connected' ? disconnect : start}
              disabled={!available || busy}
              accessibilityRole="button"
              className={`flex-row items-center justify-center rounded-card py-4 ${
                state === 'connected' ? 'bg-muted dark:bg-dark-muted' : 'bg-primary'
              } ${!available || busy ? 'opacity-50' : ''}`}
            >
              <Ionicons
                name={state === 'connected' ? 'bluetooth' : 'bluetooth-outline'}
                size={20}
                color={state === 'connected' ? PRIMARY : theme.text.onTint}
                style={{ marginEnd: 8 }}
              />
              <Text className={`text-base font-semibold ${state === 'connected' ? 'text-text' : 'text-white'}`}>{mainLabel}</Text>
            </Pressable>

            {nearby.length > 0 && state !== 'connected' && (
              <View className="mt-3 gap-2">
                <TextInput
                  value={filter}
                  onChangeText={setFilter}
                  placeholder="Type part of the name, e.g. BIO"
                  autoCapitalize="characters"
                  autoCorrect={false}
                  className="rounded-card px-3 py-3 bg-muted dark:bg-dark-muted text-text"
                />
                <View className="flex-row items-center justify-between">
                  <Text className="text-xs text-muted-foreground dark:text-dark-ink-dim uppercase">
                    Showing {shown.length} of {nearby.length} · strongest first
                  </Text>
                  <Pressable onPress={() => setShowUnnamed((v) => !v)} className="px-3 py-1 rounded-full bg-muted dark:bg-dark-muted">
                    <Text className="text-xs text-text">{showUnnamed ? 'Hide unnamed' : 'Show unnamed'}</Text>
                  </Pressable>
                </View>
                {shown.map((d) => (
                  <Pressable key={d.id} onPress={() => connectTo(d)} accessibilityRole="button"
                    className="flex-row items-center justify-between rounded-card px-3 py-3 bg-muted dark:bg-dark-muted">
                    <View className="flex-1">
                      <Text className="text-base text-text font-medium">{d.name ?? '(no name)'}</Text>
                      <Text className="text-xs text-muted-foreground dark:text-dark-ink-dim" selectable>{d.id}</Text>
                    </View>
                    <Text className="text-sm text-muted-foreground dark:text-dark-ink-dim">{d.rssi ?? '—'} dBm</Text>
                  </Pressable>
                ))}
              </View>
            )}

            {(name || state === 'connected') && (
              <View className="flex-row items-center flex-wrap gap-2 mt-3">
                <Text className="text-sm text-text font-medium">{name ?? '—'}</Text>
                <View className="px-2 py-0.5 rounded-full bg-primary/10">
                  <Text className="text-xs text-primary dark:text-dark-tint font-semibold">{mode}</Text>
                </View>
                <View className="px-2 py-0.5 rounded-full bg-muted dark:bg-dark-muted">
                  <Text className="text-xs text-muted-foreground dark:text-dark-ink-dim">{state}</Text>
                </View>
              </View>
            )}
            {error && <Text className="text-sm text-status-high mt-2">{error}</Text>}
          </CardContent>
        </Card>

        {/* Live metrics */}
        {state === 'connected' && (
          <View className="flex-row gap-12">
            <Card className="flex-1">
              <CardContent>
                <Text className="text-xs text-muted-foreground dark:text-dark-ink-dim uppercase">Battery</Text>
                <Text className="text-3xl font-bold text-text mt-1">{battery ? `${battery.levelPct}%` : '—'}</Text>
                {battery?.charging && <Text className="text-xs text-status-normal">charging</Text>}
                <Pressable onPress={readBattery} className="mt-2 self-start px-3 py-1 rounded-full bg-muted dark:bg-dark-muted">
                  <Text className="text-xs text-text">Read</Text>
                </Pressable>
              </CardContent>
            </Card>
            <Card className="flex-1">
              <CardContent>
                <Text className="text-xs text-muted-foreground dark:text-dark-ink-dim uppercase">Heart rate</Text>
                <Text className="text-3xl font-bold text-text mt-1">{bpm ? `${bpm}` : '—'}<Text className="text-sm text-muted-foreground dark:text-dark-ink-dim"> bpm</Text></Text>
                <Pressable onPress={toggleHr} className={`mt-2 self-start px-3 py-1 rounded-full ${hrOn ? 'bg-status-high/10' : 'bg-primary/10'}`}>
                  <Text className={`text-xs font-medium ${hrOn ? 'text-status-high' : 'text-primary dark:text-dark-tint'}`}>{hrOn ? 'Stop' : 'Start HR'}</Text>
                </Pressable>
              </CardContent>
            </Card>
          </View>
        )}

        {/* J-Style V8: one tap per command */}
        {state === 'connected' && isV8 && (
          <Card>
            <CardContent>
              <Text className="text-base font-semibold text-text mb-2">J-Style V8</Text>
              <View className="flex-row flex-wrap gap-2">
                {V8_BUTTONS.map((b) => (
                  <Pressable key={b.label} onPress={() => sendV8(b.bytes())} accessibilityRole="button"
                    className="px-3 py-2 rounded-full bg-primary/10">
                    <Text className="text-sm text-primary dark:text-dark-tint font-semibold">{b.label}</Text>
                  </Pressable>
                ))}
              </View>
            </CardContent>
          </Card>
        )}

        {/* Send hex */}
        {state === 'connected' && writable.length > 0 && (
          <Card>
            <CardContent>
              <Text className="text-base font-semibold text-text mb-2">Send a command</Text>
              <View className="flex-row flex-wrap gap-2 mb-2">
                {writable.map((w, i) => (
                  <Pressable key={`${w.service}/${w.char}`} onPress={() => setTarget(i)}
                    className={`px-2 py-1 rounded-full ${i === target ? 'bg-primary/10' : 'bg-muted dark:bg-dark-muted'}`}>
                    <Text className={`text-xs ${i === target ? 'text-primary dark:text-dark-tint font-semibold' : 'text-text'}`}>{short(w.char)}</Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                value={hex}
                onChangeText={setHex}
                placeholder="Hex bytes, e.g. 41 00 00 41"
                autoCapitalize="characters"
                autoCorrect={false}
                className="rounded-card px-3 py-3 bg-muted dark:bg-dark-muted text-text"
                style={{ fontFamily: 'SpaceMono' }}
              />
              <Pressable onPress={send} accessibilityRole="button" className="mt-2 self-start px-4 py-2 rounded-full bg-primary">
                <Text className="text-sm font-semibold text-white">Send</Text>
              </Pressable>
            </CardContent>
          </Card>
        )}

        {/* Service dump */}
        {services.length > 0 && (
          <Card>
            <CardContent>
              <Text className="text-base font-semibold text-text mb-2">Services ({services.length})</Text>
              {services.map((s) => (
                <View key={s.uuid} className="mb-3">
                  <Text className="text-sm font-medium text-text">{label(s.uuid)}</Text>
                  <Text className="text-xs text-muted-foreground dark:text-dark-ink-dim" selectable>{s.uuid}</Text>
                  {s.characteristics.map((c) => (
                    <View key={c.uuid} className="flex-row items-center flex-wrap gap-1 mt-1 ml-2">
                      <Text className="text-xs text-text" selectable>{short(c.uuid)}</Text>
                      {c.props.map((p) => (
                        <View key={p} className="px-1.5 py-0.5 rounded bg-muted dark:bg-dark-muted">
                          <Text className="text-[10px] text-muted-foreground dark:text-dark-ink-dim">{p}</Text>
                        </View>
                      ))}
                      {NATIVE && c.props.includes('read') && (
                        <Pressable onPress={() => read(s.uuid, c.uuid)} className="px-2 py-0.5 rounded-full bg-primary/10">
                          <Text className="text-[10px] text-primary dark:text-dark-tint font-semibold">Read</Text>
                        </Pressable>
                      )}
                    </View>
                  ))}
                </View>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Raw log */}
        <Card>
          <CardContent>
            <View className="flex-row items-center justify-between mb-2">
              <Text className="text-base font-semibold text-text">Log ({log.length})</Text>
              <View className="flex-row gap-2">
                {(services.length > 0 || log.length > 0) && (
                  <Pressable onPress={share} className="px-3 py-1 rounded-full bg-primary/10">
                    <Text className="text-xs text-primary dark:text-dark-tint font-semibold">{NATIVE ? 'Share' : 'Copy'}</Text>
                  </Pressable>
                )}
                {log.length > 0 && (
                  <Pressable onPress={() => setLog([])} className="px-3 py-1 rounded-full bg-muted dark:bg-dark-muted">
                    <Text className="text-xs text-text">Clear</Text>
                  </Pressable>
                )}
              </View>
            </View>
            {log.length === 0 ? (
              <Text className="text-xs text-muted-foreground dark:text-dark-ink-dim">
                Messages from the band appear here. Wear it, press its button or start a measurement to make it send data.
              </Text>
            ) : (
              log.map((l, i) => (
                <Text key={i} className="text-xs text-text" style={{ fontFamily: 'SpaceMono' }} selectable>
                  {clock(l.at)} {ARROW[l.dir]} {l.char ? short(l.char) : ''}  {l.hex}
                </Text>
              ))
            )}
          </CardContent>
        </Card>
      </ScrollView>
    </>
  )
}
