/**
 * H59 / QWatch Pro (Yawell / Colmi, BlueX RF03) BLE protocol codec — TypeScript.
 *
 * 1:1 port of the validated `pc-harness/protocol.py`. Pure bytes in / bytes out, no
 * Bluetooth — so it is shared by the React Native gateway (react-native-ble-plx) AND
 * unit-tested under Node. Command IDs / offsets come from the authoritative Gadgetbridge
 * `yawell` implementation and are CONFIRMED against our real H59MAX+ captures.
 */

// --- service V1 (commands) ---
export const SERVICE_UUID = "6e40fff0-b5a3-f393-e0a9-e50e24dcca9e";
export const WRITE_UUID = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";
export const NOTIFY_UUID = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";
// --- service V2 (big-data: sleep / spo2 history / temperature) ---
export const BIGDATA_SERVICE_UUID = "de5bf728-d711-4e47-af26-65e3012a5dc7";
export const BIGDATA_WRITE_UUID = "de5bf72a-d711-4e47-af26-65e3012a5dc7";
export const BIGDATA_NOTIFY_UUID = "de5bf729-d711-4e47-af26-65e3012a5dc7";

export const PACKET_LEN = 16;
export const ERROR_FLAG = 0x80;

// `as const` objects (not `enum`) so the file runs under Node's strip-only TS and
// stays tree-shakeable in React Native.
export const Command = {
  SET_DATE_TIME: 0x01,
  BATTERY: 0x03,
  POWER_OFF: 0x08,
  SYNC_HEART_RATE: 0x15, // HR history; req = uint32LE local-midnight unixtime
  REALTIME_HEART_RATE: 0x1e, // 01 start / 02 stop / 03 continue -> BPM at byte 1
  GOALS: 0x21,
  SYNC_STRESS: 0x37,
  SYNC_HRV: 0x39,
  SYNC_ACTIVITY: 0x43, // steps/cal/dist history; req = daysAgo 0f 00 5f 01
  FIND_DEVICE: 0x50,
  DATA_REQUEST: 0x69, // one-shot live test: [type][action] -> value at byte 3
  NOTIFICATION: 0x73,
  BIG_DATA: 0xbc, // on service V2
  FACTORY_RESET: 0xff,
} as const;
export type Command = (typeof Command)[keyof typeof Command];

export const DataType = {
  HEART_RATE: 1,
  BLOOD_PRESSURE: 2,
  SPO2: 3,
  ECG: 7, // not decoded by any open source — see Phase C
} as const;
export type DataType = (typeof DataType)[keyof typeof DataType];

export const BigDataType = {
  SLEEP: 0x27,
  SPO2_HISTORY: 0x2a,
  TEMPERATURE: 0x25,
} as const;
export type BigDataType = (typeof BigDataType)[keyof typeof BigDataType];

// ---------------------------------------------------------------------------
// Framing
// ---------------------------------------------------------------------------
export function checksum(packet: Uint8Array): number {
  let s = 0;
  for (let i = 0; i < PACKET_LEN - 1; i++) s += packet[i];
  return s & 0xff;
}

export function makePacket(command: number, subData?: number[] | Uint8Array): Uint8Array {
  if (subData && subData.length > PACKET_LEN - 2) {
    throw new Error(`sub_data too long: ${subData.length}`);
  }
  const p = new Uint8Array(PACKET_LEN);
  p[0] = command & 0xff;
  if (subData) p.set(subData, 1);
  p[PACKET_LEN - 1] = checksum(p);
  return p;
}

export interface Response {
  command: number;
  payload: Uint8Array; // bytes[1..14]
  checksumOk: boolean;
  isError: boolean;
  baseCommand: number;
  raw: Uint8Array;
}

export function parseResponse(data: Uint8Array): Response {
  const command = data.length ? data[0] : -1;
  if (data.length !== PACKET_LEN) {
    return {
      command,
      payload: data.length > 1 ? data.slice(1) : new Uint8Array(),
      checksumOk: false,
      isError: (command & ERROR_FLAG) !== 0,
      baseCommand: command & ~ERROR_FLAG,
      raw: data,
    };
  }
  return {
    command,
    payload: data.slice(1, PACKET_LEN - 1),
    checksumOk: data[PACKET_LEN - 1] === checksum(data),
    isError: (command & ERROR_FLAG) !== 0,
    baseCommand: command & ~ERROR_FLAG,
    raw: data,
  };
}

// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------
export const cmdBattery = () => makePacket(Command.BATTERY);
export const cmdFindDevice = () => makePacket(Command.FIND_DEVICE, [0x55, 0xaa]);
export const cmdGoals = () => makePacket(Command.GOALS);
export const cmdRealtimeHrStart = () => makePacket(Command.REALTIME_HEART_RATE, [0x01]);
export const cmdRealtimeHrContinue = () => makePacket(Command.REALTIME_HEART_RATE, [0x03]);
export const cmdRealtimeHrStop = () => makePacket(Command.REALTIME_HEART_RATE, [0x02]);
export const cmdDataRequest = (t: DataType, action = 0x01) =>
  makePacket(Command.DATA_REQUEST, [t, action]);
export const cmdSyncActivity = (daysAgo = 0) =>
  makePacket(Command.SYNC_ACTIVITY, [daysAgo & 0xff, 0x0f, 0x00, 0x5f, 0x01]);
export const cmdSyncStress = () => makePacket(Command.SYNC_STRESS);
export const cmdBigData = (sub: BigDataType) =>
  makePacket(Command.BIG_DATA, [sub, 0x01, 0x00, 0xff, 0x00, 0xff]);

// ---------------------------------------------------------------------------
// Decoders
// ---------------------------------------------------------------------------
const u16 = (p: Uint8Array, o: number) => p[o] | (p[o + 1] << 8);
const u24 = (p: Uint8Array, o: number) => p[o] | (p[o + 1] << 8) | (p[o + 2] << 16);
const lit2dec = (b: number) => (b >> 4) * 10 + (b & 0x0f);

export function decodeBattery(r: Response): { levelPct: number; charging: boolean } | null {
  if (r.baseCommand !== Command.BATTERY || r.payload.length < 2) return null;
  return { levelPct: r.payload[0], charging: Boolean(r.payload[1]) };
}

export function decodeRealtimeHr(r: Response): { bpm: number } | null {
  if (r.baseCommand !== Command.REALTIME_HEART_RATE || r.payload.length < 1) return null;
  return { bpm: r.payload[0] };
}

export function decodeDataRequest(
  r: Response,
): { type: number; error: number; value: number; rawPpg: number | null } | null {
  if (r.baseCommand !== Command.DATA_REQUEST || r.payload.length < 3) return null;
  return {
    type: r.payload[0],
    error: r.payload[1], // 1=worn wrong, 2=no data yet, 0=ok
    value: r.payload[2], // BPM or SpO2% once measured
    rawPpg: r.payload.length >= 6 ? u16(r.payload, 4) : null,
  };
}

export function decodeGoals(
  r: Response,
): { stepsGoal: number; caloriesGoal: number; distanceGoalM: number } | null {
  if (r.baseCommand !== Command.GOALS || r.payload.length < 9) return null;
  return { stepsGoal: u24(r.payload, 1), caloriesGoal: u24(r.payload, 4), distanceGoalM: u24(r.payload, 7) };
}

export interface ActivityRecord {
  marker?: "empty" | "header";
  date?: string;
  hour?: number;
  packet?: number;
  total?: number;
  calories?: number;
  steps?: number;
  distanceM?: number;
}

export function decodeActivityRecord(r: Response): ActivityRecord | null {
  const p = r.payload;
  if (r.baseCommand !== Command.SYNC_ACTIVITY || p.length < 12) return null;
  if (p[0] === 0xff) return { marker: "empty" };
  if (p[0] === 0xf0) return { marker: "header" };
  // payload[i] == overall packet byte[i+1]
  return {
    date: `20${String(lit2dec(p[0])).padStart(2, "0")}-${String(lit2dec(p[1])).padStart(2, "0")}-${String(lit2dec(p[2])).padStart(2, "0")}`,
    hour: p[3] / 4,
    packet: p[4],
    total: p[5],
    calories: u16(p, 6),
    steps: u16(p, 8),
    distanceM: u16(p, 10),
  };
}

// hex helpers (handy for tests / logging)
export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(" ");
export const fromHex = (s: string) => new Uint8Array(s.split(/\s+/).filter(Boolean).map((x) => parseInt(x, 16)));
