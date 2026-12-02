# Cria, no SEU computador, o par de chaves das cópias de segurança externas.
#  - o certificado público vai para o GitHub (cifra as cópias);
#  - a chave privada fica só consigo, protegida por uma frase-passe que escolhe. Sem ela, ninguém lê as cópias,
#    nem o senhor: guarde-a no KeePass E numa segunda cópia fora deste computador.
# Uso:  ./scripts/backup-keys.ps1
$ErrorActionPreference = 'Stop'
$repo = 'Kferreira69/app.icomply.pt'
$openssl = (Get-Command openssl -ErrorAction SilentlyContinue).Source
if (-not $openssl) { $openssl = 'C:\Program Files\Git\usr\bin\openssl.exe' }
if (-not (Test-Path $openssl)) { throw 'Não encontrei o openssl (vem com o Git para Windows).' }

$pasta = Join-Path $env:USERPROFILE 'iComply-chave-das-copias'
if (Test-Path (Join-Path $pasta 'icomply-copias-privada.pem')) { throw "Já existe uma chave em $pasta. Não a substituo." }
New-Item -ItemType Directory -Force $pasta | Out-Null
$privada = Join-Path $pasta 'icomply-copias-privada.pem'
$cert = Join-Path $pasta 'icomply-copias-publica.pem'

Write-Host "`n1/2  Escolha uma frase-passe longa (vai pedir duas vezes; nada aparece enquanto escreve)." -ForegroundColor Cyan
& $openssl req -x509 -newkey rsa:4096 -sha256 -days 3650 -subj '/CN=iComply copias de seguranca' -keyout $privada -out $cert
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $cert)) { Remove-Item $privada, $cert -ErrorAction SilentlyContinue; throw 'A chave não foi criada.' }

Write-Host "`n2/2  A guardar o certificado PÚBLICO no GitHub..." -ForegroundColor Cyan
Get-Content -Raw $cert | gh secret set BACKUP_RECIPIENT_CERT --repo $repo
if ($LASTEXITCODE -ne 0) { throw 'Não consegui guardar o certificado no GitHub (confirme: gh auth status).' }

Write-Host "`nFeito. A sua chave privada está em:`n  $privada" -ForegroundColor Green
Write-Host "Agora: 1) guarde esse ficheiro e a frase-passe no KeePass; 2) faça uma segunda cópia fora deste computador;"
Write-Host "       3) responda no chat 'chave criada'."
