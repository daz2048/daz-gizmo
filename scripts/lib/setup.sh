# Shared setup helpers for ./start-gizmo.sh and ./bootstrap (Bash 3.2+). Source it from the repository root after setting
# script_cmd (for example ./start-gizmo.sh), debug (0 or 1) and force_install (0 or 1).
# shellcheck shell=bash
# shellcheck disable=SC2034,SC2154 # Colours are used and the settings are set by the sourcing scripts.

BOOTSTRAP_VERSION="1.0.0"
stamp_file="node_modules/.julia-studyfox-start-bootstrap"
bootstrap_marker="node_modules/.julia-studyfox-bootstrap.json"

if [[ -t 1 && -z "${NO_COLOR:-}" && "${TERM:-}" != "dumb" ]]; then
  c_reset=$'\033[0m' c_bold=$'\033[1m' c_dim=$'\033[2m'
  c_green=$'\033[1;32m' c_yellow=$'\033[1;33m'
  c_blue=$'\033[1;34m' c_magenta=$'\033[1;35m' c_cyan=$'\033[1;36m'
else
  c_reset='' c_bold='' c_dim='' c_green='' c_yellow='' c_blue='' c_magenta='' c_cyan=''
fi
# stderr can be a terminal while stdout is piped, so it gets its own colour decision.
if [[ -t 2 && -z "${NO_COLOR:-}" && "${TERM:-}" != "dumb" ]]; then
  e_red=$'\033[1;31m' e_dim=$'\033[2m' e_reset=$'\033[0m'
else
  e_red='' e_dim='' e_reset=''
fi

heading() { printf '\n%s>>> %s%s\n' "$c_magenta" "$1" "$c_reset"; }
info() { printf '  %s%-14s%s %s\n' "$c_dim" "$1" "$c_reset" "$2"; }
ok() { printf '  %s✓%s %s\n' "$c_green" "$c_reset" "$1"; }
warn() { printf '  %s!%s %s\n' "$c_yellow" "$c_reset" "$1"; }
step() { printf '  %s…%s %s\n' "$c_blue" "$c_reset" "$1"; }
prompt() { printf '  %s?%s %s ' "$c_yellow" "$c_reset" "$1" >&2; }
debug_log() {
  if [[ $debug -eq 1 ]]; then
    printf '%s[debug +%ss] %s%s\n' "$e_dim" "$SECONDS" "$1" "$e_reset" >&2
  fi
}
die() {
  printf '\n%s✗ %s: %s%s\n' "$e_red" "${script_cmd#./}" "$1" "$e_reset" >&2
  if [[ $debug -eq 0 ]]; then
    printf '  Re-run with %s -debug for timings, paths and log tails.\n' "$script_cmd" >&2
  fi
  exit 1
}

# Sets expected_node and expected_major from .nvmrc.
read_nvmrc() {
  IFS= read -r expected_node <.nvmrc || die "could not read .nvmrc"
  expected_major="${expected_node#v}"
  expected_major="${expected_major%%.*}"
  [[ -n "$expected_major" ]] || die ".nvmrc does not specify a Node version"
}

node_major_of() {
  local version="${1#v}"
  printf '%s' "${version%%.*}"
}

current_node_major() {
  if command -v node >/dev/null 2>&1; then
    node_major_of "$(node --version 2>/dev/null)"
  fi
}

# Selects the Node major from .nvmrc (through nvm when needed), checks the tools and sets node_version.
ensure_node() {
  [[ -n "${expected_major:-}" ]] || read_nvmrc
  if [[ "$(current_node_major)" != "$expected_major" ]]; then
    nvm_dir="${NVM_DIR:-$HOME/.nvm}"
    debug_log "active Node major '$(current_node_major)' differs from .nvmrc; nvm dir: $nvm_dir"
    if [[ -s "$nvm_dir/nvm.sh" ]]; then
      export NVM_DIR="$nvm_dir"
      # nvm is not compatible with nounset.
      set +u
      # shellcheck source=/dev/null
      source "$nvm_dir/nvm.sh"
      if ! nvm use --silent >/dev/null 2>&1; then
        step "installing Node $expected_node with nvm (first run only)"
        nvm install || {
          set -u
          die "nvm could not install Node $expected_node"
        }
        nvm use --silent >/dev/null || {
          set -u
          die "nvm could not select Node $expected_node"
        }
      fi
      set -u
    fi
  fi

  command -v node >/dev/null 2>&1 ||
    die "Node $expected_major.x is required; install nvm (https://github.com/nvm-sh/nvm) and re-run"
  command -v npm >/dev/null 2>&1 || die "npm is required; it ships with Node $expected_major.x"
  node_version="$(node --version)"
  [[ "$(node_major_of "$node_version")" == "$expected_major" ]] ||
    die "Node $expected_major.x is required (found $node_version); install nvm or run 'nvm install && nvm use'"
}

