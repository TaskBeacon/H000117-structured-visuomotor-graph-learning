# T000117 → H000117 transfer note

## Source of truth

`T000117-structured-visuomotor-graph-learning` is canonical. H000117 was authored only after the Python build, QA, and plot states were stable.

## Alignment matrix

| Contract | Python canonical | Browser companion | Status |
|---|---|---|---|
| Identity | T000117, same slug/title | H000117, same slug/title | aligned |
| Mapping group | structured/unstructured participant choice | same choice and exact lookup tables | aligned |
| Motor keys | A S D F H J K L | same | aligned |
| Motor sequence | 5 warmups + every ordered pair ×4 | 1 warmup + every ordered pair ×1 | preview-only count |
| Motor correction | repeat without limit until correct | conditional retries, maximum 8 attempts | documented static-runtime safeguard |
| Practice | cat/frog/panda → H/J/K, 15 trials | same mapping, 6 balanced trials | preview-only count |
| Learning | 5 × 88 trials | 2 × 16 balanced trials | preview-only count |
| Learning timing | 2.5 s maximum | 2.5 s maximum | aligned |
| Feedback | correct/incorrect/timeout, 750 ms | same branch and duration | aligned |
| Transition annotations | prior stimulus/key, feature-change count, graph distance | same definitions | aligned |
| Reduced output | one row per behavioral trial | one row per behavioral trial | aligned |

## Intentional browser-only differences

- The shared Web runner owns participant registration, responsive CSS rendering, fullscreen/cursor policy, lifecycle controls, and downloads.
- Trial counts are shortened only for browser preview; conditions, response rules, timing, mapping semantics, and feedback do not change.
- `psyflow-web` compiles a static stage graph. Motor errors therefore activate successive conditional response stages, capped at eight attempts to bound graph size. This preserves the normal visible correction loop and first-response accuracy; the canonical Python task remains unbounded.
- Browser trigger events use the shared `browser_event` driver rather than serial hardware.

## Validation record

Validation results are recorded in `references/web_port_validation.md` after compilation, unit tests, manifest discovery, production build, and browser smoke checks.
