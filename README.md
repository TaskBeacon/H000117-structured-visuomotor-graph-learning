# H000117 · Structured Visuomotor Graph Learning

Browser companion for the canonical Python task [`T000117-structured-visuomotor-graph-learning`](../T000117-structured-visuomotor-graph-learning). It is a source-only `psyflow-web` task: the shared runner supplies registration, browser lifecycle controls, rendering, and export.

## Task design

Participants first complete an eight-key positional motor baseline, then learn three animal-to-key associations with binary feedback, and finally learn eight visual stimulus–response mappings. Each learning stimulus combines color (red/purple), shape (square/circle), and pattern (dots/stripes). The between-participant `mapping_structure` choice either aligns feature changes with nested motor distances or permutes the same eight mappings to break that hierarchy.

## Task flow

![Task Flow](task_flow.png)

## Canonical alignment

- The eight learning stimuli, structured and structure-breaking mappings, valid keys, 2.5-second learning deadline, and 750-ms feedback are exact copies of T000117.
- Research sessions use five warmups and all 64 directed key transitions four times. The resulting 262 motor trials precede 15 practice trials and five blocks of 88 learning trials.
- With HTTPS or localhost, the browser uses Web Crypto to reproduce PsyFlow’s participant seed, then PythonRandom and BlockUnit to schedule each phase. Formal ID 999 still gives 717 behavioral rows.
- The explicit demo uses one left-to-right motor pass with a 250 ms white interval, three practice trials and eight learning trials. These 19 rows have `run_mode=demo` and `synthetic_fixture=true`. This diagnostic pass does not estimate motor transition effects.
- Lifecycle screens remain raw-only. The experimenter selects the mapping group privately. Never expose registration choices to participants.
- Browser motor attempts are capped at eight. Check `motor_attempts_exhausted`, `first_response_correct` and `attempt_count` before pooling baseline data. The final key may have followed an earlier error. The first attempt supplies the latency. A displayed mean of 0 ms with no usable correct RT indicates missing data.

## Data fields

Reduced fields include `subject_id`, `run_mode`, `synthetic_fixture`, `schedule_seed`, `is_warmup`, `phase`, `condition_id`, `mapping_structure`, `stimulus_id`, `correct_key`, `response_key`, `response_rt_s`, `response_correct`, `timed_out`, `first_response_correct`, `attempt_count`, `previous_stimulus_id`, `previous_correct_key`, `feature_change_count`, `graph_path_distance`, `shape`, `color`, and `pattern`.

## Validation

From `E:/Taskbeacon/psyflow-web`:

```powershell
npm run generate:tasks
npm run typecheck
npm test
npm run build:site
```

The source repo intentionally contains no app shell, `node_modules`, Vite configuration, or build output.

## Runner refresh

`.github/workflows/notify-psyflow-web.yml` sends `html-task-updated` on pushes to `main`. It expects `TASKBEACON_ORG_DISPATCH_TOKEN`; a fine-grained PAT needs access to `TaskBeacon/psyflow-web` with **Contents: Read and write** and may require organization approval.

## License

MIT.
