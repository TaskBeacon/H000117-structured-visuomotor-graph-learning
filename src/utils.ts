export const KEY_ORDER = ["a", "s", "d", "f", "h", "j", "k", "l"] as const;

export type TrialSpec = {
  phase: "motor_baseline" | "practice" | "learning";
  condition_id: string;
  correct_key: string;
  stimulus_id?: string;
  target_key?: string;
  target_position?: number;
  serial_position?: number;
  is_warmup?: boolean;
  mapping_structure?: "structured" | "unstructured";
  shape?: string;
  color?: string;
  pattern?: string;
  previous_stimulus_id?: string | null;
  previous_correct_key?: string | null;
  feature_change_count?: number | null;
  graph_path_distance?: number | null;
  serial_position_in_block?: number;
};

export type SettingsView = Record<string, unknown> & {
  overall_seed: number;
  conditions: string[];
  response_keys: string[];
  practice_mapping: Record<string, string>;
  structured_mapping: Record<string, string>;
  unstructured_mapping: Record<string, string>;
  stimulus_features: Record<string, Record<string, string>>;
  triggers: Record<string, unknown>;
};

function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(values: T[], seed: number): T[] {
  const output = [...values];
  const random = seededRandom(seed);
  for (let index = output.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [output[index], output[swap]] = [output[swap], output[index]];
  }
  return output;
}

export function buildPairwiseMotorSequence(
  keys: string[], pairRepetitions: number, warmupTrials: number, seed: number
): TrialSpec[] {
  const keyList = keys.map((key) => String(key).toLowerCase());
  if (!keyList.length || new Set(keyList).size !== keyList.length) throw new Error("Motor keys must be unique.");
  const adjacency = new Map<string, string[]>();
  keyList.forEach((source, sourceIndex) => {
    const edges = keyList.flatMap((target) => Array.from({ length: pairRepetitions }, () => target));
    adjacency.set(source, shuffled(edges, seed + sourceIndex + 1));
  });
  const random = seededRandom(seed);
  const stack = [keyList[Math.floor(random() * keyList.length)]];
  const circuit: string[] = [];
  while (stack.length) {
    const vertex = stack[stack.length - 1];
    const edges = adjacency.get(vertex) ?? [];
    if (edges.length) stack.push(edges.pop() as string);
    else circuit.push(stack.pop() as string);
  }
  const pairwise = circuit.reverse();
  const warmups = Array.from({ length: warmupTrials }, () => keyList[Math.floor(random() * keyList.length)]);
  return [...warmups, ...pairwise].map((target, index) => ({
    phase: "motor_baseline",
    condition_id: `motor_${target}`,
    target_key: target,
    correct_key: target,
    target_position: keyList.indexOf(target) + 1,
    serial_position: index + 1,
    is_warmup: index < warmupTrials
  }));
}

export function buildPracticeSequence(mapping: Record<string, string>, trialCount: number, seed: number): TrialSpec[] {
  const ids = Object.keys(mapping);
  const labels = Array.from({ length: trialCount }, (_, index) => ids[index % ids.length]);
  return shuffled(labels, seed).map((stimulusId, index) => ({
    phase: "practice",
    condition_id: stimulusId,
    stimulus_id: stimulusId,
    correct_key: String(mapping[stimulusId]).toLowerCase(),
    serial_position: index + 1
  }));
}

export function buildBalancedLabels(labels: string[], trialCount: number, seed: number): string[] {
  const scheduled = Array.from({ length: trialCount }, (_, index) => labels[index % labels.length]);
  return shuffled(scheduled, seed);
}

export function resolveMapping(settings: SettingsView, structure: string): Record<string, string> {
  const normalized = structure.trim().toLowerCase();
  if (normalized !== "structured" && normalized !== "unstructured") throw new Error(`Unsupported mapping: ${structure}`);
  const mapping = normalized === "structured" ? settings.structured_mapping : settings.unstructured_mapping;
  if (Object.keys(mapping).length !== settings.conditions.length) throw new Error("Mapping does not cover every condition.");
  return Object.fromEntries(Object.entries(mapping).map(([id, key]) => [id, String(key).toLowerCase()]));
}

export function structuredGraphDistance(previousKey: string | null, currentKey: string): number | null {
  if (previousKey == null) return null;
  const previous = KEY_ORDER.indexOf(previousKey.toLowerCase() as typeof KEY_ORDER[number]);
  const current = KEY_ORDER.indexOf(currentKey.toLowerCase() as typeof KEY_ORDER[number]);
  if (previous === current) return 0;
  const previousBits = [Math.floor(previous / 4), Math.floor((previous % 4) / 2), previous % 2];
  const currentBits = [Math.floor(current / 4), Math.floor((current % 4) / 2), current % 2];
  if (previousBits[0] !== currentBits[0]) return 6;
  if (previousBits[1] !== currentBits[1]) return 4;
  return 2;
}

export function enrichLearningConditions(
  labels: string[], mapping: Record<string, string>, features: Record<string, Record<string, string>>,
  mappingStructure: "structured" | "unstructured", previous: Record<string, string> | null
): { rows: TrialSpec[]; previous: Record<string, string> | null } {
  let prior = previous ? { ...previous } : null;
  const rows = labels.map((stimulusId, index) => {
    const feature = features[stimulusId];
    const correctKey = mapping[stimulusId];
    const row: TrialSpec = {
      phase: "learning", condition_id: stimulusId, stimulus_id: stimulusId, correct_key: correctKey,
      mapping_structure: mappingStructure, shape: feature.shape, color: feature.color, pattern: feature.pattern,
      previous_stimulus_id: prior?.stimulus_id ?? null,
      previous_correct_key: prior?.correct_key ?? null,
      feature_change_count: prior == null ? null : ["shape", "color", "pattern"].filter((field) => prior?.[field] !== feature[field]).length,
      graph_path_distance: structuredGraphDistance(prior?.correct_key ?? null, correctKey),
      serial_position_in_block: index + 1
    };
    prior = { stimulus_id: stimulusId, correct_key: correctKey, ...feature };
    return row;
  });
  return { rows, previous: prior };
}

export function summarizeLearning(rows: Array<Record<string, unknown>>, blockId?: string) {
  const learning = rows.filter((row) => row.phase === "learning" && (!blockId || row.block_id === blockId));
  const correct = learning.filter((row) => row.response_correct === true);
  const responded = learning.filter((row) => row.timed_out !== true);
  const rts = correct.map((row) => Number(row.response_rt_s)).filter(Number.isFinite);
  return {
    accuracy: learning.length ? `${(100 * correct.length / learning.length).toFixed(1)}%` : "0.0%",
    timeout_rate: learning.length ? `${(100 * (learning.length - responded.length) / learning.length).toFixed(1)}%` : "0.0%",
    mean_correct_rt_ms: rts.length ? (1000 * rts.reduce((sum, value) => sum + value, 0) / rts.length).toFixed(0) : "0"
  };
}
