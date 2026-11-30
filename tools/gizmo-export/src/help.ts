import type { Command } from 'commander';

const RUN = 'npm run cli -w @julia-studyfox/gizmo-export --';

interface Topic {
  title: string;
  quickStart: string[];
  /** Extra sections shown only with `-h --full`. */
  full: [heading: string, lines: string[]][];
}

const GLOBAL_FULL: [string, string[]][] = [
  [
    'PRIVACY',
    [
      'You log in yourself; the tool never sees your password. The browser profile in data/.browser-profile',
      'holds live session cookies: never commit or share it. Tokens, cookies and auth headers are redacted',
      'before anything is written or printed. Raw captures (data/raw) hold your card text: gitignored.',
    ],
  ],
  [
    'EXIT STATUS',
    [
      '0 ok',
      '1 failure (bad input, verify mismatch, failed downloads)',
      '2 stopped by the kill switch (HTTP 429/403 or a captcha/challenge)',
    ],
  ],
  [
    'DEBUGGING',
    ['-debug writes timings, paths and a log tail to stderr (never card text or secrets).'],
  ],
];

const TOPICS: Record<string, Topic> = {
  main: {
    title: 'gizmo-export: back up YOUR OWN Gizmo decks into an app-ready ExportBundle',
    quickStart: [
      'npm run export:login        # log in by hand once',
      'npm run export:recon        # browse My Decks, open 1-2 decks; records payload SHAPES',
      'npm run export:run          # browse every deck; records the JSON the app fetches',
      'npm run export:media        # download the images (throttled)',
      `${RUN} snapshot create       # dated, lossless source archive + diff`,
      'npm run export:normalize    # raw -> data/bundles/gizmo-export-<date>.json',
      'npm run export:verify -- --bundle latest --min-cards 2000',
    ],
    full: [
      [
        'GUARDRAILS',
        [
          'The requests this tool makes itself (opening pages, downloading images) are always GET-only, https,',
          'allowlisted hosts only, one at a time, with jittered 2-4 s pauses.',
          'recon and extract only OBSERVE the app: nothing it requests is aborted, so it behaves like a normal',
          'session. They record JSON responses from your API hosts (any HTTP method) and, at the end, list the',
          'non-GET requests the app made (method + URL pattern; bodies are never read). --strict-guard is the',
          'opt-in that aborts non-GET and off-allowlist XHR/fetch page requests; the app may break under it.',
          'Stops at once on HTTP 429/403 or a captcha/challenge page. Own decks only. No selectors are guessed.',
          "Gizmo's terms forbid automated copying of the service. This tool backs up your own content from",
          'your own session at your own risk; the official data request (docs/gizmo-data-request.md) is safer.',
        ],
      ],
      ...GLOBAL_FULL,
    ],
  },
  login: {
    title: 'login: open a browser to log in by hand (2FA included)',
    quickStart: [
      'npm run export:login',
      'Log in, then press Enter in the terminal or close the browser.',
    ],
    full: [
      [
        'DETAILS',
        [
          'This browser is plain browsing (no recording, no request blocking) so Google/2FA logins work.',
          'The session persists in data/.browser-profile. Set DAZ_GIZMO_BROWSER_CHANNEL=chrome to use an',
          'installed Chrome (keep it the same for every command).',
        ],
      ],
      ['TROUBLESHOOTING', ['"Chromium is not installed": run ./bootstrap']],
      ...GLOBAL_FULL,
    ],
  },
  recon: {
    title: 'recon: record API payload SHAPES while you browse',
    quickStart: [
      'npm run export:recon                              # discovery pass: lists XHR/fetch hosts',
      'npm run export:recon -- --api-host api.example.com',
      `${RUN} config set apiHosts api.example.com`,
    ],
    full: [
      [
        'DETAILS',
        [
          'Without an API host it is a discovery pass: the app runs normally and the tool only notes which hosts',
          'its XHR/fetch calls go to (no bodies). With one, JSON bodies (any HTTP method) are',
          'redacted into data/raw/recon/<run>/ (gitignored) and a shapes-only summary (keys and type names, no',
          'values or ids) is written to docs/recon/network-shapes.md, which is tracked. Review the diff.',
          'It prints endpoint patterns, pagination hints, deck/card-like arrays and image URL fields, and lists',
          'the non-GET requests the app made (method + URL pattern; bodies are never read).',
          'Nothing is blocked unless you pass --strict-guard (aborts non-GET and off-allowlist XHR/fetch; the app',
          'may render empty). --api-host applies to this run only; persist with "config set apiHosts".',
        ],
      ],
      ...GLOBAL_FULL,
    ],
  },
  extract: {
    title: 'extract: record the JSON the app fetches while it shows your decks',
    quickStart: [
      'npm run export:run                                 # assisted: YOU browse, the tool records',
      'npm run export:run -- --mode auto --dry-run       # list the decks auto mode would visit',
      'npm run export:run -- --mode auto --limit 3',
      'npm run export:run -- --mode auto --resume 20260101-120000',
    ],
    full: [
      [
        'DETAILS',
        [
          'assisted (default) needs no selectors: open each deck and scroll until its cards load, press Enter.',
          'It only OBSERVES: the app is never blocked, and JSON from your API hosts is recorded whatever the',
          'HTTP method. At the end it lists the non-GET requests the app made (method + URL pattern only).',
          '--strict-guard (opt-in, also for auto) aborts non-GET and off-allowlist XHR/fetch page requests and',
          'lists them; the app may then render empty. Pages this tool opens itself are always allowlisted GETs.',
          'auto is opt-in: needs deckListUrl (your My Decks page) and deckLinkPattern (regex for deck links)',
          'in the config. It visits one deck at a time with a jittered pause and scrolls (bounded by',
          '--max-scrolls) until nothing new loads. It clicks nothing. checkpoint.json allows --resume.',
          '--include-public only adds links matching publicDeckLinkPattern; without that config key it',
          'changes nothing. Auto mode follows newly discovered subdecks and visits each configured materials',
          'and all-cards page. materialLinkPattern adds read-only GET visits for discovered deck lessons/',
          'imports/files. Raw responses go to data/raw/<run-id>/responses/.',
        ],
      ],
      [
        'TROUBLESHOOTING',
        [
          'Nothing recorded: check "config show"; apiHosts must match the hosts recon found.',
          'A deck hit the scroll limit: finish it with assisted mode.',
          'The app misbehaves: re-run without --strict-guard (the default only observes).',
          'POST requests in the end summary can be reads (GraphQL/tRPC); they are recorded like any response.',
        ],
      ],
      ...GLOBAL_FULL,
    ],
  },
  media: {
    title: 'media: download images referenced by the raw responses (throttled)',
    quickStart: [
      'npm run export:media -- --dry-run',
      'npm run export:media',
      'npm run export:media -- --run 20260101-120000',
    ],
    full: [
      [
        'DETAILS',
        [
          'Scans raw responses for image URLs (image extensions, or hosts in config mediaHosts) and downloads',
          'them one at a time with your logged-in session. Only allowlisted hosts are fetched; redirects are',
          're-checked. Files are named data/media/<sha256>.<ext>; data/media/index.json maps URL -> sha256.',
          'Already-downloaded files are skipped, so re-running is safe.',
        ],
      ],
      ...GLOBAL_FULL,
    ],
  },
  normalize: {
    title: 'normalize: raw responses (or a CSV) -> validated ExportBundle',
    quickStart: [
      'npm run export:normalize                          # latest raw run via the gizmo-v1 mapper',
      'npm run export:normalize -- --csv rescued.csv     # manual fallback: columns deck,front,back',
    ],
    full: [
      [
        'DETAILS',
        [
          'Mappers live in src/normalize/mappers. gizmo-v1 uses the payload shapes discovered by recon.',
          '--csv remains a manual fallback (front/back and optional deck column).',
          'Ids are derived from Gizmo ids, so re-runs are idempotent. Image URLs become media:<sha256>.',
          'Writes data/bundles/gizmo-export-<yyyymmdd>.json and .report.json (counts, unmapped, missing media).',
        ],
      ],
      ...GLOBAL_FULL,
    ],
  },
  snapshot: {
    title: 'snapshot: dated, content-addressed archive of exact deck-owned source data',
    quickStart: [
      `${RUN} snapshot create --run latest`,
      `${RUN} snapshot diff 20261130-120000 20261214-120000`,
      `${RUN} snapshot create --root 99834199 --root 97636594`,
    ],
    full: [
      [
        'DETAILS',
        [
          'Creates imports_gizmo_ai/snapshots/<yyyymmdd-hhmmss>/manifest.json and deduplicated',
          'imports_gizmo_ai/objects/<sha256>.json records. Deck-owned JSON values are preserved; request',
          'headers, cookies, account/profile/social fields and signed query values are not archived.',
          'Repeated content reuses the same object. Diff reports added, changed, removed and unchanged',
          'resources without changing IndexedDB. ExportBundle remains the only app import format.',
        ],
      ],
      ...GLOBAL_FULL,
    ],
  },
  catalog: {
    title: 'catalog: generate offline public-deck bundles and lazy app loaders',
    quickStart: [
      `${RUN} catalog build --snapshot 20261130-120000 --root 99834199 --root 97636594`,
      `${RUN} catalog build --bundle /path/to/full.bundle.json --snapshot <run-id> --root <id>`,
    ],
    full: [
      [
        'DETAILS',
        [
          'Splits a verified ExportBundle by top-level Gizmo root, embeds only the referenced hash-checked',
          'images, and writes imports_gizmo_ai/app-bundles/<snapshot> plus catalog.json.',
          'The generated TypeScript module uses Vite dynamic imports so one root loads only when selected;',
          'the app adds no fetch/XHR code and no Gizmo session is required to use the bundled catalogue.',
        ],
      ],
      ...GLOBAL_FULL,
    ],
  },
  verify: {
    title: 'verify: check a bundle against the schema, counts and media',
    quickStart: [
      'npm run export:verify -- --bundle latest',
      'npm run export:verify -- --bundle latest --min-cards 2000',
      'npm run export:verify -- --bundle latest --expected counts.json   # {"Deck title": 42}',
    ],
    full: [
      [
        'DETAILS',
        [
          'Runs parseBundle + checkBundleIntegrity, then prints per-deck counts, the card type histogram, media',
          'coverage and the unmapped count from the report. Exits 1 on errors or any count mismatch.',
          '--strict also fails on warnings (unmapped items, missing media).',
        ],
      ],
      ...GLOBAL_FULL,
    ],
  },
  config: {
    title: 'config: show or set the Gizmo-specific settings found by recon',
    quickStart: [
      `${RUN} config show`,
      `${RUN} config set apiHosts api.example.com`,
      `${RUN} config set mediaHosts cdn.example.com`,
      `${RUN} config set deckListUrl https://app.gizmo.ai/<my-decks-path>`,
    ],
    full: [
      [
        'KEYS',
        [
          'apiHosts, mediaHosts (hostnames), deckLinkPattern, publicDeckLinkPattern (regex),',
          'deckListUrl, deckMaterialsPath, deckCardsPath and materialLinkPattern. Stored in data/.run/config.json.',
          'Setting a key with no value clears it.',
        ],
      ],
      ...GLOBAL_FULL,
    ],
  },
};

