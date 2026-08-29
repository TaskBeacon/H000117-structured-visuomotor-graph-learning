import {
  StimBank, SubInfo, TaskSettings, TrialBuilder, mountTaskApp, next_trial_id,
  parsePsyflowConfig, reset_trial_counter, set_trial_context,
  type CompiledTrial, type ReducedTrialRow, type RuntimeView, type StimSpec, type TrialSnapshot
} from "psyflow-web";
import { runTrial } from "./src/run_trial";
import {
  buildBalancedLabels, buildPairwiseMotorSequence, buildPracticeSequence,
  enrichLearningConditions, resolveMapping, summarizeLearning,
  type SettingsView, type TrialSpec
} from "./src/utils";

const TASK_ID = "H000117-structured-visuomotor-graph-learning";

async function loadConfig() {
  const response = await fetch(new URL("./config/config.yaml", import.meta.url));
  if (!response.ok) throw new Error(`Failed to load config: ${response.status} ${response.statusText}`);
  return parsePsyflowConfig(await response.text(), import.meta.url);
}

function triggerMap(settings: SettingsView): Record<string, number> {
  const triggers = settings.triggers as Record<string, unknown>;
  return ((triggers.map && typeof triggers.map === "object") ? triggers.map : triggers) as Record<string, number>;
}

function signalTrial(id: string, trigger: number, trialIndex: number): CompiledTrial {
  const trial = new TrialBuilder({ trial_id: id, block_id: id, trial_index: trialIndex, condition: id }).omitIfEmpty();
  const unit = trial.unit(id);
  set_trial_context(unit, { trial_id: id, phase: id, deadline_s: 0.001, valid_keys: [], block_id: id, condition_id: id, task_factors: { stage: id }, stim_id: null });
  unit.show({ duration: 0.001, onset_trigger: trigger });
  return trial.build();
}

function waitScreen(
  stimBank: StimBank, id: string, stimIds: string[], trialIndex: number, trigger: number,
  format?: (rows: ReducedTrialRow[]) => Record<string, string | number>
): CompiledTrial {
  const trial = new TrialBuilder({ trial_id: id, block_id: id, trial_index: trialIndex, condition: id }).omitIfEmpty();
  const unit = trial.unit(id).addStim(...stimIds.map((stimId) => format
    ? (_snapshot: TrialSnapshot, runtime: RuntimeView) => stimBank.get_and_format(stimId, format(runtime.getReducedRows())) as StimSpec
    : stimBank.get(stimId)));
  set_trial_context(unit, { trial_id: id, phase: id, deadline_s: null, valid_keys: ["space"], block_id: id, condition_id: id, task_factors: { stage: id }, stim_id: stimIds.join("+") });
  unit.waitAndContinue({ keys: ["space"], onset_trigger: trigger });
  return trial.build();
}

function compileTrial(settings: SettingsView, stimBank: StimBank, spec: TrialSpec, blockId: string, blockIdx: number, trialIndex: number) {
  const trial = new TrialBuilder({ trial_id: next_trial_id(), block_id: blockId, trial_index: trialIndex, condition: spec.condition_id });
  runTrial(trial, spec, { settings, stimBank, block_id: blockId, block_idx: blockIdx });
  return trial.build();
}

