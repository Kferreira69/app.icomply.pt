#!/usr/bin/env bash
# Copia a base de dados antes de um deploy. Se a cópia falhar, sai com erro e o deploy pára
# antes de reiniciar o backend (que corre `prisma db push --accept-data-loss` no arranque).
#
# Uso:     bash scripts/db-backup.sh <ambiente> <compose-file> <env-file>
# Destino: $BACKUP_ROOT/<ambiente>/ (por omissão $HOME/icomply-backups), fora do checkout
#          porque o deploy corre `git reset --hard` e `git clean`.
# Guarda:  as $BACKUP_KEEP cópias mais recentes de cada ambiente (por omissão 14).
# Repor:   ver docs/backups.md
#
# O output aparece nos registos do GitHub Actions, que são públicos: só nome e tamanho.
set -euo pipefail

if [ "$#" -ne 3 ]; then
  echo "uso: $0 <ambiente> <compose-file> <env-file>" >&2
  exit 2
fi

ambiente=$1
compose=$2
envfile=$3
keep=${BACKUP_KEEP:-14}
dir="${BACKUP_ROOT:-$HOME/icomply-backups}/$ambiente"

umask 077 # as cópias têm dados de clientes
mkdir -p "$dir"

final="$dir/icomply-$ambiente-$(date -u +%Y%m%dT%H%M%SZ).sql.gz"
tmp="$final.partial"
trap 'rm -f "$tmp"' EXIT

# </dev/null é obrigatório: o deploy corre dentro de um `bash -s` alimentado por stdin,
# e sem isto o `exec` consumia o resto do script de deploy.
docker compose -f "$compose" --env-file "$envfile" exec -T postgres \
  sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' </dev/null | gzip >"$tmp"

gzip -t "$tmp"
if ! gzip -dc "$tmp" | tail -n 20 | grep 'PostgreSQL database dump complete' >/dev/null; then
  echo "ERRO: cópia da base de dados incompleta" >&2
  exit 1
fi

mv "$tmp" "$final"

# Os nomes têm a data em UTC, por isso a ordem alfabética é a ordem cronológica.
ls -1 "$dir"/icomply-"$ambiente"-*.sql.gz | sort -r | tail -n +"$((keep + 1))" | while read -r antiga; do
  rm -f -- "$antiga"
done

echo "Cópia da base de dados: $(basename "$final") ($(du -h "$final" | cut -f1))"
