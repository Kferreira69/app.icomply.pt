#!/usr/bin/env bash
# Decide se um commit pode ser promovido sozinho: tem de ser uma atualização de dependências
# que já está em develop (e, para produção, também em staging).
#
# uso: bash scripts/promote-check.sh <sha> <staging|main>     (precisa do histórico completo)
set -euo pipefail

sha=${1:-}
destino=${2:-}
recusa() { echo "::error::$*" >&2; exit 1; }

[[ "$sha" =~ ^[0-9a-f]{7,40}$ ]] || recusa "commit inválido"
[[ "$destino" == "staging" || "$destino" == "main" ]] || recusa "destino inválido"

completo=$(git rev-parse --verify --quiet "$sha^{commit}") || recusa "o commit não existe"
git merge-base --is-ancestor "$completo" origin/develop || recusa "o commit não está em develop"
[ "$(git rev-list --parents -n 1 "$completo" | wc -w)" -eq 2 ] || recusa "não pode ser um merge"

ficheiros=$(git diff-tree --no-commit-id --name-only -r "$completo")
[ -n "$ficheiros" ] || recusa "commit vazio"
outros=$(grep -vxE '(backend|frontend)/package(-lock)?\.json' <<<"$ficheiros" || true)
[ -z "$outros" ] || recusa "o commit mexe noutros ficheiros: $(tr '\n' ' ' <<<"$outros")"

# `git cherry` marca com "-" o que já existe no destino com outro sha
ja_em() { git cherry "origin/$1" "$completo" "$completo^" | grep -q '^-'; }
if ja_em "$destino"; then recusa "já está em $destino"; fi
if [ "$destino" = "main" ] && ! ja_em staging; then recusa "primeiro tem de passar por staging"; fi

echo "$completo pode ser promovido para $destino"
