#!/usr/bin/env bash
# One-command start for the julia-studyfox web app (macOS and Linux, Bash 3.2+).
# Runs the app as a background service that survives closing the terminal; see ./start-gizmo.sh -h.
set -euo pipefail

START_VERSION="2.0.0"
APP_PORT=5173
APP_URL="http://localhost:${APP_PORT}"

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$repo_root"

script_cmd="./start-gizmo.sh"
# shellcheck source=scripts/lib/setup.sh
source scripts/lib/setup.sh

service_main="scripts/dev-service/main.ts"
service_log="data/.run/service/service.log"
debug=0
verbose=0
force_install=0
show_help=0
full_help=0
foreground=0
prepare_only=0
subcommand=""
sub_args=()
dev_args=()

print_help() {
  printf 'Usage: ./start-gizmo.sh [command] [options] [-- vite-options]\n\n'
  printf '%sjulia-studyfox start %s: bootstrap when needed, then run the web app as a background service%s\n\n' \
    "$c_cyan" "$START_VERSION" "$c_reset"
  printf '%sQUICK START%s\n' "$c_bold" "$c_reset"
  printf '  ./start-gizmo.sh                   # check tools, install deps if they changed, run in the background, open %s\n' "$APP_URL"
  printf '  ./start-gizmo.sh status            # is it running, pending restarts, new card files\n'
  printf '  ./start-gizmo.sh logs -f           # follow the service log\n'
  printf '  ./start-gizmo.sh stop              # stop the service\n'
  printf '  ./start-gizmo.sh --foreground      # run attached to this terminal (Ctrl+C stops it)\n'
  printf '  ./start-gizmo.sh -- --no-open      # start without opening a browser\n\n'
  printf '%sCOMMANDS%s\n' "$c_bold" "$c_reset"
  printf '  status | stop | logs [-f] [-n N] | restart (dev server now) | skip (cancel a restart countdown)\n\n'
  printf '%sOPTIONS%s\n' "$c_bold" "$c_reset"
  printf '  --foreground    Do not detach; the service stops with this terminal command\n'
  printf '  --install       Run npm install even when dependencies look current\n'
  printf '  --verbose       Log every watched file decision to %s\n' "$service_log"
  printf '  -v, --version   Print the script version\n'
  printf '  -h, --help      Show this help (add --full for the full guide)\n'
  printf '  -debug          Timings, paths, HTTP and state changes in the log; log tail on failure\n'
  if [[ $full_help -eq 0 ]]; then
    printf '\n%sRun ./start-gizmo.sh -h --full for details, troubleshooting, privacy and exit status.%s\n' \
      "$c_dim" "$c_reset"
    return
  fi
  printf '\n%sDETAILS%s\n' "$c_bold" "$c_reset"
  printf '  Node comes from .nvmrc. If the active Node major differs, nvm selects it and installs it\n'
  printf '  when missing. npm install runs only when node_modules is missing or a package.json,\n'
  printf '  package-lock.json, the Node major or the platform changed since the last bootstrap.\n'
  printf '  The fingerprint lives in %s. The port is fixed because IndexedDB is\n' "$stamp_file"
  printf '  per-origin: another port would open an empty database.\n'
  printf '  The service runs in its own session, so closing the terminal does not stop it. It watches\n'
  printf '  the repository: source edits hot-reload through Vite; a changed package.json, lockfile or\n'
  printf '  Vite/TypeScript config restarts the dev server (running npm install first when needed).\n'
  printf '  Before a restart the web UI shows a 60 second notice with Restart now and Skip buttons\n'
  printf '  (or use ./start-gizmo.sh restart and ./start-gizmo.sh skip). With no UI tab open it restarts right away.\n'
  printf '  New or changed files in data/bundles and data/backups are detected, counted (decks and\n'
  printf '  cards only) and announced in the web UI; nothing is imported without your confirmation.\n'
  printf '  Changes to ./start-gizmo.sh or scripts/dev-service need ./start-gizmo.sh stop && ./start-gizmo.sh to take effect.\n'
  printf '  Environment: DAZ_SERVICE_COUNTDOWN_SECONDS (default 60), BROWSER=none (no browser).\n'
  printf '  Development tooling (Playwright browsers for tests and the exporter) is not part of ./start-gizmo.sh;\n'
  printf '  when its versioned marker is missing, stale or incomplete, ./start-gizmo.sh offers to run ./bootstrap.\n'
  printf '  DAZ_BOOTSTRAP_PROMPT=never suppresses that offer; always forces it for automation tests. The\n'
  printf '  --prepare path used by service restarts never prompts.\n'
  printf '\n%sLOGS%s\n' "$c_bold" "$c_reset"
  printf '  %s (rotated at 5 MB, 3 kept): lifecycle, restarts and their reasons,\n' "$service_log"
  printf '  detected card files, Vite output. --verbose adds each file decision; -debug adds timings,\n'
  printf '  HTTP requests and state changes. Failures say to re-run with -debug.\n'
  printf '\n%sTROUBLESHOOTING%s\n' "$c_bold" "$c_reset"
  printf '  "Node 26.x is required": install nvm (https://github.com/nvm-sh/nvm), then re-run.\n'
  printf '  "port %s is in use": the URL opens, but its owner may not be julia-studyfox.\n' "$APP_PORT"
  printf '  Set BROWSER=none to skip opening a browser; check ./start-gizmo.sh logs for launch errors.\n'
  printf '  Broken dependencies: ./start-gizmo.sh stop, then ./start-gizmo.sh --install, or delete node_modules and re-run.\n'
  printf '  Dev server keeps crashing: ./start-gizmo.sh logs -n 100; the service retries with backoff, then waits\n'
  printf '  for the next file change or ./start-gizmo.sh restart.\n'
  printf '\n%sPRIVACY%s\n' "$c_bold" "$c_reset"
  printf '  The script reads only git metadata and file names/dates; it never prints card content,\n'
  printf '  tokens or cookies; logs hold file names, counts and hashes only. The service listens on\n'
  printf '  127.0.0.1 and accepts only local pages. ./start-gizmo.sh uses npm/nvm only; if you accept the optional\n'
  printf '  bootstrap offer, ./bootstrap may download Playwright browsers and Linux system libraries.\n'
  printf '\n%sEXIT STATUS%s\n' "$c_bold" "$c_reset"
  printf '  0 ok (or Vite exit status in --foreground)\n  1 failure (missing tools, install failure, busy port, bad option)\n  3 status: not running\n'
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -h | --help) show_help=1 ;;
    --full) full_help=1 ;;
    -debug | --debug) debug=1 ;;
    --verbose) verbose=1 ;;
    --foreground) foreground=1 ;;
    --prepare) prepare_only=1 ;;
    --install) force_install=1 ;;
    status | stop | restart | skip | logs)
      if [[ -z "$subcommand" && ${#dev_args[@]} -eq 0 ]]; then
        subcommand="$1"
      else
        dev_args+=("$1")
      fi
      ;;
    -v | --version)
      printf 'julia-studyfox start %s\n' "$START_VERSION"
      exit 0
      ;;
    --)
      shift
      dev_args=("$@")
      break
      ;;
    *)
      if [[ -n "$subcommand" ]]; then sub_args+=("$1"); else dev_args+=("$1"); fi
      ;;
  esac
  shift
