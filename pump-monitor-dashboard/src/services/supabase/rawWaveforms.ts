/**
 * RAW waveform access.
 *
 * Repo inspection: no Edge Function, no ingestion types, and no sample JSON exist
 * in this workspace. Reconstruction follows the *stated* pipeline rules
 * (chunk-index assembly, 200 Hz / 5 ms, X/Y/Z, never join non-consecutive chunks).
 *
 * JSON field names are discovered at runtime from a whitelist of keys used in the
 * physical-pipeline description (chunks, sequence, x/y/z). Unrecognized objects
 * do not invent samples — they return parseNotes + discoveredKeys.
 */
import { supabase } from "../../lib/supabaseClient";
import { applyTenantFilter } from "../../lib/tenant";
import { longestContiguousNumericRun, normalizeRecordQuality } from "../../lib/telemetryStatus";
import { reconstructWaveform, type WaveformReconstruction } from "../../utils/signalProcessing";
import type {
  RawSample,
  RawWaveform,
  RecordQuality,
  SignalWindowMeta,
} from "../../types/telemetry";

const RAW_BUCKET = "raw-waveforms";

const WINDOW_COLUMNS =
  "id,tenant_id,pump_id,module_id,module_ref,sequence_no,captured_at,sample_rate_hz," +
  "sample_count,burst_ms,raw_file_path,record_quality,received_chunks,expected_chunks," +
  "longest_contiguous_chunks,sensor_status";

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function str(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s.length ? s : null;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  return null;
}

function pickNum(obj: Record<string, unknown>, keys: string[]): number | null {
  for (const k of keys) {
    if (k in obj) {
      const n = num(obj[k]);
      if (n != null) return n;
    }
  }
  return null;
}

function numberArray(v: unknown): number[] | null {
  if (!Array.isArray(v) || v.length === 0) return null;
  if (!v.every((x) => x == null || typeof x === "number" || typeof x === "string")) return null;
  return v.map((x) => (x == null ? NaN : Number(x)));
}

export function mapSignalWindowRow(row: Record<string, unknown>): SignalWindowMeta {
  return {
    id: String(row.id ?? ""),
    tenantId: str(row.tenant_id),
    pumpId: str(row.pump_id),
    moduleId: str(row.module_id),
    moduleRef: str(row.module_ref),
    sequenceNo: num(row.sequence_no) ?? num(row.sequence),
    capturedAt: str(row.captured_at) ?? str(row.created_at),
    sampleRateHz: num(row.sample_rate_hz) ?? num(row.fs),
    sampleCount: num(row.sample_count) ?? num(row.n_samples),
    burstMs: num(row.burst_ms),
    rawFilePath: str(row.raw_file_path) ?? str(row.file_path) ?? str(row.storage_path),
    recordQuality: normalizeRecordQuality(
      str(row.record_quality) ?? str(row.quality)
    ),
    receivedChunks: num(row.received_chunks) ?? num(row.chunks_received),
    expectedChunks: num(row.expected_chunks) ?? num(row.chunks_expected),
    longestContiguousChunks:
      num(row.longest_contiguous_chunks) ?? num(row.longest_run_chunks),
    rawPayloadJson: row.raw_payload_json ?? row.payload ?? row.raw_json,
    sensorStatus: num(row.sensor_status),
  };
}

export function isUsableRawQuality(q: RecordQuality): boolean {
  return q === "FULL";
}

export function pickDefaultWindow(windows: SignalWindowMeta[]): SignalWindowMeta | null {
  const usable = windows.filter((w) => isUsableRawQuality(w.recordQuality));
  return usable[0] ?? null;
}