const ANSI = { bold: '\u001b[1m', cyan: '\u001b[1;36m', dim: '\u001b[2m', reset: '\u001b[0m' };

export const colorEnabled = (
  stream: { isTTY?: boolean } = process.stdout,
  env: NodeJS.ProcessEnv = process.env,
): boolean => Boolean(stream.isTTY) && !env['NO_COLOR'];

function usageOf(command: Command | undefined): string {
  if (!command) return 'Usage: gizmo-export <command> [options]';
  return `Usage: gizmo-export ${command.name()} ${command.usage()}`.trim();
}

/** Compact one-page help; `full` adds details, troubleshooting, privacy and exit status. */
export function renderHelp(
  program: Command,
  commandName: string | undefined,
  options: { full: boolean; color: boolean },
): string {
  const paint = (style: keyof typeof ANSI, text: string) =>
    options.color ? `${ANSI[style]}${text}${ANSI.reset}` : text;
  const command = program.commands.find((c) => c.name() === commandName);
  const topic = TOPICS[command ? command.name() : 'main'] as Topic;
  const lines = [
    usageOf(command),
    '',
    paint('cyan', topic.title),
    '',
    paint('bold', 'QUICK START'),
  ];
  topic.quickStart.forEach((line) => lines.push(`  ${line}`));

  const subcommands = (command ?? program).commands;
  if (subcommands.length > 0) {
    lines.push('', paint('bold', command ? 'SUBCOMMANDS' : 'COMMANDS'));
    const width = Math.max(...subcommands.map((c) => c.name().length));
    subcommands.forEach((c) => lines.push(`  ${c.name().padEnd(width)}  ${c.description()}`));
  }

  const flags = (command?.options ?? []).map((o) => [o.flags, o.description] as const);
  const all = [
    ...flags,
    ['-h, --help', 'Show this help (add --full for the full guide)'] as const,
    ['-debug', 'Timings, paths and a log tail on stderr'] as const,
  ];
  const width = Math.max(...all.map(([f]) => f.length));
  lines.push('', paint('bold', 'OPTIONS'));
  all.forEach(([flag, description]) => lines.push(`  ${flag.padEnd(width)}  ${description}`));

  if (options.full) {
    for (const [heading, body] of topic.full) {
      lines.push('', paint('bold', heading));
      body.forEach((line) => lines.push(`  ${line}`));
    }
  } else {
    lines.push(
      '',
      paint('dim', 'Run with -h --full for details, troubleshooting, privacy and exit status.'),
    );
  }
  return `${lines.join('\n')}\n`;
}