done

if [[ $show_help -eq 1 || $full_help -eq 1 ]]; then
  print_help
  exit 0
fi

debug_log "repo: $repo_root"
debug_log "bash: $BASH_VERSION, shell: ${SHELL:-unknown}"

read_nvmrc

service_cmd() {
  DAZ_START_VERSION="$START_VERSION" node "$service_main" "$@"
}

if [[ -n "$subcommand" ]]; then
  ensure_node
  service_cmd "$subcommand" ${sub_args[@]+"${sub_args[@]}"}
  exit $?
fi

printf '%s%s julia-studyfox start %s%s %s(%s)%s\n' \
  "$c_bold" "$c_cyan" "$START_VERSION" "$c_reset" "$c_dim" "$repo_root" "$c_reset"

heading "Repository"
if command -v git >/dev/null 2>&1 && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch="$(git symbolic-ref --quiet --short HEAD 2>/dev/null || true)"
  commit="$(git log -1 --format='%h, %cr' 2>/dev/null || printf 'no commits')"
  [[ -n "$branch" ]] || branch="(detached HEAD)"
  info "Branch" "${c_bold}${branch}${c_reset}"
  info "Commit" "$commit"

  if upstream="$(git rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>/dev/null)"; then
    counts="$(git rev-list --left-right --count "${upstream}...HEAD" 2>/dev/null || printf '0 0')"
    read -r behind ahead <<<"$counts"
    if [[ "$behind" == 0 && "$ahead" == 0 ]]; then
      info "Upstream" "$upstream, up to date ${c_dim}(as of last fetch)${c_reset}"
    else
      info "Upstream" "$upstream, ${c_yellow}${ahead} ahead, ${behind} behind${c_reset} ${c_dim}(as of last fetch)${c_reset}"
    fi
  else
    info "Upstream" "${c_dim}none${c_reset}"
  fi

  staged=0 changed=0 untracked=0
  while IFS= read -r line; do
    case "$line" in
      '??'*) untracked=$((untracked + 1)) ;;
      *)
        if [[ "${line:0:1}" != " " ]]; then staged=$((staged + 1)); fi
        if [[ "${line:1:1}" != " " ]]; then changed=$((changed + 1)); fi
        ;;
    esac
  done < <(git status --porcelain 2>/dev/null)
  if [[ $((staged + changed + untracked)) -eq 0 ]]; then
    info "Worktree" "${c_green}clean${c_reset}"
  else
    info "Worktree" "${c_yellow}dirty${c_reset}: $staged staged, $changed modified, $untracked untracked"
  fi
