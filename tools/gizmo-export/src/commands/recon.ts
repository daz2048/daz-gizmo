import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { waitForEnterOrClose } from '../browser.ts';
import { RawStore } from '../capture.ts';
import { APP_HOST, normalizeHost, type GizmoConfig } from '../config.ts';
import { newRunId } from '../paths.ts';
import { scanForLeaks } from '../redact.ts';
import { ReconAggregator, type EndpointSummary } from '../recon/aggregate.ts';
import { renderReconMarkdown } from '../recon/markdown.ts';
import { openSession } from './session.ts';
import { SET_API_HOSTS_HINT, liveCounter, printRequestSummary, type CommandEnv } from './shared.ts';

export interface ReconOptions {
  /** Hosts for this run only; persist them with `config set apiHosts`. */
  apiHosts: string[];
  docsOut?: string;
  /** Opt-in: abort non-GET and off-allowlist XHR/fetch requests made by the page. */
  strictGuard?: boolean;
}

function printFindings(endpoints: EndpointSummary[]): void {
  console.log(`\nEndpoints (${endpoints.length}):`);
  for (const e of endpoints) {
    const statuses = Object.entries(e.statuses)
      .map(([s, n]) => `${s}x${n}`)
      .join(' ');
    console.log(`  ${e.method} ${e.pattern}  [${statuses}]`);
    const f = e.findings;
    if (f.paginationKeys.size)
      console.log(`      pagination: ${[...f.paginationKeys].sort().join(', ')}`);
    if (f.deckLikeArrays.size)
      console.log(`      deck-like arrays: ${[...f.deckLikeArrays].sort().join(', ')}`);
    if (f.cardLikeArrays.size)
      console.log(`      card-like arrays: ${[...f.cardLikeArrays].sort().join(', ')}`);
    if (f.imageFields.size) {
      console.log(`      image URL fields: ${[...f.imageFields].sort().join(', ')}`);
      console.log(`      image hosts: ${[...f.imageHosts].sort().join(', ')}`);
    }
  }
}

export async function runRecon(
  env: CommandEnv,
  config: GizmoConfig,
  options: ReconOptions,
): Promise<void> {
  const apiHosts = options.apiHosts.length ? options.apiHosts.map(normalizeHost) : config.apiHosts;
  const effective: GizmoConfig = { ...config, apiHosts };
  const discovery = apiHosts.length === 0;
  const runId = newRunId();
  const store = discovery
    ? undefined
    : await RawStore.open(join(env.paths.reconRawDir, runId), runId, 'recon');
  const aggregate = new ReconAggregator(effective);
  const counter = liveCounter('responses recorded');
  let recorded = 0;

  const session = await openSession(env, effective, {
    sink: async (capture) => {
      const isNew = aggregate.add(capture);
      await store?.write(capture);
      recorded += 1;
      if (isNew) console.log(`\n  + new endpoint: ${capture.method} ${capture.pattern}`);
      counter(recorded);
    },
    nextSeq: () => store?.allocateSeq() ?? 0,
    observe: (observed) => aggregate.addObserved(observed),
    strictGuard: Boolean(options.strictGuard),
  });

  if (options.strictGuard) {
    console.log(
      '--strict-guard: non-GET and off-allowlist XHR/fetch requests are aborted; the app may not fully work.',
    );
  } else {
    console.log('Observe-only: the app runs like a normal browser session; nothing is blocked.');
  }
  if (discovery) {
    console.log('No API host configured: discovery pass (no response bodies are recorded).');
  } else {
    console.log(`Recording JSON responses from: ${apiHosts.join(', ')}`);
  }
  console.log('In the browser: open My Decks, then open 1-2 of your decks and scroll their cards.');
  console.log('Press Enter here (or close the browser) when done. Nothing is clicked for you.\n');
  await session.goto(`https://${APP_HOST}`).catch((error: unknown) => {
    if (!session.killSwitch.tripped) throw error;
  });

  await waitForEnterOrClose(session.context, session.killSwitch);
  await session.close();
  await store?.finish(session.killSwitch.reason);
  if (process.stdout.isTTY) process.stdout.write('\n');

  if (session.killSwitch.tripped) process.exitCode = 2;
  printFindings(aggregate.endpoints());

  const candidates = aggregate.candidateApiHosts();
  if (discovery || candidates.length > 0) {
    console.log('\nHosts the page called with XHR/fetch (most calls first):');
    for (const h of aggregate.hosts()) {
      const note = h.likelyThirdParty ? '  (likely third-party analytics)' : '';
      console.log(`  ${h.host}  x${h.count}  ${h.methods.join('/')}${note}`);
    }
    if (candidates.length > 0) {
      console.log('\nPick the host(s) that serve your deck/card JSON, then either re-run');
      console.log('  recon --api-host <host>   (this run only)');
      console.log('or persist them for recon/extract/media:');
      console.log(`  ${SET_API_HOSTS_HINT}`);
      console.log('(use app.gizmo.ai itself if the API is same-origin)');
    }
  }
  printRequestSummary(session);

  if (!store || aggregate.endpoints().length === 0) {
    if (!discovery) console.log('\nNo JSON responses captured; no docs written.');
    return;
  }
  console.log(`\nRedacted raw captures (gitignored): ${store.dir}`);
  const markdown = renderReconMarkdown(
    aggregate.endpoints(),
    aggregate.hosts(),
    new Date().toISOString().slice(0, 10),
    session.nonGet.entries(),
  );
  const leaks = scanForLeaks(markdown);
  if (leaks.length > 0) {
    const fallback = join(store.dir, 'network-shapes.md');
    await writeFile(fallback, markdown, 'utf8');
    console.log(`NOT writing docs: possible ${leaks.join(', ')} in the shapes output.`);
    console.log(`Review ${fallback}, fix redaction, and re-run.`);
    process.exitCode = 1;
    return;
  }
  const docsFile = options.docsOut ?? env.paths.reconDocFile;
  await mkdir(dirname(docsFile), { recursive: true });
  await writeFile(docsFile, markdown, 'utf8');
  console.log(`Shapes written to ${docsFile} (tracked: review the diff before committing).`);
}