export function buildTrials(settings: SettingsView, stimBank: StimBank, subjectData: Record<string, string | number>) {
  reset_trial_counter();
  const triggers = triggerMap(settings);
  const mappingStructure = String(subjectData.mapping_structure ?? settings.default_mapping_structure ?? "structured") as "structured" | "unstructured";
  const mapping = resolveMapping(settings, mappingStructure);
  const seed = Number(settings.overall_seed);
  const trials: CompiledTrial[] = [];
  let trialIndex = 0;
  trials.push(
    signalTrial("experiment_start", triggers.experiment_start, trialIndex++),
    waitScreen(stimBank, "instruction", ["instruction_text"], trialIndex++, triggers.instruction_onset),
    waitScreen(stimBank, "motor_instruction", ["motor_instruction_text"], trialIndex++, triggers.motor_instruction_onset),
    signalTrial("motor_block_start", triggers.motor_block_start, trialIndex++)
  );
  buildPairwiseMotorSequence(settings.response_keys, Number(settings.motor_pair_repetitions), Number(settings.motor_warmup_trials), seed)
    .forEach((spec) => trials.push(compileTrial(settings, stimBank, spec, "motor_baseline", 0, trialIndex++)));
  trials.push(
    signalTrial("motor_block_end", triggers.motor_block_end, trialIndex++),
    waitScreen(stimBank, "practice_instruction", ["practice_instruction_text"], trialIndex++, triggers.practice_instruction_onset),
    signalTrial("practice_block_start", triggers.practice_block_start, trialIndex++)
  );
  buildPracticeSequence(settings.practice_mapping, Number(settings.practice_trial_count), seed + 1)
    .forEach((spec) => trials.push(compileTrial(settings, stimBank, spec, "simplified_practice", 1, trialIndex++)));
  trials.push(
    signalTrial("practice_block_end", triggers.practice_block_end, trialIndex++),
    waitScreen(stimBank, "mapping_preview", ["preview_title_text", ...settings.conditions.map((id) => `${id}_preview`)], trialIndex++, triggers.mapping_preview_onset),
    waitScreen(stimBank, "learning_instruction", ["learning_instruction_text"], trialIndex++, triggers.learning_instruction_onset)
  );

  let previous: Record<string, string> | null = null;
  const blockCount = Number(settings.learning_block_count);
  for (let blockIndex = 0; blockIndex < blockCount; blockIndex += 1) {
    const blockId = `learning_${String(blockIndex + 1).padStart(2, "0")}`;
    trials.push(signalTrial(`${blockId}_start`, triggers.learning_block_start, trialIndex++));
    const labels = buildBalancedLabels(settings.conditions, Number(settings.learning_trials_per_block), seed + blockIndex + 2);
    const enriched = enrichLearningConditions(labels, mapping, settings.stimulus_features, mappingStructure, previous);
    previous = enriched.previous;
    enriched.rows.forEach((spec) => trials.push(compileTrial(settings, stimBank, spec, blockId, blockIndex + 2, trialIndex++)));
    trials.push(signalTrial(`${blockId}_end`, triggers.learning_block_end, trialIndex++));
    if (blockIndex < blockCount - 1) {
      trials.push(waitScreen(stimBank, `${blockId}_break`, ["block_break_text"], trialIndex++, triggers.block_break_onset, (rows) => ({
        block_num: blockIndex + 1, total_blocks: blockCount,
        accuracy: summarizeLearning(rows as Array<Record<string, unknown>>, blockId).accuracy
      })));
    }
  }
  trials.push(
    waitScreen(stimBank, "good_bye", ["good_bye_text"], trialIndex++, triggers.good_bye_onset, (rows) => summarizeLearning(rows as Array<Record<string, unknown>>)),
    signalTrial("experiment_end", triggers.experiment_end, trialIndex++)
  );
  return trials;
}

export async function main(root: HTMLElement) {
  const parsed = await loadConfig();
  const settings = TaskSettings.from_dict(parsed.task_config) as SettingsView & TaskSettings;
  settings.triggers = parsed.trigger_config;
  const stimBank = new StimBank(parsed.stim_config);
  return mountTaskApp({
    root, task_id: TASK_ID, task_name: "Structured Visuomotor Graph Learning",
    task_description: "Browser companion for canonical T000117, preserving motor baseline, simplified practice, structured versus hierarchy-breaking mappings, feedback, and transition annotations at preview length.",
    settings, subInfo: new SubInfo(parsed.subform_config), stimBank,
    buildTrials: (subjectData) => buildTrials(settings, stimBank, subjectData)
  });
}

export default main;
