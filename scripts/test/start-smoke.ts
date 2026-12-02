import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { ROOT } from './root.ts';

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('Could not allocate a port');
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

async function waitForApp(url: string, child: ReturnType<typeof spawn>): Promise<void> {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`start-gizmo.sh exited with ${child.exitCode}`);
    try {
      const response = await fetch(url);
      if (response.ok && (await response.text()).includes('Julia Studyfox')) return;
    } catch {
      // The dev server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`The app did not answer at ${url} within 45 seconds`);
}

function stopGroup(child: ReturnType<typeof spawn>): Promise<void> {
  if (child.exitCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL');
      else child.kill('SIGKILL');
    }, 5_000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGTERM');
    else child.kill('SIGTERM');
  });
}

const port = await freePort();
const child = spawn('./start-gizmo.sh', ['--foreground', '--no-alias', '--', '--no-open'], {
  cwd: ROOT,
  detached: process.platform !== 'win32',
  env: {
    ...process.env,
    BROWSER: 'none',
    DAZ_APP_PORT: String(port),
    DAZ_BOOTSTRAP_PROMPT: 'never',
  },
  stdio: ['ignore', 'inherit', 'inherit'],
});

try {
  await waitForApp(`http://localhost:${port}`, child);
  console.log(`start smoke passed on http://localhost:${port}`);
} finally {
  await stopGroup(child);
}
