#!/usr/bin/env bash
# Mac mini (Apple Silicon) development/automation server bootstrap.
#
# Idempotent: re-run any time; installed items are skipped. No secrets; nothing is signed in for you.
# Core tools always; everything else is opt-in by module so you install only what you need now.
#
#   ./bootstrap.sh                 # core only
#   ./bootstrap.sh dotnet mobile   # core + chosen modules
#   ./bootstrap.sh --check         # report what is installed/missing; change nothing
#   ./bootstrap.sh all             # every module
#
# Modules: dotnet  mobile  android  containers  postgres  tailscale  ollama
# Manual steps (logins, licences, permissions) are printed at the end, never automated.

set -uo pipefail

CHECK_ONLY=0
MODULES=()
for a in "$@"; do
  case "$a" in
    --check) CHECK_ONLY=1 ;;
    all) MODULES=(dotnet mobile android containers postgres tailscale ollama) ;;
    dotnet|mobile|android|containers|postgres|tailscale|ollama) MODULES+=("$a") ;;
    -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
    *) echo "Unknown argument: $a" >&2; exit 2 ;;
  esac
done

OK=(); INSTALLED=(); FAILED=(); MANUAL=()
ok()     { OK+=("$1"); printf '  \033[32mok\033[0m       %s\n' "$1"; }
did()    { INSTALLED+=("$1"); printf '  \033[34minstalled\033[0m %s\n' "$1"; }
fail()   { FAILED+=("$1"); printf '  \033[31mFAILED\033[0m   %s\n' "$1"; }
missing(){ FAILED+=("$1 (missing)"); printf '  \033[33mmissing\033[0m  %s\n' "$1"; }
manual() { MANUAL+=("$1"); }
has()    { command -v "$1" >/dev/null 2>&1; }
section(){ printf '\n== %s\n' "$1"; }

# ---------- preflight ----------
section "Preflight"
[ "$(uname -s)" = "Darwin" ] || { echo "This script is for macOS." >&2; exit 1; }
[ "$(uname -m)" = "arm64" ] || echo "  warning: not Apple Silicon ($(uname -m)); paths below assume /opt/homebrew"
[ "$(id -u)" -ne 0 ] || { echo "Run as your normal user, not root (Homebrew refuses root)." >&2; exit 1; }
ok "macOS $(sw_vers -productVersion) on $(uname -m)"

# ---------- Xcode Command Line Tools ----------
section "Xcode Command Line Tools"
if xcode-select -p >/dev/null 2>&1; then ok "Command Line Tools ($(xcode-select -p))"
elif [ $CHECK_ONLY = 1 ]; then missing "Xcode Command Line Tools"
else
  xcode-select --install >/dev/null 2>&1 || true
  fail "Command Line Tools: a macOS dialog was opened; finish it, then re-run this script"
  manual "Finish the Command Line Tools installer dialog, then re-run ./bootstrap.sh"
  # Homebrew needs them; stop here rather than cascade failures.
  printf '\nStopping until the Command Line Tools are installed.\n'; exit 1
fi

# ---------- Homebrew ----------
section "Homebrew"
if ! has brew && [ -x /opt/homebrew/bin/brew ]; then eval "$(/opt/homebrew/bin/brew shellenv)"; fi
if has brew; then ok "Homebrew $(brew --version | head -1 | awk '{print $2}')"
elif [ $CHECK_ONLY = 1 ]; then missing "Homebrew"
else
  echo "  Installing Homebrew (it will ask for your password)…"
  if NONINTERACTIVE=1 /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"; then
    eval "$(/opt/homebrew/bin/brew shellenv)"; did "Homebrew"
    grep -q 'brew shellenv' "$HOME/.zprofile" 2>/dev/null || echo 'eval "$(/opt/homebrew/bin/brew shellenv)"' >> "$HOME/.zprofile"
  else fail "Homebrew install"; printf '\nHomebrew is required; stopping.\n'; exit 1; fi
fi

# brew helpers: formula or cask, idempotent
brew_formula() { # name [command-to-check]
  local f="$1" cmd="${2:-$1}"
  if has "$cmd" || brew list --formula "$f" >/dev/null 2>&1; then ok "$f"
  elif [ $CHECK_ONLY = 1 ]; then missing "$f"
  elif brew install "$f" >/dev/null 2>&1; then did "$f"
  else fail "brew install $f"; fi
}
brew_cask() { # cask [app-or-command-to-check]
  local c="$1" chk="${2:-}"
  if brew list --cask "$c" >/dev/null 2>&1 || { [ -n "$chk" ] && { has "$chk" || [ -d "/Applications/$chk.app" ]; }; }; then ok "$c"
  elif [ $CHECK_ONLY = 1 ]; then missing "$c"
  elif brew install --cask "$c" >/dev/null 2>&1; then did "$c"
  else fail "brew install --cask $c"; fi
}

# ---------- Core ----------
section "Core: git, GitHub CLI, utilities"
brew_formula git
brew_formula gh
brew_formula jq
brew_formula ripgrep rg
brew_formula gitleaks
brew_formula fnm

