#Requires -Version 7.1
<#
  Pergunta, uma a uma, as variáveis do Moloni e guarda cada uma como segredo do GitHub (sufixo _DEV).
  Cole o valor, Enter, e passa à seguinte. As credenciais não aparecem no ecrã nem ficam em ficheiro.
  No fim pode lançar o deploy de develop, que copia os segredos para o .env.dev do servidor.

  Uso (na pasta do projeto):   ./scripts/moloni-secrets.ps1
#>
$ErrorActionPreference = 'Stop'
$listar = Join-Path $PSScriptRoot '../backend/scripts/moloni-ids.mjs'

function Read-Credential([string]$Nome, [string]$Ajuda, [switch]$Escondido) {
    Write-Host "`n$Nome" -ForegroundColor Cyan
    Write-Host "  $Ajuda"
    do {
        $v = if ($Escondido) { Read-Host '  Cole e Enter' -MaskInput } else { "$(Read-Host '  Cole e Enter')".Trim() }
    } until ($v)
    $v
}

function Read-Id([string]$Nome, [string]$Ajuda) {
    Write-Host "`n$Nome" -ForegroundColor Cyan
    Write-Host "  $Ajuda"
    while ($true) {
        $v = "$(Read-Host '  Número e Enter (vazio = saltar)')".Trim()
        if ($v -eq '' -or $v -match '^[1-9]\d*$') { return $v }
        Write-Host '  Tem de ser um número.' -ForegroundColor Yellow
    }
}

function Save-Secret([string]$Nome, [string]$Valor) {
    if (-not $Valor) { Write-Host "  (saltado: $Nome fica como estava)" -ForegroundColor DarkGray; return }
    $Valor | gh secret set "${Nome}_DEV"
    if ($LASTEXITCODE -ne 0) { throw "Falhou a guardar ${Nome}_DEV no GitHub." }
}

Push-Location $PSScriptRoot
try {
    gh auth status *> $null
    if ($LASTEXITCODE -ne 0) { throw 'O gh não tem sessão iniciada: corra  gh auth login  e repita.' }

    # 1. Credenciais: só são guardadas depois de o Moloni as aceitar.
    while ($true) {
        $env:MOLONI_CLIENT_ID     = Read-Credential 'MOLONI_CLIENT_ID' 'O Developer ID da API (moloni.pt, área de programadores).'
        $env:MOLONI_CLIENT_SECRET = Read-Credential 'MOLONI_CLIENT_SECRET' 'O Client Secret da API.' -Escondido
        $env:MOLONI_USERNAME      = Read-Credential 'MOLONI_USERNAME' 'O email com que entra no Moloni.'
        $env:MOLONI_PASSWORD      = Read-Credential 'MOLONI_PASSWORD' 'A palavra-passe do Moloni.' -Escondido
        Write-Host "`nA validar no Moloni..."
        node $listar --empresas
        if ($LASTEXITCODE -eq 0) { break }
        Write-Host 'O Moloni não aceitou. Repita (Ctrl+C para sair).' -ForegroundColor Yellow
    }
    foreach ($n in 'MOLONI_CLIENT_ID', 'MOLONI_CLIENT_SECRET', 'MOLONI_USERNAME', 'MOLONI_PASSWORD') {
        Save-Secret $n ([Environment]::GetEnvironmentVariable($n))
    }

    # 2. Empresa, e depois a lista de métodos, prazos e impostos dessa empresa.
    $empresa = Read-Id 'MOLONI_COMPANY_ID' 'O company_id da lista acima.'
    Save-Secret 'MOLONI_COMPANY_ID' $empresa
    if ($empresa) { $env:MOLONI_COMPANY_ID = $empresa }
    node $listar

    Save-Secret 'MOLONI_DEFAULT_PAYMENT_METHOD_ID' (Read-Id 'MOLONI_DEFAULT_PAYMENT_METHOD_ID' 'payment_method_id quando não é pago na hora (ex.: Transferência bancária).')
    Save-Secret 'MOLONI_STRIPE_PAYMENT_METHOD_ID' (Read-Id 'MOLONI_STRIPE_PAYMENT_METHOD_ID' 'payment_method_id dos pagamentos por Stripe (ex.: Cartão).')
    Save-Secret 'MOLONI_DEFAULT_MATURITY_DATE_ID' (Read-Id 'MOLONI_DEFAULT_MATURITY_DATE_ID' 'maturity_date_id dos clientes novos (ex.: Pronto pagamento).')
    Save-Secret 'MOLONI_TAX_ID_23' (Read-Id 'MOLONI_TAX_ID_23' 'Opcional: tax_id do IVA 23 % (zona PT).')

    # 3. Deploy de develop (as faturas ficam em rascunho: MOLONI_DOC_STATUS não é definido).
    Write-Host "`nSegredos no GitHub:" -ForegroundColor Green
    gh secret list | Select-String '^MOLONI_'
    if ("$(Read-Host "`nLançar agora o deploy de develop? (s/N)")".Trim() -ieq 's') {
        gh workflow run deploy-dev.yml --ref develop
        if ($LASTEXITCODE -ne 0) { throw 'Não consegui lançar o deploy.' }
        Write-Host 'Deploy lançado. Acompanhe com:  gh run watch' -ForegroundColor Green
    }
}
finally {
    Remove-Item Env:MOLONI_* -ErrorAction SilentlyContinue
    Pop-Location
}
