import { webcrypto } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { StimBank, TaskSettings } from "psyflow-web";
import { buildTrials, loadConfig } from "../main";
import { buildPairwiseMotorSequence, summarizeLearning, validateProtocol, type SettingsView } from "../src/utils";

function setup() {
  const config = loadConfig();
  const settings = TaskSettings.from_dict(config.task_config) as SettingsView & TaskSettings;
  settings.triggers = config.trigger_config;
  return { settings, bank: new StimBank(config.stim_config) };
}

describe("Structured visuomotor protocol", () => {
  it("keeps ID 999 as a full session unless explicitly launched as a demo", async () => {
    vi.stubGlobal("crypto", webcrypto);
    try {
      const { settings, bank } = setup();
      const trials = await buildTrials(settings, bank, { subject_id: 999, mapping_structure: "unstructured" });
      const rows = trials.filter(t => typeof t.trial_id === "number");
      expect(rows).toHaveLength(717);
      expect(rows[0].trial_state).toMatchObject({ schedule_seed: 31630, run_mode: "human", synthetic_fixture: false });
      expect(rows[262].trial_state.schedule_seed).toBe(95125);
      expect(rows[277].trial_state.schedule_seed).toBe(92801012);
      for (const id of settings.conditions) expect(rows.filter(t => t.condition === id)).toHaveLength(55);
      settings.preview_mode = "demo";
      const demo = await buildTrials(settings, bank, { subject_id: 999, mapping_structure: "structured" });
      expect(demo.filter(t => t.trial_state.synthetic_fixture === true)).toHaveLength(19);
    } finally {
      vi.unstubAllGlobals();
    }
  }, 30000);

  it("covers 64 ordered motor transitions four times after warmup", () => {
    const { settings } = setup();
    const keys = buildPairwiseMotorSequence(settings.response_keys, 4, 5, 31630).slice(5).map(t => t.correct_key);
    const edges = keys.slice(1).map((key, i) => keys[i] + key);
    expect(new Set(edges).size).toBe(64);
    for (const edge of new Set(edges)) expect(edges.filter(e => e === edge)).toHaveLength(4);
  });

  it("rejects malformed mappings", () => {
    const { settings } = setup();
    settings.structured_mapping.red_circle_dots = "l";
    expect(() => validateProtocol(settings)).toThrow();
  });

  it("excludes missing and invalid RTs without changing the accuracy denominator", () => {
    const rows = [null, 0.4, NaN, Infinity, -1, 2.51].map(rt => ({ phase: "learning", response_correct: true, response_rt_s: rt }));
    expect(summarizeLearning([...rows, {phase: "learning", timed_out: true}])).toMatchObject({
      accuracy: 6/7, timeout_rate: 1/7, mean_correct_rt_ms: 400
    });
  });
});
