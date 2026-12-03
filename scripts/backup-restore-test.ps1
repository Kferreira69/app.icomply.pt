# Prova que uma cópia externa se consegue abrir: vai buscá-la, decifra-a com a SUA chave, confirma que a base
# de dados está completa e apaga o que decifrou. Não mexe em nenhum servidor nem em nenhuma base de dados.
# Uso:  ./scripts/backup-restore-test.ps1 -Servidor <endereço do servidor de destino>
#       ./scripts/backup-restore-test.ps1 -Ficheiro <ficheiro _icomply_bd.sql.gz.cms já descarregado>
# Pede a palavra-passe do servidor (só com -Servidor) e a frase-passe da chave. Nenhuma fica guardada.
param(
    [string]$Servidor,
    [string]$Ficheiro,
    [string]$PastaChave = (Join-Path $env:USERPROFILE 'iComply-chave-das-copias')
)
$ErrorActionPreference = 'Stop'

$openssl = (Get-Command openssl -ErrorAction SilentlyContinue).Source
if (-not $openssl) { $openssl = 'C:\Program Files\Git\usr\bin\openssl.exe' }
if (-not (Test-Path $openssl)) { throw 'Não encontrei o openssl (vem com o Git para Windows).' }

$privada = Join-Path $PastaChave 'icomply-copias-privada.pem'
$cert = Join-Path $PastaChave 'icomply-copias-publica.pem'
if (-not (Test-Path $privada) -or -not (Test-Path $cert)) { throw "Não encontrei a chave em $PastaChave." }
if (-not $Ficheiro -and -not $Servidor) { throw 'Indique -Servidor ou -Ficheiro.' }

$temp = Join-Path ([IO.Path]::GetTempPath()) ('icomply-reposicao-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $temp | Out-Null
try {
    if (-not $Ficheiro) {
        Write-Host "`nA ir buscar as cópias da base de dados (pede a palavra-passe do servidor)..." -ForegroundColor Cyan
        & scp "root@${Servidor}:/var/backups/icomply/incoming/*_icomply_bd.sql.gz.cms" $temp
        if ($LASTEXITCODE -ne 0) { throw 'Não consegui descarregar a cópia.' }
        $Ficheiro = (Get-ChildItem $temp -Filter '*_icomply_bd.sql.gz.cms' | Sort-Object Name | Select-Object -Last 1).FullName
    }
    if (-not $Ficheiro -or -not (Test-Path $Ficheiro)) { throw 'Não há nenhum ficheiro de cópia para abrir.' }

    Write-Host "`nA decifrar $(Split-Path $Ficheiro -Leaf) (pede a frase-passe da chave)..." -ForegroundColor Cyan
    $gz = Join-Path $temp 'bd.sql.gz'
    & $openssl cms -decrypt -binary -inform DER -inkey $privada -recip $cert -in $Ficheiro -out $gz
    if ($LASTEXITCODE -ne 0) { throw 'A cópia NÃO se abriu: frase-passe errada ou ficheiro cifrado com outra chave.' }

    $tabelas = 0
    $completa = $false
    $leitor = [IO.StreamReader]::new([IO.Compression.GZipStream]::new([IO.File]::OpenRead($gz), [IO.Compression.CompressionMode]::Decompress))
    try {
        while ($null -ne ($linha = $leitor.ReadLine())) {
            if ($linha.StartsWith('CREATE TABLE ')) { $tabelas++ }
            elseif ($linha.Contains('PostgreSQL database dump complete')) { $completa = $true }
        }
    } finally { $leitor.Dispose() }

    if (-not $completa -or $tabelas -eq 0) { throw "A cópia abriu-se mas está INCOMPLETA (tabelas: $tabelas)." }
    Write-Host "`nREPOSIÇÃO OK: a cópia abre-se com a sua chave e a base de dados está completa ($tabelas tabelas)." -ForegroundColor Green
}
finally {
    Remove-Item $temp -Recurse -Force -ErrorAction SilentlyContinue
}
