#Requires -Version 7.1
<#
  Pergunta a chave de TESTE do Stripe e o segredo do webhook e guarda-os como segredos do GitHub (sufixo _DEV).
  Os valores não aparecem no ecrã nem ficam em ficheiro. Chaves reais são recusadas.
  No fim pode lançar o deploy de develop, que os copia para o .env.dev do servidor.

  No Stripe (conta iComply.pt, em modo de teste):
    1. Programadores -> Chaves de API -> chave secreta (sk_test_...).
    2. Programadores -> Webhooks -> novo destino:  https://api.<domínio de dev>/api/v1/licensing/stripe/webhook
       Eventos: checkout.session.completed, checkout.session.async_payment_succeeded,
       checkout.session.async_payment_failed, invoice.payment_succeeded, invoice.payment_failed,
       customer.subscription.deleted.  Copie o segredo de assinatura (whsec_...).

  Uso (na pasta do projeto):   ./scripts/stripe-secrets.ps1
#>
$ErrorActionPreference = 'Stop'

function Read-Secret([string]$Nome, [string]$Padrao, [string]$Ajuda) {
    Write-Host "`n$Nome" -ForegroundColor Cyan
    Write-Host "  $Ajuda"
    while ($true) {
        $v = "$(Read-Host '  Cole e Enter (vazio = fica como está)' -MaskInput)".Trim()
        if ($v -eq '' -or $v -cmatch $Padrao) { return $v }
        Write-Host '  Não é um valor de teste deste tipo. Repita.' -ForegroundColor Yellow
    }
}

function Save-Secret([string]$Nome, [string]$Valor) {
    if (-not $Valor) { Write-Host "  (saltado: ${Nome}_DEV fica como estava)" -ForegroundColor DarkGray; return }
    $Valor | gh secret set "${Nome}_DEV"
    if ($LASTEXITCODE -ne 0) { throw "Falhou a guardar ${Nome}_DEV no GitHub." }
}

Push-Location $PSScriptRoot
try {
    gh auth status *> $null
    if ($LASTEXITCODE -ne 0) { throw 'O gh não tem sessão iniciada: corra  gh auth login  e repita.' }

    Save-Secret 'STRIPE_SECRET_KEY' (Read-Secret 'STRIPE_SECRET_KEY' '^(sk|rk)_test_\w+$' 'A chave secreta de teste (sk_test_...).')
    Save-Secret 'STRIPE_WEBHOOK_SECRET' (Read-Secret 'STRIPE_WEBHOOK_SECRET' '^whsec_\w+$' 'O segredo de assinatura do webhook de teste (whsec_...).')

    Write-Host "`nSegredos no GitHub:" -ForegroundColor Green
    gh secret list | Select-String '^STRIPE_'
    if ("$(Read-Host "`nLançar agora o deploy de develop? (s/N)")".Trim() -ieq 's') {
        gh workflow run deploy-dev.yml --ref develop
        if ($LASTEXITCODE -ne 0) { throw 'Não consegui lançar o deploy.' }
        Write-Host 'Deploy lançado. Acompanhe com:  gh run watch' -ForegroundColor Green
    }
}
finally {
    Pop-Location
}