else
  warn "not a git checkout (or git is not installed)"
fi

heading "Requirements"
info "System" "$(uname -s) $(uname -m)"
ensure_node
info "Node" "$node_version ${c_dim}($(command -v node))${c_reset}"
info "npm" "$(npm --version)"
app_version="$(node -p 'require("./package.json").version' 2>/dev/null || printf 'unknown')"
info "App version" "$app_version"

bootstrap_prompt_mode() {
  case "${DAZ_BOOTSTRAP_PROMPT:-auto}" in
    auto)
      [[ -t 0 && -t 1 && -z "${CI:-}" ]]
      ;;
    always) return 0 ;;
    never) return 1 ;;
    *) die "DAZ_BOOTSTRAP_PROMPT must be auto, always or never" ;;
  esac
}

offer_bootstrap() {
  local state state_kind reason answer
  local bootstrap_args=()
  [[ $prepare_only -eq 0 ]] || return 0
  state="$(bootstrap_marker_state)"
  state_kind="${state%%|*}"
  reason="${state#*|}"
  [[ "$state_kind" != "ready" ]] || return 0

  heading "Development tools"
  warn "bootstrap $state_kind: $reason"
  info "Includes" "Chromium, Firefox and WebKit for tests and the Gizmo exporter"
  if ! bootstrap_prompt_mode; then
    info "Later" "./bootstrap ${c_dim}(DAZ_BOOTSTRAP_PROMPT=never or no terminal; app start continues)${c_reset}"
    return 0
  fi

  prompt "Run ./bootstrap now? Firefox and WebKit downloads may be several hundred MB [y/N]"
  IFS= read -r answer || answer=n
  case "$answer" in
    [yY] | [yY][eE][sS]) ;;
    *) info "Skipped" "run ./bootstrap when you want browser tests or cross-browser checks"; return 0 ;;
  esac

  if [[ $debug -eq 1 ]]; then bootstrap_args+=(--debug); fi
  if [[ $force_install -eq 1 ]]; then bootstrap_args+=(--install); fi
  ./bootstrap ${bootstrap_args[@]+"${bootstrap_args[@]}"} ||
    die "developer bootstrap failed; app start stopped"
  force_install=0
}

offer_bootstrap

# Opens the app in the default browser; used when the service is already up and for a busy port.
open_browser() {
  [[ "${BROWSER:-}" != "none" ]] || return 0
  case "$(uname -s)" in
    Darwin) browser_opener=open ;;
    Linux) browser_opener=xdg-open ;;
    *) browser_opener='' ;;
  esac
  if [[ -z "$browser_opener" ]] || ! command -v "$browser_opener" >/dev/null 2>&1 ||
    ! "$browser_opener" "$APP_URL"; then
    printf '  Could not open %s in the default browser.\n' "$APP_URL" >&2
    debug_log "browser opener: ${browser_opener:-unavailable}"
  fi
}

