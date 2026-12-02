#!/usr/bin/env bash
# Cópia diária e cifrada da produção para um servidor externo. Corre na VPS por cron (ver docs/backups.md).
#
# Envia três ficheiros: base de dados, ficheiros dos clientes e configuração do servidor. São cifrados AQUI,
# com o certificado público em recipient.pem: quem guarda as cópias não as consegue ler. A chave que as
# decifra não está em nenhum servidor.
set -euo pipefail
umask 077

DIR="${ICOMPLY_OFFSITE_DIR:-$HOME/icomply-offsite}"
APP="${ICOMPLY_APP_DIR:-/opt/icomply/production}"
# shellcheck disable=SC1091
. "$DIR/target.env" # BACKUP_HOST, BACKUP_USER (não estão no repositório)

ts=$(date -u +%Y%m%dT%H%M%SZ)
work=$(mktemp -d "$DIR/tmp.XXXXXX")
trap 'rm -rf "$work"' EXIT

cifrar() { openssl cms -encrypt -binary -stream -aes256 -outform DER -out "$1" "$DIR/recipient.pem"; }

cd "$APP"
compose="docker compose -f docker-compose.vps.yml --env-file .env.production"

# 1. base de dados, verificada antes de cifrar
$compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' </dev/null | gzip >"$work/bd.sql.gz"
gzip -dc "$work/bd.sql.gz" | tail -n 20 | grep 'PostgreSQL database dump complete' >/dev/null ||
  { echo "ERRO: cópia da base de dados incompleta" >&2; exit 1; }
cifrar "$work/${ts}_icomply_bd.sql.gz.cms" <"$work/bd.sql.gz"
rm -f "$work/bd.sql.gz"

# 2. ficheiros dos clientes (com a aplicação a funcionar: um ficheiro a ser escrito nesse instante entra no dia seguinte)
docker run --rm -v icomply_minio_data:/data:ro alpine sh -c 'tar -czf - -C /data . || [ $? -le 1 ]' </dev/null |
  cifrar "$work/${ts}_icomply_ficheiros.tar.gz.cms"

# 3. configuração: tem os segredos sem os quais uma reposição não funciona
cifrar "$work/${ts}_icomply_config.env.cms" <.env.production

rsync -t -e "ssh -i $DIR/id_ed25519 -o UserKnownHostsFile=$DIR/known_hosts -o StrictHostKeyChecking=yes -o BatchMode=yes -o IdentitiesOnly=yes" \
  "$work"/*.cms "$BACKUP_USER@$BACKUP_HOST:"

date -u +%FT%TZ >"$DIR/ultimo-sucesso"
echo "$(date -u +%FT%TZ) cópia cifrada enviada (3 ficheiros)"