deps_fingerprint() {
  local manifests=(package.json) manifest
  if [[ -f package-lock.json ]]; then manifests+=(package-lock.json); fi
  for manifest in apps/*/package.json packages/*/package.json tools/*/package.json; do
    if [[ -f "$manifest" ]]; then manifests+=("$manifest"); fi
  done
  debug_log "fingerprint inputs: ${manifests[*]}"
  # shellcheck disable=SC2016 # JavaScript template literals, not shell expansions.
  node -e '
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const hash = createHash("sha256");
hash.update(`${process.versions.node.split(".")[0]} ${process.platform} ${process.arch}\n`);
for (const file of process.argv.slice(1)) {
  hash.update(`${file}\n`);
  hash.update(readFileSync(file));
}
process.stdout.write(hash.digest("hex"));
' "${manifests[@]}"
}

# Prints why npm install is needed, or nothing when the dependencies are current. Read-only.
deps_install_reason() {
  if [[ $force_install -eq 1 ]]; then
    printf 'requested with --install'
  elif [[ ! -d node_modules ]]; then
    printf 'node_modules is missing'
  elif [[ ! -f "$stamp_file" ]]; then
    printf 'no bootstrap record yet'
  elif [[ "$(cat "$stamp_file")" != "$(deps_fingerprint)" ]]; then
    printf 'manifests, Node major or platform changed'
  fi
}

# Runs npm install for the given reason and records the fingerprint that start and bootstrap compare against.
install_deps() {
  local tmp_dir install_log install_started
  step "npm install ($1)"
  tmp_dir="${TMPDIR:-/tmp}"
  install_log="$(mktemp "${tmp_dir%/}/julia-studyfox-setup.XXXXXX")"
  debug_log "npm install log: $install_log"
  install_started=$SECONDS
  if ! npm install 2>&1 | tee "$install_log"; then
    if [[ $debug -eq 1 ]]; then
      printf '%s[debug] npm install log tail:%s\n' "$e_dim" "$e_reset" >&2
      tail -n 30 "$install_log" >&2
    fi
    rm -f "$install_log"
    die "npm install failed"
  fi
  rm -f "$install_log"
  # npm install can rewrite package-lock.json, so record the post-install fingerprint.
  deps_fingerprint >"$stamp_file"
  ok "dependencies installed in $((SECONDS - install_started))s"
}

bootstrap_scripts_fingerprint() {
  # shellcheck disable=SC2016 # JavaScript template literals, not shell expansions.
  node -e '
const { createHash } = require("node:crypto");
const { existsSync, readFileSync } = require("node:fs");
const hash = createHash("sha256");
for (const file of process.argv.slice(1)) {
  if (!existsSync(file)) throw new Error(`missing bootstrap input: ${file}`);
  hash.update(`${file}\n`);
  hash.update(readFileSync(file));
}
process.stdout.write(hash.digest("hex"));
' bootstrap scripts/lib/setup.sh scripts/bootstrap/verify-browsers.mjs
}

# Prints "kind|explanation". The state is cheap enough for ./start-gizmo.sh: it reads a marker and recorded paths,
# and never invokes npm, npx, the network, or a browser.
bootstrap_marker_state() {
  local dependency_fingerprint scripts_fingerprint
  if [[ ! -f "$bootstrap_marker" ]]; then
    printf 'new|there is no completed bootstrap record yet'
    return
  fi
  if ! command -v node >/dev/null 2>&1; then
    printf 'repair|Node is not available'
    return
  fi
  if [[ ! -x node_modules/.bin/playwright ]]; then
    printf 'repair|the Playwright command is missing from node_modules'
    return
  fi
  dependency_fingerprint="$(deps_fingerprint)"
  scripts_fingerprint="$(bootstrap_scripts_fingerprint)"
  node - "$bootstrap_marker" "$BOOTSTRAP_VERSION" "$dependency_fingerprint" "$scripts_fingerprint" <<'NODE'
const { existsSync, readFileSync } = require("node:fs");
const [markerFile, version, dependencies, scripts] = process.argv.slice(2);
let marker;
try {
  marker = JSON.parse(readFileSync(markerFile, "utf8"));
} catch {
  console.log("repair|the bootstrap record is unreadable");
  process.exit(0);
}
if (marker.schema !== 1) {
  console.log("update|the bootstrap record uses an older schema");
  process.exit(0);
}
if (marker.bootstrapVersion !== version) {
  console.log(`update|bootstrap ${marker.bootstrapVersion ?? "unknown"} ran before ${version}`);
  process.exit(0);
}
if (marker.platform !== `${process.platform}-${process.arch}`) {
  console.log(`update|the last run used ${marker.platform ?? "another platform"}`);
  process.exit(0);
}
if (marker.dependenciesFingerprint !== dependencies) {
  console.log("update|package manifests or the Node major changed");
  process.exit(0);
}
if (marker.bootstrapFingerprint !== scripts) {
  console.log("update|the bootstrap implementation changed");
  process.exit(0);
}
let installedPlaywright;
try {
  installedPlaywright = JSON.parse(readFileSync("node_modules/playwright-core/package.json", "utf8"))
    .version;
} catch {
  console.log("repair|Playwright metadata is unreadable");
  process.exit(0);
}
if (marker.playwrightVersion !== installedPlaywright) {
  console.log(
    `update|Playwright ${marker.playwrightVersion ?? "unknown"} was recorded before ${installedPlaywright}`,
  );
  process.exit(0);
}
const expected = ["chromium", "firefox", "webkit"];
const missing = [];
for (const name of expected) {
  const dirs = marker.browsers?.[name] ?? [];
  if (!dirs.length || dirs.some((dir) => !existsSync(`${dir}/INSTALLATION_COMPLETE`))) {
    missing.push(name === "chromium" ? "Chromium" : name === "firefox" ? "Firefox" : "WebKit");
  }
}
if (missing.length) {
  console.log(`repair|${missing.join(" and ")} install files are missing or incomplete`);
  process.exit(0);
}
if (process.platform === "linux" && marker.linuxLibrariesVerified !== true) {
  console.log("repair|Playwright Linux libraries have not been verified on this host");
  process.exit(0);
}
console.log("ready|the versioned bootstrap record is current");
NODE
}

# Records the successful browser locations so ./start-gizmo.sh can make a no-network decision later.
write_bootstrap_marker() {
  local playwright_version="$1" browser_rows="$2" linux_libraries_verified="$3"
  mkdir -p node_modules
  node - "$bootstrap_marker" "$BOOTSTRAP_VERSION" "$(deps_fingerprint)" \
    "$(bootstrap_scripts_fingerprint)" "$playwright_version" "$browser_rows" \
    "$linux_libraries_verified" <<'NODE'
const { writeFileSync } = require("node:fs");
const [
  markerFile,
  bootstrapVersion,
  dependenciesFingerprint,
  bootstrapFingerprint,
  playwrightVersion,
  browserRows,
  linuxLibrariesVerified,
] = process.argv.slice(2);
const browsers = {};
for (const row of browserRows.split("\n")) {
  if (!row) continue;
  const [name, dir] = row.split("\t");
  if (!name || !dir) continue;
  (browsers[name] ??= []).push(dir);
}
writeFileSync(
  markerFile,
  `${JSON.stringify(
    {
      schema: 1,
      bootstrapVersion,
      dependenciesFingerprint,
      bootstrapFingerprint,
      playwrightVersion,
      platform: `${process.platform}-${process.arch}`,
      linuxLibrariesVerified: linuxLibrariesVerified === "1",
      browsers,
      completedAt: new Date().toISOString(),
    },
    null,
    2,
  )}\n`,
);
NODE
}

# Each alias has its own managed block, so a user-defined alias can be left alone independently.
select_alias() {
  alias_name="$1"
  if [[ "$alias_name" == "gizmo" ]]; then
    alias_begin="# >>> julia-studyfox alias (managed by ./bootstrap) >>>"
    alias_end="# <<< julia-studyfox alias <<<"
  else
    alias_begin="# >>> julia-studyfox ${alias_name} alias (managed by ./bootstrap) >>>"
    alias_end="# <<< julia-studyfox ${alias_name} alias <<<"
  fi
}
select_alias gizmo

# Prints the startup file for the user's login shell, or nothing for shells this script does not edit.
alias_rc_file() {
  case "$(basename "${SHELL:-}")" in
    zsh) printf '%s/.zshrc' "${ZDOTDIR:-$HOME}" ;;
    bash)
      if [[ "$(uname -s)" == "Darwin" ]]; then printf '%s/.bash_profile' "$HOME"; else printf '%s/.bashrc' "$HOME"; fi
      ;;
  esac
}

alias_line() { printf 'alias %s=%q' "$alias_name" "$repo_root/start-gizmo.sh"; }

# Prints ready, missing, stale, foreign, malformed or unsupported for the selected alias.
alias_state() {
  local rc managed_line
  rc="$(alias_rc_file)"
  if [[ -z "$rc" ]]; then
    printf 'unsupported'
  elif [[ -f "$rc" ]] && grep -qxF "$alias_begin" "$rc"; then
    if ! awk -v b="$alias_begin" -v e="$alias_end" '
      $0 == b { starts++; if (inside || ends) bad = 1; inside = 1 }
      $0 == e { ends++; if (!inside) bad = 1; inside = 0 }
      END { if (starts != 1 || ends != 1 || inside || bad) exit 1 }
    ' "$rc"; then
      printf 'malformed'
      return
    fi
    managed_line="$(awk -v b="$alias_begin" -v e="$alias_end" '$0 == b { on = 1; next } $0 == e { on = 0 } on' "$rc")"
    if [[ "$managed_line" == "$(alias_line)" ]]; then printf 'ready'; else printf 'stale'; fi
  elif [[ -f "$rc" ]] && grep -Eq "^[[:space:]]*alias[[:space:]]+${alias_name}=" "$rc"; then
    printf 'foreign'
  else
    printf 'missing'
  fi
}

# Installs or refreshes the alias and reports what happened; never replaces an alias the user wrote.
ensure_one_alias() {
  local state rc tmp old_line
  state="$(alias_state)"
  rc="$(alias_rc_file)"
  case "$state" in
    ready) ok "all good: ${alias_name} runs $repo_root/start-gizmo.sh ${c_dim}($rc)${c_reset}" ;;
    unsupported)
      warn "alias ${alias_name} not installed: unsupported shell ${SHELL:-unknown}. Add this to your shell startup file:"
      printf '    %s\n' "$(alias_line)"
      ;;
    foreign)
      warn "left alone: $rc already defines its own ${alias_name} alias; use ./start-gizmo.sh from the checkout"
      ;;
    malformed)
      die "the managed ${alias_name} alias block in $rc is malformed; repair its markers before retrying"
      ;;
    missing)
      mkdir -p "$(dirname "$rc")"
      if [[ -s "$rc" ]]; then printf '\n' >>"$rc"; fi
      printf '%s\n%s\n%s\n' "$alias_begin" "$(alias_line)" "$alias_end" >>"$rc"
      ok "added: ${alias_name} runs $repo_root/start-gizmo.sh ${c_dim}($rc)${c_reset}"
      info "This terminal" "run: source $rc ${c_dim}(new terminals have it already)${c_reset}"
      ;;
    stale)
      old_line="$(awk -v b="$alias_begin" -v e="$alias_end" '$0 == b { on = 1; next } $0 == e { on = 0 } on' "$rc")"
      tmp="$(mktemp)"
      ALIAS_LINE="$(alias_line)" awk -v b="$alias_begin" -v e="$alias_end" '
        $0 == b { print; print ENVIRON["ALIAS_LINE"]; skip = 1; next }
        $0 == e { skip = 0 }
        !skip { print }
      ' "$rc" >"$tmp"
      cat "$tmp" >"$rc"
      rm -f "$tmp"
      ok "fixed: ${alias_name} now runs $repo_root/start-gizmo.sh ${c_dim}($rc)${c_reset}"
      info "Was" "${old_line:-(empty block)}"
      info "This terminal" "run: source $rc ${c_dim}(new terminals have it already)${c_reset}"
      ;;
  esac
}

ensure_alias() {
  local name
  for name in gizmo studyfox sf; do
    select_alias "$name"
    ensure_one_alias
  done
}