section "Core: Node.js (via fnm) — LTS 22, matching Intake Grid CI"
if has fnm; then
  eval "$(fnm env --shell bash)"
  if fnm list 2>/dev/null | grep -q 'v22\.'; then ok "Node 22 ($(fnm exec --using=22 node -v 2>/dev/null))"
  elif [ $CHECK_ONLY = 1 ]; then missing "Node 22"
  elif fnm install 22 >/dev/null 2>&1 && fnm default 22; then did "Node 22"
  else fail "fnm install 22"; fi
  grep -q 'fnm env' "$HOME/.zshrc" 2>/dev/null || { [ $CHECK_ONLY = 1 ] || echo 'eval "$(fnm env --use-on-cd --shell zsh)"' >> "$HOME/.zshrc"; }
fi

section "Core: Claude Code"
if has claude; then ok "Claude Code ($(claude --version 2>/dev/null | head -1))"
elif [ $CHECK_ONLY = 1 ]; then missing "Claude Code"
else brew_cask claude-code claude; fi
manual "Sign in: 'gh auth login' (GitHub) and 'claude' (Claude Code) — interactive, run them yourself"

# ---------- Modules ----------
for m in "${MODULES[@]:-}"; do
  [ -n "$m" ] || continue
  case "$m" in
  dotnet)
    section ".NET SDK"
    brew_cask dotnet-sdk dotnet
    has dotnet && ok "dotnet SDKs: $(dotnet --list-sdks 2>/dev/null | awk '{print $1}' | tr '\n' ' ')"
    ;;
  mobile)
    section "Expo / React Native (iOS side)"
    brew_formula watchman
    brew_formula cocoapods pod
    if [ -d /Applications/Xcode.app ]; then ok "Xcode.app"
    else missing "Xcode.app"; manual "Install Xcode from the App Store (≈15 GB; needs your Apple ID), then: sudo xcodebuild -license accept && xcodebuild -runFirstLaunch"; fi
    manual "Expo: 'npx expo login' and (for cloud builds) 'npx eas-cli@latest login' — no global install needed"
    manual "iPhone testing: enable Developer Mode on the iPhone 16e; pair it in Xcode → Devices (needs a free or paid Apple Developer account)"
    ;;
  android)
    section "Android tooling"
    brew_cask zulu@17               # JDK 17 (no command check: macOS ships a /usr/bin/java stub), as used by the Intake Grid APK workflow
    brew_cask android-commandlinetools sdkmanager
    manual "Android SDK licences are yours to accept: 'sdkmanager --licenses', then 'sdkmanager \"platform-tools\" \"platforms;android-36\" \"build-tools;36.0.0\"' (match the versions your Expo SDK requires)"
    manual "Set ANDROID_HOME=/opt/homebrew/share/android-commandlinetools in ~/.zshrc; enable USB debugging on the Android phone and accept the RSA prompt"
    manual "Optional: Android Studio ('brew install --cask android-studio') only if you want the emulator/GUI"
    ;;
  containers)
    section "Containers (Colima: free, headless Docker-compatible runtime)"
    brew_formula colima
    brew_formula docker
    brew_formula docker-compose
    if [ $CHECK_ONLY = 0 ] && has colima && ! colima status >/dev/null 2>&1; then
      colima start --cpu 4 --memory 8 >/dev/null 2>&1 && did "colima VM started" || fail "colima start"
    fi
    manual "To start Colima at login: 'brew services start colima'"
    ;;
  postgres)
    section "PostgreSQL 16 (local, disposable test databases)"
    brew_formula postgresql@16 /opt/homebrew/opt/postgresql@16/bin/psql
    brew_formula libpq /opt/homebrew/opt/libpq/bin/pg_dump   # newest client tools; pg_dump must be >= Neon's PG 18
    manual "Start it with 'brew services start postgresql@16'; create a test role for NUTRIPLAN_TEST_DB (local only, never production)"
    ;;
  tailscale)
    section "Tailscale (private remote access)"
    brew_formula tailscale
    manual "Tailscale headless: 'sudo brew services start tailscale' then 'sudo tailscale up --ssh' and approve the device in the admin console (or install the Mac app instead and enable 'Run unattended')"
    ;;
  ollama)
    section "Ollama (optional local models)"
    brew_formula ollama
    manual "Ollama: 'brew services start ollama'; pull a model only when you need one (e.g. 'ollama pull qwen2.5-coder:7b' ≈ 5 GB)"
    ;;
  esac
done

# ---------- Always-on server settings (reported, not changed) ----------
section "Always-on settings (check only)"
if pmset -g 2>/dev/null | awk '$1=="sleep"{exit ($2==0)?0:1}'; then ok "system sleep disabled"
else manual "Keep the Mac awake: 'sudo pmset -a sleep 0 disksleep 0 autorestart 1 womp 1' (or System Settings → Energy)"; fi
if fdesetup status 2>/dev/null | grep -q "On"; then ok "FileVault on"
else manual "Turn on FileVault (System Settings → Privacy & Security). Note: after a power cut it waits at the unlock screen"; fi
manual "Create a separate standard macOS user (e.g. 'agent') for unattended agent runs — see ../04-agent-workflow.md"

# ---------- Summary ----------
printf '\n================ Summary ================\n'
printf 'ok: %d   installed now: %d   failed/missing: %d\n' "${#OK[@]}" "${#INSTALLED[@]}" "${#FAILED[@]}"
if [ ${#FAILED[@]} -gt 0 ]; then printf '\nFailed or missing:\n'; printf '  - %s\n' "${FAILED[@]}"; fi
if [ ${#MANUAL[@]} -gt 0 ]; then printf '\nManual steps (need you: sign-in, licence, permission):\n'; printf '  - %s\n' "${MANUAL[@]}"; fi
[ ${#FAILED[@]} -eq 0 ]