function normalizeStoragePath(raw: string): string {
  return raw
    .replace(/^raw-waveforms\//i, "")
    .replace(/^\/+/, "");
}

async function selectWindows(scope: { pumpId?: string | null; moduleId?: string | null }) {
  if (!supabase) throw new Error("Supabase is not configured.");
  const client = supabase;
  const run = async (columns: string) => {
    let q = applyTenantFilter(client.from("signal_windows").select(columns));
    if (scope.pumpId) q = q.eq("pump_id", scope.pumpId);
    else if (scope.moduleId) q = q.eq("module_id", scope.moduleId);
    return q.order("captured_at", { ascending: false }).limit(40);
  };
  const first = await run(WINDOW_COLUMNS);
  if (first.error) {
    const fallback = await run("*");
    return fallback;
  }
  return first;
}

async function mergeQuality(windows: SignalWindowMeta[]): Promise<SignalWindowMeta[]> {
  if (!supabase || windows.length === 0) return windows;
  const seqs = windows.map((w) => w.sequenceNo).filter((n): n is number => n != null);
  const ids = windows.map((w) => w.id).filter(Boolean);
  const q = applyTenantFilter(supabase.from("signal_quality").select("*"));
  let res = ids.length
    ? await q.in("window_id", ids)
    : seqs.length
      ? await applyTenantFilter(supabase.from("signal_quality").select("*")).in("sequence_no", seqs)
      : { data: null, error: { message: "skip" } };
  if (res.error) {
    const q2 = applyTenantFilter(supabase.from("signal_quality").select("*"));
    res = seqs.length ? await q2.in("sequence_no", seqs) : res;
  }
  if (res.error || !res.data) return windows;
  const extra = (res.data as Record<string, unknown>[]) ?? [];
  return windows.map((w) => {
    const hit = extra.find((r) => {
      const wid = str(r.window_id) ?? str(r.signal_window_id) ?? str(r.id);
      const seq = num(r.sequence_no) ?? num(r.sequence);
      return (wid && wid === w.id) || (seq != null && seq === w.sequenceNo);
    });
    if (!hit) return w;
    return {
      ...w,
      recordQuality:
        w.recordQuality === "UNKNOWN"
          ? normalizeRecordQuality(str(hit.record_quality) ?? str(hit.quality))
          : w.recordQuality,
      receivedChunks: w.receivedChunks ?? num(hit.received_chunks),
      expectedChunks: w.expectedChunks ?? num(hit.expected_chunks),
      longestContiguousChunks:
        w.longestContiguousChunks ?? num(hit.longest_contiguous_chunks),
    };
  });
}

export async function listSignalWindows(scope: {
  pumpId?: string | null;
  moduleId?: string | null;
}): Promise<{ data: SignalWindowMeta[]; error: string | null }> {
  if (!scope.pumpId && !scope.moduleId) return { data: [], error: null };
  try {
    const { data, error } = await selectWindows(scope);
    if (error) return { data: [], error: error.message };
    const mapped = ((data ?? []) as unknown as Record<string, unknown>[]).map(mapSignalWindowRow);
    const merged = await mergeQuality(mapped);
    return { data: merged, error: null };
  } catch (e) {
    return { data: [], error: e instanceof Error ? e.message : "Failed to list RAW captures." };
  }
}

function xyzFromObject(obj: Record<string, unknown>): { x: number[]; y: number[]; z: number[] } | null {
  const x =
    numberArray(obj.x) ??
    numberArray(obj.X) ??
    numberArray(obj.ax) ??
    numberArray(obj.ax_g);
  const y =
    numberArray(obj.y) ??
    numberArray(obj.Y) ??
    numberArray(obj.ay) ??
    numberArray(obj.ay_g);
  const z =
    numberArray(obj.z) ??
    numberArray(obj.Z) ??
    numberArray(obj.az) ??
    numberArray(obj.az_g);
  if (!x || !y || !z) return null;
  const n = Math.min(x.length, y.length, z.length);
  if (n === 0) return null;
  return { x: x.slice(0, n), y: y.slice(0, n), z: z.slice(0, n) };
}

function chunkIndexOf(obj: Record<string, unknown>): number | null {
  return pickNum(obj, ["chunk_index", "index", "i", "chunk", "seq_chunk"]);
}

function samplesFromChunk(obj: Record<string, unknown>): { x: number[]; y: number[]; z: number[] } | null {
  const direct = xyzFromObject(obj);
  if (direct) return direct;
  const nested =
    asRecord(obj.samples) ??
    asRecord(obj.data) ??
    asRecord(obj.axes);
  if (nested) return xyzFromObject(nested);
  return null;
}

function buildSamples(
  x: Array<number | null>,
  y: Array<number | null>,
  z: Array<number | null>,
  fs: number
): RawSample[] {
  const n = Math.max(x.length, y.length, z.length);
  const dt = fs > 0 ? 1000 / fs : 5;
  const out: RawSample[] = [];
  for (let i = 0; i < n; i++) {
    const xv = x[i];
    const yv = y[i];
    const zv = z[i];
    out.push({
      sampleIndex: i,
      timeMs: i * dt,
      x: xv != null && Number.isFinite(xv) ? xv : null,
      y: yv != null && Number.isFinite(yv) ? yv : null,
      z: zv != null && Number.isFinite(zv) ? zv : null,
    });
  }
  return out;
}

/**
 * Reconstruct by explicit chunk indexes. Missing indexes become null samples
 * (gap), never a concatenated continuous waveform.
 */
export function reconstructFromChunks(
  chunks: Array<{ index: number; x: number[]; y: number[]; z: number[] }>,
  expectedChunks: number,
  fs: number
): { x: Array<number | null>; y: Array<number | null>; z: Array<number | null>; notes: string[] } {
  const notes: string[] = [];
  const byIndex = new Map<number, { x: number[]; y: number[]; z: number[] }>();
  for (const c of chunks) byIndex.set(c.index, c);
  const present = [...byIndex.values()];
  const perChunk =
    present[0] != null
      ? Math.max(present[0].x.length, present[0].y.length, present[0].z.length)
      : 0;
  if (perChunk <= 0) {
    return { x: [], y: [], z: [], notes: ["Chunks present but empty."] };
  }
  const expected = expectedChunks > 0 ? expectedChunks : Math.max(0, ...byIndex.keys()) + 1;
  const x: Array<number | null> = [];
  const y: Array<number | null> = [];
  const z: Array<number | null> = [];
  for (let i = 0; i < expected; i++) {
    const c = byIndex.get(i);
    if (!c) {
      notes.push(`Missing chunk index ${i}`);
      for (let s = 0; s < perChunk; s++) {
        x.push(null);
        y.push(null);
        z.push(null);
      }
      continue;
    }
    for (let s = 0; s < perChunk; s++) {
      const xv = c.x[s];
      const yv = c.y[s];
      const zv = c.z[s];
      x.push(xv != null && Number.isFinite(xv) ? xv : null);
      y.push(yv != null && Number.isFinite(yv) ? yv : null);
      z.push(zv != null && Number.isFinite(zv) ? zv : null);
    }
  }
  void fs;
  return { x, y, z, notes };
}

export function parseRawJson(
  json: unknown,
  meta: SignalWindowMeta
): RawWaveform {
  const notes: string[] = [];
  const root = asRecord(json);
  const discoveredKeys = root ? Object.keys(root) : [];
  const fs =
    meta.sampleRateHz && meta.sampleRateHz > 0
      ? meta.sampleRateHz
      : pickNum(root ?? {}, ["sample_rate_hz", "sample_rate", "fs", "Fs"]) ?? 200;

  const quality = meta.recordQuality;
  const expectedChunks = meta.expectedChunks ?? 12;

  const empty = (extra: string[]): RawWaveform => ({
    sequence: meta.sequenceNo,
    sampleRateHz: fs,
    nominalSampleCount: meta.sampleCount,
    capturedAt: meta.capturedAt,
    recordQuality: quality,
    receivedChunks: meta.receivedChunks,
    expectedChunks: meta.expectedChunks,
    longestContiguousChunks: meta.longestContiguousChunks,
    samples: [],
    parseNotes: [...notes, ...extra],
    discoveredKeys,
  });

  if (!root) {
    return empty(["RAW JSON is not an object. Contract not in repo; parse aborted."]);
  }

  const payload =
    asRecord(root.payload) ??
    asRecord(root.raw) ??
    asRecord(root.waveform) ??
    root;

  const chunkArr =
    (Array.isArray(payload.chunks) ? payload.chunks : null) ??
    (Array.isArray(payload.chunk) ? payload.chunk : null) ??
    (Array.isArray(root.chunks) ? root.chunks : null);

  if (chunkArr && chunkArr.length > 0) {
    const parsed: Array<{ index: number; x: number[]; y: number[]; z: number[] }> = [];
    chunkArr.forEach((c, i) => {
      const rec = asRecord(c);
      if (!rec) return;
      const xyz = samplesFromChunk(rec);
      if (!xyz) return;
      const idx = chunkIndexOf(rec) ?? i;
      parsed.push({ index: idx, ...xyz });
    });
    if (parsed.length === 0) {
      return empty([
        "chunks[] present but no X/Y/Z arrays found on chunk objects.",
        `Keys on first chunk: ${Object.keys(asRecord(chunkArr[0]) ?? {}).join(", ") || "(none)"}`,
      ]);
    }
    const recon = reconstructFromChunks(parsed, expectedChunks, fs);
    notes.push(...recon.notes);
    const samples = buildSamples(recon.x, recon.y, recon.z, fs);
    const run = longestContiguousNumericRun(recon.x);
    const perChunk = parsed[0]?.x.length ?? 0;
    return {
      sequence: meta.sequenceNo ?? pickNum(root, ["sequence", "sequence_no"]),
      sampleRateHz: fs,
      nominalSampleCount: meta.sampleCount ?? samples.length,
      capturedAt: meta.capturedAt,
      recordQuality: quality,
      receivedChunks: meta.receivedChunks ?? parsed.length,
      expectedChunks: meta.expectedChunks ?? expectedChunks,
      longestContiguousChunks:
        meta.longestContiguousChunks ??
        (perChunk > 0 ? Math.floor(run.count / perChunk) : null),
      samples,
      parseNotes: notes,
      discoveredKeys,
    };
  }

  const flat = xyzFromObject(payload) ?? xyzFromObject(root);
  if (flat) {
    notes.push("No chunks[] — using top-level X/Y/Z arrays as a single contiguous segment.");
    const samples = buildSamples(flat.x, flat.y, flat.z, fs);
    return {
      sequence: meta.sequenceNo ?? pickNum(root, ["sequence", "sequence_no"]),
      sampleRateHz: fs,
      nominalSampleCount: meta.sampleCount ?? samples.length,
      capturedAt: meta.capturedAt,
      recordQuality: quality,
      receivedChunks: meta.receivedChunks,
      expectedChunks: meta.expectedChunks,
      longestContiguousChunks: meta.longestContiguousChunks,
      samples,
      parseNotes: notes,
      discoveredKeys,
    };
  }

  return empty([
    "RAW JSON contract is not in this repository.",
    "Could not find chunks[] with X/Y/Z or top-level x/y/z (ax/ay/az) arrays.",
    `Top-level keys: ${discoveredKeys.join(", ") || "(empty)"}`,
  ]);
}

async function loadPayload(meta: SignalWindowMeta): Promise<{ payload: unknown; error: string | null }> {
  if (meta.rawPayloadJson != null) {
    return { payload: meta.rawPayloadJson, error: null };
  }
  if (!supabase) return { payload: null, error: "Supabase is not configured." };
  const row = await applyTenantFilter(
    supabase.from("signal_windows").select("raw_payload_json,raw_file_path").eq("id", meta.id)
  ).maybeSingle();
  const payload = (row.data as { raw_payload_json?: unknown; raw_file_path?: string } | null)
    ?.raw_payload_json;
  if (payload != null) return { payload, error: null };
  const pathRaw = (row.data as { raw_file_path?: string } | null)?.raw_file_path ?? meta.rawFilePath;
  if (!pathRaw) {
    return { payload: null, error: "No raw_payload_json or raw_file_path on this capture." };
  }
  const path = normalizeStoragePath(pathRaw);
  const { data: blob, error } = await supabase.storage.from(RAW_BUCKET).download(path);
  if (error) {
    return { payload: null, error: `Storage download failed (${path}): ${error.message}` };
  }
  try {
    const text = await blob.text();
    return { payload: JSON.parse(text), error: null };
  } catch (e) {
    return { payload: null, error: e instanceof Error ? e.message : "Invalid RAW JSON." };
  }
}

export async function downloadAndParseRaw(
  meta: SignalWindowMeta
): Promise<{ data: RawWaveform | null; error: string | null; reconstruction?: WaveformReconstruction | null }> {
  const { payload, error } = await loadPayload(meta);
  if (error) return { data: null, error };
  const recon = reconstructWaveform({
    payload,
    recordQuality: meta.recordQuality,
    expectedChunks: meta.expectedChunks,
    nominalCount: meta.sampleCount ?? 120,
    sampleRateHz: meta.sampleRateHz ?? 200,
    sensorStatus: meta.sensorStatus,
  });
  const samples = recon.timeMs.map((t, i) => ({
    sampleIndex: i,
    timeMs: t,
    x: recon.dynamicX[i] ?? null,
    y: recon.dynamicY[i] ?? null,
    z: recon.dynamicZ[i] ?? null,
  }));
  const data: RawWaveform = {
    sequence: meta.sequenceNo,
    sampleRateHz: recon.sampleRateHz,
    nominalSampleCount: recon.nominalCount,
    capturedAt: meta.capturedAt,
    recordQuality: meta.recordQuality,
    receivedChunks: recon.receivedChunks,
    expectedChunks: recon.expectedChunks,
    longestContiguousChunks: meta.longestContiguousChunks,
    samples,
    parseNotes: recon.errors,
    discoveredKeys: [],
  };
  if (samples.length === 0) {
    return { data, error: recon.errors.join(" ") || "No samples reconstructed.", reconstruction: recon };
  }
  return { data, error: null, reconstruction: recon };
}
