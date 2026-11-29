# data/

Your private content. Never put credentials here.

| Path                    | Git     | What                                                                                           |
| ----------------------- | ------- | ---------------------------------------------------------------------------------------------- |
| `bundles/`              | tracked | `gizmo-export-<yyyymmdd>.json` + `.report.json` — normalised, text-only `ExportBundle v1`       |
| `backups/`              | tracked | `daz-gizmo-backup-<yyyymmdd-hhmm>.json` — app backups (same format, `source: "app-backup"`)     |
| `raw/`                  | ignored | raw responses captured from Gizmo (may contain personal data) and recon captures               |
| `media/`                | ignored | images as `<sha256>.<ext>` + `index.json` (url → sha256); include in your machine backup        |
| `pdf/`                  | ignored | optional per-deck "Print → Save as PDF" safety copies from Gizmo                                |
| `.browser-profile/`     | ignored | Playwright profile = live Gizmo session cookies. **Treat as a secret.** Delete after the export |
| `.run/`                 | ignored | tool config discovered by recon (`config.json`) and run checkpoints                             |

The repository is private, but keep it text-only: images and raw captures stay out of git history so they can be
deleted for good.
