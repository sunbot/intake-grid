#!/usr/bin/env bash
# Repo checks. Each one is skipped, with a note, if its tool isn't installed.
#   scripts/check.sh            # run everything available
#   STRICT=1 scripts/check.sh   # also fail when a tool is missing
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

FAILED=0
STRICT="${STRICT:-0}"
have() { command -v "$1" >/dev/null 2>&1; }
step() { printf '\n== %s\n' "$1"; }
skip() {
  echo "skipped: $1 isn't installed"
  if [ "$STRICT" = 1 ]; then FAILED=1; fi
}
run() { "$@" || FAILED=1; }

step "shellcheck"
if have shellcheck; then
  mapfile -t SH < <(git ls-files -co --exclude-standard '*.sh')
  run shellcheck -x -S warning "${SH[@]}"
else skip shellcheck; fi

step "yamllint"
if have yamllint; then run yamllint -s .; else skip yamllint; fi

step "docker compose config"
if have docker && docker compose version >/dev/null 2>&1; then
  while IFS= read -r f; do
    dir=$(dirname "$f")
    envf="$dir/.env.example"
    args=(--project-directory "$dir" -f "$f")
    [ -f "$envf" ] && args+=(--env-file "$envf")
    if docker compose "${args[@]}" config --quiet; then echo "ok: $f"; else echo "FAIL: $f"; FAILED=1; fi
  done < <(git ls-files -co --exclude-standard '*compose.yaml' '*compose.yml')
else skip "docker compose"; fi

step "ansible syntax"
if have ansible-playbook; then
  (cd ansible && ANSIBLE_INVENTORY=inventory/hosts.example.yml ansible-playbook --syntax-check playbooks/site.yml) || FAILED=1
else skip ansible-playbook; fi

step "terraform / tofu validate"
TF=""; have tofu && TF=tofu; [ -z "$TF" ] && have terraform && TF=terraform
if [ -n "$TF" ]; then
  for d in terraform/*/; do
    (cd "$d" && "$TF" init -backend=false -input=false >/dev/null && "$TF" fmt -check && "$TF" validate) || FAILED=1
  done
else skip "tofu/terraform"; fi

step "kubernetes manifests"
if have kubectl; then
  run kubectl kustomize kubernetes/apps/hello >/dev/null && echo "ok: kubernetes/apps/hello"
else skip kubectl; fi

step "secret scan"
if have gitleaks; then
  run gitleaks detect --no-banner --redact --config security/gitleaks.toml --source .
else skip gitleaks; fi

echo
if [ "$FAILED" = 0 ]; then echo "All checks passed."; else echo "Some checks failed."; fi
exit "$FAILED"
