#!/usr/bin/env bash
# Procura evidências ligadas a um projeto, tarefa ou risco de outra organização que não a de quem carregou o
# ficheiro (a API aceitava-o até à 2026.12.33). Com `corrigir`, desfaz só essas ligações: a evidência e o ficheiro
# ficam, e quem a carregou continua a vê-la.
#
# Uso:  bash scripts/evidence-links.sh <ambiente> <compose-file> <env-file> <verificar|corrigir>
#       a partir da pasta do ambiente no servidor (/opt/icomply/<ambiente>).
# Fica: as linhas afetadas, com os valores anteriores, em $BACKUP_ROOT/<ambiente>/ (por omissão
#       $HOME/icomply-backups); antes de corrigir é feita também uma cópia da base de dados.
#
# O output aparece nos registos do GitHub Actions, que são públicos: só contagens e nomes de ficheiros.
set -euo pipefail

if [ "$#" -ne 4 ] || { [ "$4" != verificar ] && [ "$4" != corrigir ]; }; then
  echo "uso: $0 <ambiente> <compose-file> <env-file> <verificar|corrigir>" >&2
  exit 2
fi

ambiente=$1
compose=$2
envfile=$3
modo=$4
dir="${BACKUP_ROOT:-$HOME/icomply-backups}/$ambiente"
aqui=$(cd "$(dirname "$0")" && pwd)

umask 077 # os ficheiros identificam registos de clientes
mkdir -p "$dir"

sql() {
  docker compose -f "$compose" --env-file "$envfile" exec -T postgres \
    sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -X -q -A -t -F " " -f -'
}

# Os controlos são a biblioteca comum a todas as organizações: não entram.
alheias='
SELECT * FROM (
  SELECT e.id, e."createdAt", u."organizationId" AS org_de_quem_carregou,
         e."projectId", p."organizationId" AS org_do_projeto,
         e."taskId", tp."organizationId" AS org_da_tarefa,
         e."riskId", r."organizationId" AS org_do_risco,
         COALESCE(p."organizationId" <> u."organizationId", false) AS projeto_alheio,
         COALESCE(tp."organizationId" <> u."organizationId", false) AS tarefa_alheia,
         COALESCE(r."organizationId" <> u."organizationId", false) AS risco_alheio
  FROM evidences e
  JOIN users u ON u.id = e."uploadedById"
  LEFT JOIN projects p ON p.id = e."projectId"
  LEFT JOIN tasks t ON t.id = e."taskId"
  LEFT JOIN projects tp ON tp.id = t."projectId"
  LEFT JOIN risks r ON r.id = e."riskId"
) x WHERE projeto_alheio OR tarefa_alheia OR risco_alheio'

contar() {
  sql <<SQL
SELECT count(*), count(*) FILTER (WHERE projeto_alheio), count(*) FILTER (WHERE tarefa_alheia),
       count(*) FILTER (WHERE risco_alheio), (SELECT count(*) FROM evidences)
FROM ($alheias) a;
SQL
}

# atribuído primeiro para que uma falha do psql pare o script (dentro de `read <<<` passaria em branco)
contagem=$(contar)
read -r total projetos tarefas riscos todas <<<"$contagem"
echo "$ambiente: $total de $todas evidências com ligações de outra organização (projeto: $projetos, tarefa: $tarefas, risco: $riscos)"

[ "$total" -gt 0 ] || exit 0

lista="$dir/evidencias-ligacoes-$ambiente-$(date -u +%Y%m%dT%H%M%SZ).csv"
sql >"$lista" <<SQL
COPY ($alheias ORDER BY "createdAt") TO STDOUT WITH CSV HEADER;
SQL
echo "Linhas afetadas guardadas no servidor: $(basename "$lista")"

[ "$modo" = corrigir ] || exit 0

bash "$aqui/db-backup.sh" "$ambiente" "$compose" "$envfile" </dev/null

sql <<SQL
BEGIN;
UPDATE evidences e SET
  "projectId" = CASE WHEN a.projeto_alheio THEN NULL ELSE e."projectId" END,
  "taskId"    = CASE WHEN a.tarefa_alheia  THEN NULL ELSE e."taskId" END,
  "riskId"    = CASE WHEN a.risco_alheio   THEN NULL ELSE e."riskId" END,
  "updatedAt" = now()
FROM ($alheias) a
WHERE e.id = a.id;
COMMIT;
SQL

contagem=$(contar)
read -r resto _ <<<"$contagem"
echo "$ambiente: corrigidas $total; ficam $resto"
[ "$resto" -eq 0 ]
