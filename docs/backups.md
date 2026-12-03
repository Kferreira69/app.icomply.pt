# Cópias de segurança

## Cópia diária externa (produção)

`scripts/backup-offsite.sh` corre na VPS às 19:00 UTC e envia, cifrados, três ficheiros para um servidor
dedicado: base de dados, ficheiros dos clientes e configuração. Esse servidor é copiado todas as noites para um
cofre de cópias, que as conserva 30 dias. Os ficheiros com mais de 7 dias são apagados no destino.

- Cifrados na VPS com um certificado público; **a chave privada e a frase-passe estão só com o responsável**.
  Sem elas, as cópias não se recuperam.
- O utilizador no destino só pode escrever (não lê nem apaga).
- Instalar ou atualizar: `scripts/backup-keys.ps1` (uma vez) e o workflow **Install offsite backup on VPS**.
- Alerta: o fluxo n8n **Copias iComply - alerta diario se faltar a copia** confirma às 07h30 as três cópias no
  destino e a cópia para o cofre, e só envia email se houver problema.
- Testar a reposição: `scripts/backup-restore-test.ps1 -Servidor <destino>` (só verifica, não repõe nada).
- Registo na VPS: `~/icomply-offsite/registo.log`; último envio com sucesso: `~/icomply-offsite/ultimo-sucesso`.
- Endereços e chaves não estão no repositório (segredos `BACKUP_*`).

### Repor a partir da cópia externa

Com os três ficheiros `AAAAMMDDThhmmssZ_icomply_*.cms` recuperados do destino ou do cofre:

```bash
openssl cms -decrypt -binary -inform DER -inkey icomply-copias-privada.pem -recip icomply-copias-publica.pem   -in <data>_icomply_bd.sql.gz.cms -out bd.sql.gz
# repetir para _ficheiros.tar.gz.cms (out ficheiros.tar.gz) e _config.env.cms (out .env.production)
```

A base de dados repõe-se como abaixo; os ficheiros extraem-se para o volume `icomply_minio_data` com o
serviço MinIO parado.

## Cópia da base de dados antes de cada deploy

Cada deploy (dev, staging, produção) corre `scripts/db-backup.sh` antes de reiniciar o backend.
Se a cópia falhar, o deploy pára e os serviços continuam como estavam.

| Ambiente | Pasta no servidor | Cópias guardadas |
|---|---|---|
| dev | `~/icomply-backups/dev/` | 14 |
| staging | `~/icomply-backups/staging/` | 14 |
| produção | `~/icomply-backups/production/` | 30 |

## O que não está coberto

Estas cópias ficam no mesmo servidor e só se fazem em cada deploy. O que as cobre contra a perda do servidor
é a cópia diária externa, acima. Dev e staging não têm cópia externa.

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
