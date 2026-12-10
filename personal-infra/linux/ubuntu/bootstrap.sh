#!/usr/bin/env bash
# Ubuntu (24.04 LTS) host bootstrap, for a single machine or VM when Ansible isn't used yet.
# Ansible (../../ansible) does the same baseline for many hosts; keep the two in step.
#
# Idempotent: re-run any time; what's already done is skipped. No secrets, no sign-ins.
#
#   sudo ./bootstrap.sh                 # base only
#   sudo ./bootstrap.sh docker          # base + chosen modules
#   ./bootstrap.sh --check              # report what's there; change nothing (no sudo needed)
#
# Modules: docker  tailscale
# Base: apt updates, common tools, unattended security upgrades, ufw (SSH allowed), SSH password login off.

set -uo pipefail

CHECK_ONLY=0
MODULES=()
for a in "$@"; do
  case "$a" in
    --check) CHECK_ONLY=1 ;;
    docker|tailscale) MODULES+=("$a") ;;
    -h|--help) sed -n '2,13p' "$0"; exit 0 ;;
    *) echo "Unknown argument: $a" >&2; exit 2 ;;
  esac
done

FAILED=(); MANUAL=()
ok()     { printf '  \033[32mok\033[0m       %s\n' "$1"; }
did()    { printf '  \033[34mchanged\033[0m  %s\n' "$1"; }
fail()   { FAILED+=("$1"); printf '  \033[31mFAILED\033[0m   %s\n' "$1"; }
missing(){ FAILED+=("$1 (missing)"); printf '  \033[33mmissing\033[0m  %s\n' "$1"; }
manual() { MANUAL+=("$1"); }
has()    { command -v "$1" >/dev/null 2>&1; }
section(){ printf '\n== %s\n' "$1"; }
pkg_ok() { dpkg-query -W -f='${Status}' "$1" 2>/dev/null | grep -q "install ok installed"; }

section "Preflight"
. /etc/os-release 2>/dev/null || { echo "Can't read /etc/os-release." >&2; exit 1; }
[ "${ID:-}" = "ubuntu" ] || echo "  warning: written for Ubuntu, found ${ID:-unknown}"
ok "${PRETTY_NAME:-Linux} on $(uname -m)"
if [ $CHECK_ONLY = 0 ] && [ "$(id -u)" -ne 0 ]; then echo "Run with sudo (or use --check)." >&2; exit 1; fi

# ---------- base packages ----------
section "Base packages"
BASE_PKGS=(ca-certificates curl git jq ripgrep htop unattended-upgrades ufw fail2ban qemu-guest-agent)
MISSING_PKGS=()
for p in "${BASE_PKGS[@]}"; do pkg_ok "$p" || MISSING_PKGS+=("$p"); done
if [ ${#MISSING_PKGS[@]} -eq 0 ]; then ok "all base packages"
elif [ $CHECK_ONLY = 1 ]; then for p in "${MISSING_PKGS[@]}"; do missing "$p"; done
else
  if apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -y -q "${MISSING_PKGS[@]}"; then did "installed ${MISSING_PKGS[*]}"
  else fail "apt install ${MISSING_PKGS[*]}"; fi
fi

# ---------- unattended security upgrades ----------
section "Automatic security updates"
AUTO=/etc/apt/apt.conf.d/20auto-upgrades
WANT_AUTO=$'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";'
if [ -f "$AUTO" ] && [ "$(cat "$AUTO")" = "$WANT_AUTO" ]; then ok "unattended-upgrades enabled"
elif [ $CHECK_ONLY = 1 ]; then missing "unattended-upgrades not enabled"
else printf '%s\n' "$WANT_AUTO" > "$AUTO" && did "unattended-upgrades enabled" || fail "write $AUTO"; fi

# ---------- SSH: keys only ----------
section "SSH"
SSHD_DROPIN=/etc/ssh/sshd_config.d/10-hardening.conf
WANT_SSHD=$'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin no'
if [ -f "$SSHD_DROPIN" ] && [ "$(cat "$SSHD_DROPIN")" = "$WANT_SSHD" ]; then ok "password login off, root login off"
elif [ $CHECK_ONLY = 1 ]; then missing "SSH hardening drop-in"
else
  # Refuse to lock you out: only turn passwords off if some user has an authorized key.
  if compgen -G "/home/*/.ssh/authorized_keys" >/dev/null || [ -s /root/.ssh/authorized_keys ]; then
    printf '%s\n' "$WANT_SSHD" > "$SSHD_DROPIN" && sshd -t && systemctl reload ssh && did "password login off, root login off" || fail "sshd hardening"
  else
    fail "no authorized_keys found: SSH password login left on"
    manual "Add your SSH public key to ~/.ssh/authorized_keys, then re-run"
  fi
fi

# ---------- firewall ----------
section "Firewall (ufw)"
if has ufw && ufw status 2>/dev/null | grep -q "Status: active"; then ok "ufw active"
elif [ $CHECK_ONLY = 1 ]; then missing "ufw not active"
elif has ufw; then
  ufw default deny incoming >/dev/null && ufw default allow outgoing >/dev/null && ufw allow OpenSSH >/dev/null \
    && ufw --force enable >/dev/null && did "ufw on: deny incoming except SSH" || fail "ufw"
else fail "ufw not installed"; fi

# ---------- docker (module) ----------
if [[ " ${MODULES[*]} " == *" docker "* ]]; then
  section "Docker Engine (from Docker's apt repository)"
  if has docker && docker compose version >/dev/null 2>&1; then ok "$(docker --version)"
  elif [ $CHECK_ONLY = 1 ]; then missing "docker + compose plugin"
  else
    install -m 0755 -d /etc/apt/keyrings
    if curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc \
      && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" > /etc/apt/sources.list.d/docker.list \
      && apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
    then did "docker installed"; manual "Add your user to the docker group only if you accept that it's root-equivalent: sudo usermod -aG docker \$USER"
    else fail "docker install"; fi
  fi
fi

# ---------- tailscale (module) ----------
if [[ " ${MODULES[*]} " == *" tailscale "* ]]; then
  section "Tailscale"
  if has tailscale; then ok "tailscale $(tailscale version 2>/dev/null | head -1)"
  elif [ $CHECK_ONLY = 1 ]; then missing "tailscale"
  else
    install -m 0755 -d /usr/share/keyrings
    if curl -fsSL "https://pkgs.tailscale.com/stable/ubuntu/${VERSION_CODENAME}.noarmor.gpg" -o /usr/share/keyrings/tailscale-archive-keyring.gpg \
      && curl -fsSL "https://pkgs.tailscale.com/stable/ubuntu/${VERSION_CODENAME}.tailscale-keyring.list" -o /etc/apt/sources.list.d/tailscale.list \
      && apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -y -q tailscale
    then did "tailscale installed"
    else fail "tailscale install"; fi
  fi
  manual "Join the tailnet with this host's tier tag: sudo tailscale up --ssh --advertise-tags=tag:<tier>"
fi

# ---------- summary ----------
section "Summary"
if [ ${#MANUAL[@]} -gt 0 ]; then echo "Manual steps:"; for m in "${MANUAL[@]}"; do echo "  - $m"; done; fi
if [ ${#FAILED[@]} -gt 0 ]; then echo "Problems:"; for f in "${FAILED[@]}"; do echo "  - $f"; done; exit 1; fi
echo "All done."
