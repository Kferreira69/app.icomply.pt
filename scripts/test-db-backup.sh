#!/usr/bin/env bash
# Testa scripts/db-backup.sh com um PostgreSQL a sério: copia, repõe numa base nova,
# confirma que o deploy continua depois da cópia, que a retenção funciona e que uma
# falha não deixa ficheiros. Corre no CI; precisa de Docker.
set -euo pipefail

raiz=$(cd "$(dirname "$0")/.." && pwd)
d=$(mktemp -d)

cat >"$d/compose.yml" <<'EOF'
name: icomply-backup-test
services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: t
      POSTGRES_PASSWORD: t
      POSTGRES_DB: t
    healthcheck:
      # -h: o servidor temporário da inicialização não escuta em TCP
      test: ['CMD-SHELL', 'pg_isready -h 127.0.0.1 -U t -d t']
      interval: 2s
      retries: 30
EOF
: >"$d/env"

dc() { docker compose -f "$d/compose.yml" --env-file "$d/env" "$@"; }
sql() { dc exec -T postgres psql -v ON_ERROR_STOP=1 -qtA -U t -d "$1" -c "$2" </dev/null; }
copiar() { BACKUP_ROOT="$d/copias" BACKUP_KEEP=2 bash "$raiz/scripts/db-backup.sh" test "$d/compose.yml" "$d/env"; }
quantas() { find "$d/copias/test" -type f -name "$1" | wc -l | tr -d ' '; }
falhou() { echo "FALHOU: $*" >&2; exit 1; }

trap 'dc down -v >/dev/null 2>&1 || true; rm -rf "$d"' EXIT

dc up -d --wait
sql t "create table cliente (id int primary key, nome text); insert into cliente values (1, 'Ana'), (2, 'João');"

# Tal como no deploy: dentro de um `bash -s` lido do stdin, a linha seguinte tem de correr.
export -f copiar
export d raiz
bash -s <<'EOF'
set -e
copiar
echo ok >"$d/continuou"
EOF
[ -f "$d/continuou" ] || falhou "a cópia consumiu o resto do script de deploy"

# A cópia repõe-se numa base nova e traz os mesmos dados.
ficheiro=$(find "$d/copias/test" -type f -name '*.sql.gz' | head -n 1)
sql t "create database reposta"
gzip -dc "$ficheiro" | dc exec -T postgres psql -v ON_ERROR_STOP=1 -q -U t -d reposta >/dev/null
[ "$(sql reposta 'select count(*) from cliente')" = "2" ] || falhou "dados repostos não coincidem"
[ "$(sql reposta "select nome from cliente where id = 2")" = "João" ] || falhou "acentos perdidos"
[ "$(stat -c %a "$ficheiro")" = "600" ] || falhou "permissões da cópia"

# Retenção: ficam só as 2 mais recentes.
sleep 1; copiar
sleep 1; copiar
[ "$(quantas '*.sql.gz')" = "2" ] || falhou "retenção"

# Sem base de dados: erro e nenhum ficheiro novo ou parcial.
dc stop postgres
sleep 1
if copiar; then falhou "devia ter dado erro com a base parada"; fi
[ "$(quantas '*.sql.gz')" = "2" ] || falhou "ficou um ficheiro de uma cópia falhada"
[ "$(quantas '*.partial')" = "0" ] || falhou "ficou um ficheiro parcial"

echo "OK: cópia, reposição, retenção e falha"
