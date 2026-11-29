import { CONFIG_KEYS, loadConfig, saveConfig, setConfigValue, type ConfigKey } from '../config.ts';
import { CliError, type CommandEnv } from './shared.ts';

export async function runConfigShow(env: CommandEnv): Promise<void> {
  console.log(`Config file: ${env.paths.configFile}`);
  console.log(JSON.stringify(await loadConfig(env.paths), null, 2));
}

export async function runConfigSet(env: CommandEnv, key: string, values: string[]): Promise<void> {
  if (!(CONFIG_KEYS as readonly string[]).includes(key)) {
    throw new CliError(`Unknown config key "${key}". Keys: ${CONFIG_KEYS.join(', ')}`);
  }
  let next;
  try {
    next = setConfigValue(await loadConfig(env.paths), key as ConfigKey, values);
  } catch (error) {
    throw new CliError(error instanceof Error ? error.message : String(error));
  }
  await saveConfig(env.paths, next);
  console.log(`Saved ${env.paths.configFile}`);
  console.log(JSON.stringify(next, null, 2));
}
