import { PythonRandom } from "psyflow-web";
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

export function buildPairwiseMotorSequence(
  keys: string[], pairRepetitions: number, warmupTrials: number, seed: number
): TrialSpec[] {
  const keyList = keys.map((key) => String(key).toLowerCase());
  if (!keyList.length || new Set(keyList).size !== keyList.length) throw new Error("Motor keys must be unique.");
  const adjacency = new Map<string, string[]>();
  const rng = new PythonRandom(seed);
  keyList.forEach((source) => {
    const edges = keyList.flatMap((target) => Array.from({ length: pairRepetitions }, () => target));
    adjacency.set(source, rng.shuffle(edges));
  });
  const stack = [keyList[rng.randBelow(keyList.length)]];
  const circuit: string[] = [];
  while (stack.length) {
    const vertex = stack[stack.length - 1];
    const edges = adjacency.get(vertex) ?? [];
    if (edges.length) stack.push(edges.pop() as string);
    else circuit.push(stack.pop() as string);
  }
  const pairwise = circuit.reverse();
  const warmups = Array.from({ length: warmupTrials }, () => keyList[rng.randBelow(keyList.length)]);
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
  return new PythonRandom(seed).shuffle(labels).map((stimulusId, index) => ({
    phase: "practice",
    condition_id: stimulusId,
    stimulus_id: stimulusId,
    correct_key: String(mapping[stimulusId]).toLowerCase(),
    serial_position: index + 1
  }));
}

export function resolveMapping(settings: SettingsView, structure: string): Record<string, string> {
  const normalized = structure.trim().toLowerCase();
  if (normalized !== "structured" && normalized !== "unstructured") throw new Error(`Unsupported mapping: ${structure}`);
  const mapping = normalized === "structured" ? settings.structured_mapping : settings.unstructured_mapping;
  if (Object.keys(mapping).length !== settings.conditions.length ||
      settings.conditions.some(id => !settings.response_keys.includes(mapping[id])) ||
      new Set(Object.values(mapping)).size !== KEY_ORDER.length) throw new Error("Mapping does not cover every condition.");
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
  const rts = correct.map(row => row.response_rt_s).filter((rt): rt is number => validLatency(rt, 2.5) !== null);
  return {
    accuracy: learning.length ? correct.length / learning.length : 0,
    timeout_rate: learning.length ? (learning.length - responded.length) / learning.length : 0,
    mean_correct_rt_ms: rts.length ? 1000 * rts.reduce((sum, value) => sum + value, 0) / rts.length : 0
  };
}


export function validLatency(value: unknown, deadline: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= deadline ? value : null;
}

export async function subjectSeed(subjectId: string): Promise<number> {
  if (!/^[1-9][0-9]{2}$/.test(subjectId) || Number(subjectId) < 101) throw new Error("Expected ID 101–999");
  // Match the canonical PsyFlow same_within_sub SHA-256 reduction.
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(subjectId));
  return new Uint8Array(digest).reduce((n, byte) => (256 * n + byte) % 100000000, 0);
}

export function validateProtocol(s: SettingsView) {
  if (s.total_trials !== 717 || s.total_blocks !== 7 || s.motor_pair_repetitions !== 4 ||
      s.motor_warmup_trials !== 5 || s.practice_trial_count !== 15 || s.motor_max_attempts !== 8 ||
      s.learning_block_count !== 5 || s.learning_trials_per_block !== 88 || s.conditions.length !== 8 ||
      s.motor_response_window_s !== 3600 || s.practice_response_window_s !== 3600 ||
      s.motor_white_interval_s !== 0.1 || s.learning_response_window_s !== 2.5 || s.feedback_duration_s !== 0.75 ||
      s.response_keys.join() !== KEY_ORDER.join() || s.continue_key !== "space" ||
      Object.keys(s.practice_mapping).join() !== "practice_cat,practice_frog,practice_panda" ||
      Object.values(s.practice_mapping).join("") !== "hjk") throw new Error("Invalid research protocol");
  resolveMapping(s, "structured");
  resolveMapping(s, "unstructured");
  s.conditions.forEach((id, i) => {
    const f = s.stimulus_features[id];
    const expected = [i % 4 < 2 ? "red" : "purple", i < 4 ? "square" : "circle", i % 2 ? "stripes" : "dots"].join("_");
    if (id !== expected || id !== [f.color, f.shape, f.pattern].join("_") ||
        s.structured_mapping[id] !== "dfasklhj"[i] || s.unstructured_mapping[id] !== "ahjdflks"[i] ||
        (s.condition_weights as Record<string, number>)[id] !== 1) throw new Error("Invalid mapping or feature");
  });
}
