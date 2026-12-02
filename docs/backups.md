# Cópias da base de dados antes de cada deploy

Cada deploy (dev, staging, produção) corre `scripts/db-backup.sh` antes de reiniciar o backend.
Se a cópia falhar, o deploy pára e os serviços continuam como estavam.

| Ambiente | Pasta no servidor | Cópias guardadas |
|---|---|---|
| dev | `~/icomply-backups/dev/` | 14 |
| staging | `~/icomply-backups/staging/` | 14 |
| produção | `~/icomply-backups/production/` | 30 |

## O que não está coberto

- Só há cópia quando há deploy; não é uma cópia diária.
- As cópias ficam no mesmo servidor. Se o servidor se perder, perdem-se também.
- Os ficheiros carregados pelos clientes (MinIO) não são copiados.

## Repor

Repor primeiro numa base nova, confirmar e só depois trocar. A base atual não é apagada.
No servidor, na pasta do ambiente (exemplo para produção):

```bash
cd /opt/icomply/production
dc="docker compose -f docker-compose.vps.yml --env-file .env.production"

# 1. carregar a cópia numa base nova
$dc exec -T postgres sh -c 'createdb -U "$POSTGRES_USER" reposta'
gunzip -c ~/icomply-backups/production/<ficheiro>.sql.gz |
  $dc exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -q -U "$POSTGRES_USER" -d reposta'

# 2. confirmar os dados na base "reposta" antes de continuar

# 3. trocar: parar o backend e mudar os nomes
$dc stop backend
$dc exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres \
  -c "ALTER DATABASE \"$POSTGRES_DB\" RENAME TO antes_da_reposicao" \
  -c "ALTER DATABASE reposta RENAME TO \"$POSTGRES_DB\""'
```

Antes de voltar a arrancar o backend, ler a secção seguinte.

## Voltar à versão anterior da aplicação (produção)

O deploy de produção guarda as imagens que estavam a correr como `icomply-backend:previous`
e `icomply-frontend:previous`.

**Atenção:** o backend alinha a base de dados com o seu próprio esquema em cada arranque.
Arrancar uma versão antiga **apaga colunas e tabelas criadas pela versão nova**. Fazer
sempre uma cópia imediatamente antes:

```bash
cd /opt/icomply/production
BACKUP_KEEP=30 bash scripts/db-backup.sh production docker-compose.vps.yml .env.production
docker tag icomply-backend:previous  ghcr.io/kferreira69/icomply-backend:latest
docker tag icomply-frontend:previous ghcr.io/kferreira69/icomply-frontend:latest
docker compose -f docker-compose.vps.yml --env-file .env.production up -d --no-deps backend frontend
```

O próximo deploy a partir de `main` volta a instalar a versão nova.
