# Diagrams

Mermaid diagrams of how julia-studyfox is put together. They reflect the source as it is today; the prose docs live in
[../docs/](../docs/README.md).

| File                                                       | What it shows                                                                             |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| [01-architecture-overview.md](01-architecture-overview.md) | System context, runtime layers, what is in git and what never is                          |
| [02-imports.md](02-imports.md)                             | Real import graphs: workspace packages, `apps/web`, `packages/core`, `tools/gizmo-export` |
| [03-app-flows.md](03-app-flows.md)                         | Startup, routes, bundle import, backup and restore, Markdown rendering                    |
| [04-study-flow.md](04-study-flow.md)                       | Queue building, answering and undo, question modes and grading, FSRS states               |
| [05-data-model.md](05-data-model.md)                       | IndexedDB tables, `ExportBundle v4`, card types, migrations                               |
| [06-gizmo-export-flow.md](06-gizmo-export-flow.md)         | The rescue workflow, request guard, capture and normalise pipelines                       |

## Viewing

GitHub renders the `mermaid` blocks directly. In VS Code use the Markdown preview with a Mermaid extension (for example
_Markdown Preview Mermaid Support_). To export an image: `npx @mermaid-js/mermaid-cli -i <file>.md -o <file>.png`.

## Legend

- Solid arrow: runtime import or call. Dashed arrow: type-only import, lazy `import()`, or an optional / planned path.
- Colours: blue = `apps/web`, green = `packages/core`, amber = `tools/gizmo-export`, purple = external libraries,
  red = never committed, sensitive, or an error path.
- Import graphs are generated from the actual `import` / `export … from` statements. When code moves, re-check them
  rather than trusting the docs.

## Keeping them current

Hand-maintained text, no build step. Update the relevant file when you change a flow, a table, a route, a package
boundary or a CLI command, and keep each diagram to roughly 25 nodes or fewer (split rather than cram).
