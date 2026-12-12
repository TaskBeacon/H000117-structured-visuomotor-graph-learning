import { set_trial_context, type StimBank, type TrialBuilder, type TrialSnapshot } from "psyflow-web";
import { validLatency } from "./utils";
import type { SettingsView, TrialSpec } from "./utils";

function triggerMap(settings: SettingsView): Record<string, number> {
  const triggers = settings.triggers as Record<string, unknown>;
  return ((triggers.map && typeof triggers.map === "object") ? triggers.map : triggers) as Record<string, number>;
}

function unitResponse(snapshot: TrialSnapshot, label: string): string {
  const response = snapshot.units[label]?.response;
  return typeof response === "string" ? response.toLowerCase() : "";
}

export function runTrial(
  trial: TrialBuilder,
  condition: TrialSpec,
  options: { settings: SettingsView; stimBank: StimBank; block_id: string; block_idx: number }
) {
  const { settings, stimBank, block_id: blockId, block_idx: blockIdx } = options;
  const triggers = triggerMap(settings);
  const responseKeys = settings.response_keys.map((key) => String(key).toLowerCase());
  const phase = condition.phase;
  const correctKey = condition.correct_key.toLowerCase();
  const taskFactors = { ...condition, block_idx: blockIdx };
  trial.setTrialState("phase", phase);
  trial.setTrialState("subject_id", settings.subject_id);
  trial.setTrialState("run_mode", settings.run_mode);
  trial.setTrialState("synthetic_fixture", settings.synthetic_fixture);
  trial.setTrialState("schedule_seed", (settings.block_seed as number[])[blockIdx]);
  trial.setTrialState("block_idx", blockIdx);
  trial.setTrialState("is_warmup", condition.is_warmup ?? null);
  trial.setTrialState("condition_id", condition.condition_id);
  trial.setTrialState("mapping_structure", condition.mapping_structure ?? settings.mapping_structure);

  if (phase === "motor_baseline") {
    const maxAttempts = Number(settings.motor_max_attempts ?? 8);
    const attemptLabels: string[] = [];
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const label = `motor_response_attempt_${attempt + 1}`;
      attemptLabels.push(label);
      const unit = trial.unit(label).addStim(
        ...Array.from({ length: 8 }, (_, index) => stimBank.get(`motor_box_${index + 1}`)),
        stimBank.get(`motor_target_${condition.target_position}`)
      ).when((snapshot) => attempt === 0 || attemptLabels.slice(0, attempt).every((prior) => unitResponse(snapshot, prior) !== correctKey));
      set_trial_context(unit, {
        trial_id: trial.trial_id, phase: "motor_response", deadline_s: Number(settings.motor_response_window_s),
        valid_keys: responseKeys, block_id: blockId, condition_id: condition.condition_id,
        task_factors: { ...taskFactors, attempt: attempt + 1 }, stim_id: `motor_target_${condition.target_position}`
      });
      unit.captureResponse({
        keys: responseKeys, correct_keys: [correctKey], duration: Number(settings.motor_response_window_s),
        onset_trigger: triggers[`motor_target_${condition.target_position}`],
        response_trigger: Object.fromEntries(responseKeys.map((key) => [key, triggers[`response_${key}`]])),
        terminate_on_response: true
      }).to_dict();
    }
    const white = trial.unit("motor_white_interval").addStim(
      ...Array.from({ length: 8 }, (_, index) => stimBank.get(`motor_box_${index + 1}`))
    ).when((snapshot) => attemptLabels.some((label) => unitResponse(snapshot, label) === correctKey));
    set_trial_context(white, {
      trial_id: trial.trial_id, phase: "motor_white_interval", deadline_s: Number(settings.motor_white_interval_s),
      valid_keys: [], block_id: blockId, condition_id: condition.condition_id, task_factors: taskFactors,
      stim_id: "motor_all_white"
    });
    white.show({ duration: Number(settings.motor_white_interval_s), onset_trigger: triggers.motor_white_interval }).to_dict();
    trial.finalize((snapshot, _runtime, helpers) => {
      const attempts = attemptLabels.map((label) => ({ label, response: unitResponse(snapshot, label), rt: snapshot.units[label]?.rt }))
        .filter((item) => snapshot.units[item.label] != null);
      const last = attempts[attempts.length - 1];
      helpers.setTrialState("stimulus_id", null);
      helpers.setTrialState("correct_key", correctKey);
      helpers.setTrialState("response_key", last?.response ?? "");
      helpers.setTrialState("response_rt_s", attempts[0]?.response ? validLatency(attempts[0].rt, Number(settings.motor_response_window_s)) : null);
      helpers.setTrialState("response_correct", last?.response === correctKey);
      helpers.setTrialState("timed_out", !last?.response);
      helpers.setTrialState("motor_attempts_exhausted", last?.response !== correctKey);
      helpers.setTrialState("first_response_correct", attempts[0]?.response === correctKey);
      helpers.setTrialState("attempt_count", attempts.length);
    });
    return trial;
  }

  const stimulusId = String(condition.stimulus_id);
  const validKeys = phase === "practice" ? ["h", "j", "k"] : responseKeys;
  const duration = Number(phase === "practice" ? settings.practice_response_window_s : settings.learning_response_window_s);
  const response = trial.unit(`${phase}_response`).addStim(stimBank.get(stimulusId));
  set_trial_context(response, {
    trial_id: trial.trial_id, phase: `${phase}_response`, deadline_s: phase === "learning" ? duration : null,
    valid_keys: validKeys, block_id: blockId, condition_id: condition.condition_id,
    task_factors: taskFactors, stim_id: stimulusId, stim_features: taskFactors
  });
  response.captureResponse({
    keys: validKeys, correct_keys: [correctKey], duration,
    onset_trigger: phase === "practice" ? triggers.practice_cue : triggers[`learning_stimulus_${settings.conditions.indexOf(stimulusId) + 1}`],
    response_trigger: Object.fromEntries(validKeys.map((key) => [key, triggers[`response_${key}`]])),
    timeout_trigger: phase === "learning" ? triggers.response_timeout : null,
    terminate_on_response: true
  }).to_dict();

  const responseLabel = `${phase}_response`;
  (["correct", "incorrect", "timeout"] as const).forEach((outcome) => {
    const feedback = trial.unit(`${phase}_feedback_${outcome}`).addStim(stimBank.get(`feedback_${outcome}`)).when((snapshot) => {
      const key = unitResponse(snapshot, responseLabel);
      return outcome === "timeout" ? !key : outcome === "correct" ? key === correctKey : Boolean(key) && key !== correctKey;
    });
    set_trial_context(feedback, {
      trial_id: trial.trial_id, phase: `${phase}_feedback`, deadline_s: Number(settings.feedback_duration_s),
      valid_keys: [], block_id: blockId, condition_id: condition.condition_id,
      task_factors: taskFactors, stim_id: `feedback_${outcome}`
    });
    feedback.show({ duration: Number(settings.feedback_duration_s), onset_trigger: triggers[`feedback_${outcome}`] }).to_dict();
  });

  trial.finalize((snapshot, _runtime, helpers) => {
    const key = unitResponse(snapshot, responseLabel);
    const rt = snapshot.units[responseLabel]?.rt;
    helpers.setTrialState("stimulus_id", stimulusId);
    helpers.setTrialState("correct_key", correctKey);
    helpers.setTrialState("response_key", key);
    helpers.setTrialState("response_rt_s", key ? validLatency(rt, duration) : null);
    helpers.setTrialState("response_correct", key === correctKey);
    helpers.setTrialState("timed_out", !key);
    helpers.setTrialState("first_response_correct", key ? key === correctKey : null);
    helpers.setTrialState("attempt_count", 1);
    helpers.setTrialState("previous_stimulus_id", condition.previous_stimulus_id ?? null);
    helpers.setTrialState("previous_correct_key", condition.previous_correct_key ?? null);
    helpers.setTrialState("feature_change_count", condition.feature_change_count ?? null);
    helpers.setTrialState("graph_path_distance", condition.graph_path_distance ?? null);
    helpers.setTrialState("shape", condition.shape ?? null);
    helpers.setTrialState("color", condition.color ?? null);
    helpers.setTrialState("pattern", condition.pattern ?? null);
  });
  return trial;
}

export { runTrial as run_trial };
export default runTrial;
