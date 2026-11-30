# data/

Your private content. Never put credentials here.

| Path                    | Git     | What                                                                                           |
| ----------------------- | ------- | ---------------------------------------------------------------------------------------------- |
| `bundles/`              | ignored | `gizmo-export-<yyyymmdd>.json` + `.report.json` — normalised, text-only `ExportBundle`          |
| `backups/`              | ignored | `julia-studyfox-backup-<yyyymmdd-hhmm>.json` — app backups (same format, `source: "app-backup"`)     |
| `raw/`                  | ignored | raw responses captured from Gizmo (may contain personal data) and recon captures               |
| `media/`                | ignored | images as `<sha256>.<ext>` + `index.json` (url → sha256); include in your machine backup        |
| `pdf/`                  | ignored | optional per-deck "Print → Save as PDF" safety copies from Gizmo                                |
| `.browser-profile/`     | ignored | Playwright profile = live Gizmo session cookies. **Treat as a secret.** Delete after the export |
| `.run/`                 | ignored | tool config discovered by recon (`config.json`) and run checkpoints                             |

The repository is **public**, so nothing in `data/` is committed except the `.gitkeep` placeholders: your backups and exports hold your
cards and study history, and exports are derived from Gizmo content. Keep them in your own machine or cloud backup. The
`guard.privacy-paths` stage fails if any of them become tracked.
