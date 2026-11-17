/**
 * /band-test — a self-contained Web Bluetooth watch tester.
 *
 * Open in Chrome or Edge at http://localhost:8081/band-test, press "Connect a watch",
 * pick the watch (e.g. the MT4) in the browser chooser, and inspect it live:
 *   - full service / characteristic dump
 *   - battery %, live heart rate (H59 codec OR standard 0x180D/0x180F)
 *   - every raw notification as hex (for reverse-engineering an unknown watch)
 *
 * No login or database needed — pure client-side, so it's a clean hardware probe.
 */
import React, { useCallback, useRef, useState } from 'react'
import { View, Pressable, ScrollView, Platform } from 'react-native'
import { Text } from '../components/ui/Text'
import { Ionicons } from '@expo/vector-icons'
import { Stack } from 'expo-router'
import { Card, CardContent } from '../components/ui'
import { H59Device } from '../lib/ble/H59Device'
import { theme } from '../lib/theme'

const PRIMARY = theme.text.primary
const b16 = (x: string) => `0000${x}-0000-1000-8000-00805f9b34fb`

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

type State = 'idle' | 'connecting' | 'connected' | 'error'

export default function BandTest() {
  const available = (H59Device as any).available?.() ?? false
  const deviceRef = useRef<any>(null)
  const stopHrRef = useRef<null | (() => void)>(null)

  const [state, setState] = useState<State>('idle')
  const [name, setName] = useState<string | null>(null)
  const [mode, setMode] = useState<string>('unknown')
  const [services, setServices] = useState<any[]>([])
  const [battery, setBattery] = useState<{ levelPct: number; charging: boolean } | null>(null)
  const [bpm, setBpm] = useState<number | null>(null)
  const [hrOn, setHrOn] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [log, setLog] = useState<{ char: string; hex: string; at: number }[]>([])

  const pushLog = useCallback((p: { service: string; char: string; hex: string; at: number }) => {
    setLog((prev) => [{ char: short(p.char), hex: p.hex, at: p.at }, ...prev].slice(0, 80))
  }, [])

  const connect = useCallback(async () => {
    setError(null)
    setState('connecting')
    try {
      const device = new H59Device() as any
      deviceRef.current = device
      device.onRaw?.(pushLog)
      device.onDisconnected?.(() => { setState('idle'); setBpm(null); setHrOn(false) })
      const nm = await device.connect() // browser device chooser opens here
      setName(nm)
      setMode(device.mode ?? 'unknown')
      setServices(device.services ?? [])
      setState('connected')
      // best-effort auto reads
      device.readBattery?.().then(setBattery).catch(() => {})
      device.listenAllNotifications?.().catch(() => {})
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setState('error')
    }
  }, [pushLog])

  const readBattery = useCallback(async () => {
    try { setBattery(await deviceRef.current?.readBattery()) }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }, [])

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
    deviceRef.current = null
    setState('idle'); setBpm(null); setHrOn(false); setBattery(null); setServices([]); setName(null)
  }, [])

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Watch Test' }} />
      <ScrollView className="flex-1 bg-background dark:bg-dark-bg" contentContainerStyle={{ padding: 16, gap: 12 }}>
        <View>
          <Text className="text-2xl font-bold text-text">Watch connection test</Text>
          <Text className="text-sm text-muted-foreground dark:text-dark-ink-dim mt-1">
            {Platform.OS === 'web'
              ? 'Web Bluetooth · Chrome / Edge · open via http://localhost:8081/band-test'
              : 'Native BLE · scans for a paired band nearby'}
          </Text>
        </View>

        {!available && (
          <Card>
            <CardContent>
              <View className="flex-row items-start gap-2">
                <Ionicons name="warning" size={20} color={theme.status.orange} />
                <Text className="flex-1 text-sm text-text">
                  Web Bluetooth isn&apos;t available here. Open this page in{' '}
                  <Text className="font-semibold">Chrome or Edge</Text> on a Bluetooth-capable
                  computer, via <Text className="font-semibold">http://localhost</Text> (not a LAN IP,
                  not Safari/iOS). {Platform.OS !== 'web' ? 'This is a web-only tool.' : ''}
                </Text>
              </View>
            </CardContent>
          </Card>
        )}

        {/* Connect / status */}
        <Card>
          <CardContent>
            <Pressable
              onPress={state === 'connected' ? disconnect : connect}
              disabled={!available || state === 'connecting'}
              className={`flex-row items-center justify-center rounded-card py-4 ${
                state === 'connected' ? 'bg-muted dark:bg-dark-muted' : 'bg-primary'
              } ${!available || state === 'connecting' ? 'opacity-50' : ''}`}
            >
              <Ionicons
                name={state === 'connected' ? 'bluetooth' : 'bluetooth-outline'}
                size={20}
                color={state === 'connected' ? PRIMARY : theme.text.onTint}
                style={{ marginEnd: 8 }}
              />
              <Text className={`text-base font-semibold ${state === 'connected' ? 'text-text' : 'text-white'}`}>
                {state === 'connecting' ? 'Connecting…' : state === 'connected' ? 'Disconnect' : 'Connect a watch'}
              </Text>
            </Pressable>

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
                <Text className="text-3xl font-bold text-text mt-1">
                  {battery ? `${battery.levelPct}%` : '—'}
                </Text>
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
                  <Text className={`text-xs font-medium ${hrOn ? 'text-red-700' : 'text-primary dark:text-dark-tint'}`}>{hrOn ? 'Stop' : 'Start HR'}</Text>
                </Pressable>
              </CardContent>
            </Card>
          </View>
        )}

        {/* Service dump */}
        {services.length > 0 && (
          <Card>
            <CardContent>
              <Text className="text-base font-semibold text-text mb-2">Services ({services.length})</Text>
              {services.map((s: any) => (
                <View key={s.uuid} className="mb-3">
                  <Text className="text-sm font-medium text-text">{label(s.uuid)}</Text>
                  <Text className="text-xs text-muted-foreground dark:text-dark-ink-dim" selectable>{s.uuid}</Text>
                  {s.characteristics.map((c: any) => (
                    <View key={c.uuid} className="flex-row items-center flex-wrap gap-1 mt-1 ml-2">
                      <Text className="text-xs text-text" selectable>{short(c.uuid)}</Text>
                      {c.props.map((p: string) => (
                        <View key={p} className="px-1.5 py-0.5 rounded bg-muted dark:bg-dark-muted">
                          <Text className="text-[10px] text-muted-foreground dark:text-dark-ink-dim">{p}</Text>
                        </View>
                      ))}
                    </View>
                  ))}
                </View>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Raw notification log */}
        <Card>
          <CardContent>
            <View className="flex-row items-center justify-between mb-2">
              <Text className="text-base font-semibold text-text">Raw notifications ({log.length})</Text>
              {log.length > 0 && (
                <Pressable onPress={() => setLog([])} className="px-3 py-1 rounded-full bg-muted dark:bg-dark-muted">
                  <Text className="text-xs text-text">Clear</Text>
                </Pressable>
              )}
            </View>
            {log.length === 0 ? (
              <Text className="text-xs text-muted-foreground dark:text-dark-ink-dim">
                Connected notifications appear here. Press a button / start a measurement on the watch to make it push data.
              </Text>
            ) : (
              log.map((l, i) => (
                <Text key={i} className="text-xs text-text" style={{ fontFamily: 'SpaceMono' }} selectable>
                  {clock(l.at)} {l.char}  {l.hex}
                </Text>
              ))
            )}
          </CardContent>
        </Card>
      </ScrollView>
    </>
  )
}
