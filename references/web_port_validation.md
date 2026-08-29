# Web-port validation

Status: PASS.

Canonical source: `T000117-structured-visuomotor-graph-learning`.

Validated on 2026-08-29:

- TAPS Web contract: 5 PASS, 0 WARN, 0 FAIL.
- Shared runner manifest discovery: H000117 listed and selected correctly.
- H000117-specific TypeScript diagnostics: none. The repository-wide typecheck still reports pre-existing errors in unrelated H task tests and H000101.
- Shared production build: PASS (`1518` modules transformed).
- Full structured browser preview: PASS, 104 reduced rows (`66` motor baseline, `6` practice, `32` learning).
- Motor correction path: an incorrect key retained the same green target; the subsequent correct key advanced to the next target.
- Feedback paths: correct, incorrect, and timeout branches all rendered and exported.
- Asset audit: eight explicit preview image definitions loaded from the H000117 asset folder; no YAML merge-object leakage remained.
- Transition audit: exported learning rows contained graph distances `0`, `2`, `4`, `6`, plus `null` for the first transition.
- Export audit: raw JSONL and reduced CSV/JSON download controls were present on completion.
- Browser console: no new warning or error after the explicit preview-image fix.