if [[ $prepare_only -eq 0 ]] && service_cmd status --quiet; then
  heading "Web app"
  ok "already running ${c_dim}(./start-gizmo.sh status, ./start-gizmo.sh logs -f, ./start-gizmo.sh stop)${c_reset}"
  info "URL" "${c_bold}${c_cyan}${APP_URL}${c_reset}"
  if [[ $force_install -eq 1 ]]; then
    warn "--install ignored: run ./start-gizmo.sh stop first, then ./start-gizmo.sh --install"
  fi
  if [[ ${#dev_args[@]} -eq 0 ]]; then open_browser; fi
  exit 0
fi

heading "Dependencies"
install_reason="$(deps_install_reason)"
if [[ -n "$install_reason" ]]; then
  install_deps "$install_reason"
else
  ok "dependencies are current ${c_dim}(skipped npm install; use --install to force)${c_reset}"
fi

if [[ $prepare_only -eq 1 ]]; then
  exit 0
fi

heading "Data"
latest_backup="$(
  # shellcheck disable=SC2016 # JavaScript template literals, not shell expansions.
  node -e '
const { readdirSync, statSync } = require("node:fs");
const dir = "data/backups";
let latest;
try {
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    const mtime = statSync(`${dir}/${name}`).mtimeMs;
    if (!latest || mtime > latest.mtime) latest = { name, mtime };
  }
} catch {}
if (latest) process.stdout.write(`${latest.name}\t${Math.floor((Date.now() - latest.mtime) / 86400000)}`);
'
)"
if [[ -z "$latest_backup" ]]; then
  warn "no backup in data/backups yet (Settings → Export backup)"
else
  backup_name="${latest_backup%%$'\t'*}"
  backup_age="${latest_backup##*$'\t'}"
  if [[ "$backup_age" -gt 7 ]]; then
    warn "latest backup $backup_name is ${backup_age} days old (Settings → Export backup)"
  else
    ok "latest backup $backup_name (${backup_age} days old)"
  fi
fi

heading "Web app"
if [[ ${#dev_args[@]} -eq 0 ]]; then
  if ! node -e '
const server = require("node:net").createServer();
server.once("error", () => process.exit(1));
server.listen(Number(process.argv[1]), "localhost", () => server.close(() => process.exit(0)));
' "$APP_PORT"; then
    open_browser
    die "port $APP_PORT is in use; its owner may not be julia-studyfox ($APP_URL)"
  fi
  info "URL" "${c_bold}${c_cyan}${APP_URL}${c_reset}"
else
  info "Vite options" "${dev_args[*]}"
fi

open_requested=0
if [[ ${#dev_args[@]} -eq 0 ]]; then
  dev_args=(--open)
else
  for arg in "${dev_args[@]}"; do
    case "$arg" in
      --open | --open=* | --no-open) open_requested=1 ;;
    esac
  done
  if [[ $open_requested -eq 0 ]]; then
    dev_args=(--open "${dev_args[@]}")
  fi
fi
# Vite otherwise prefers a running Chromium browser over the macOS default.
if [[ "$(uname -s)" == "Darwin" && -z "${BROWSER:-}" ]]; then
  export BROWSER=open
fi

service_flags=()
if [[ $verbose -eq 1 ]]; then service_flags+=(--verbose); fi
if [[ $debug -eq 1 ]]; then service_flags+=(--debug); fi

if [[ $foreground -eq 1 ]]; then
  info "Stop" "Ctrl+C"
  info "Log" "$service_log"
  debug_log "exec: node $service_main run --foreground ${service_flags[*]-} -- ${dev_args[*]}"
  printf '\n'
  DAZ_START_VERSION="$START_VERSION" exec node "$service_main" run --foreground \
    ${service_flags[@]+"${service_flags[@]}"} -- "${dev_args[@]}"
fi

debug_log "launch: node $service_main launch ${service_flags[*]-} -- ${dev_args[*]}"
printf '  %s…%s starting the service in the background\n' "$c_blue" "$c_reset"
service_cmd launch ${service_flags[@]+"${service_flags[@]}"} -- "${dev_args[@]}" ||
  die "the service did not start; see $service_log"
ok "running in the background; closing this terminal will not stop it"
info "Stop" "./start-gizmo.sh stop"
info "Status" "./start-gizmo.sh status"
info "Logs" "./start-gizmo.sh logs -f   ${c_dim}($service_log)${c_reset}"
