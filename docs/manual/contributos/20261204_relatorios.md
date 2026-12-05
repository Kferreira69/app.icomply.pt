# Contributo para o manual: Relatórios e Relatórios para o Conselho

Duas páginas novas. Descrevem os ecrãs tal como ficam na versão 2026.12.35.

---

```yaml
codigo: REL
titulo: Relatórios
rotas: /reports
disponivel_desde: base
```

# Relatórios

## Para que serve

Em **Relatórios** vê os indicadores de conformidade, gera ficheiros em PDF, Excel ou JSON, agenda envios periódicos e volta a descarregar o que já foi gerado.

## Quem pode usar

Plano mínimo: **Starter**.

| Papel | Relatórios |
|---|---|
| Administrador, CISO, Gestor de Conformidade, Consultor, Auditor Interno | ler e gerar |
| Auditor Externo, Jurídico, Responsável de RH, Técnico de TI, Visualizador | ler |

O administrador da organização pode ajustar as permissões de cada utilizador. Alguns relatórios só aparecem a quem também tem acesso ao módulo respetivo (SoA, Fornecedores, Políticas, RGPD, Incidentes, Auditorias).

## O que encontra no ecrã

Três separadores: **Relatórios**, **À medida** e **Evolução**. No primeiro estão os **Filtros**, os indicadores e gráficos, os cartões de **Gerar Relatório**, os **Relatórios Automáticos** e o **Histórico de Relatórios**.

O painel executivo, o relatório de auditorias, constatações e CAPA, os separadores **À medida** e **Evolução** e o anexo nos envios agendados fazem parte do add-on **Advanced Reporting**.

## Procedimentos

### REL-01 · Filtrar os indicadores

- **Quem:** todos os papéis
- **Plano:** Starter ou superior
- **Desde a versão:** 2026.12.28
- **Antes de começar:** sessão iniciada; existir pelo menos um projeto.

**Passos**

1. No menu, abra **Relatórios**.
2. Em **Filtros**, escolha um **Projeto**, uma **Norma** ou as datas **De** e **Até**.
3. Carregue em **Limpar filtros**.

**Resultado esperado:** com os filtros escolhidos, os indicadores e os gráficos mudam para o âmbito escolhido. Depois de **Limpar filtros**, os campos voltam a **Todos os projetos**, **Todas as normas** e sem datas. Se a data **De** for posterior à data **Até**, aparece «O início do período é posterior ao fim.»

### REL-02 · Gerar e descarregar um relatório

- **Quem:** Administrador, CISO, Gestor de Conformidade, Consultor, Auditor Interno
- **Plano:** Starter ou superior
- **Antes de começar:** sessão iniciada.

**Passos**

1. Abra **Relatórios**.
2. Em **Idioma do documento**, escolha o idioma do ficheiro (por omissão é o do ecrã). Disponível desde a versão 2026.12.35.
3. No cartão do relatório pretendido, por exemplo **Registo de Riscos**, carregue em **PDF**, **Excel** ou **JSON**.

**Resultado esperado:** aparece «A preparar o relatório…», o ficheiro é descarregado sozinho, com o nome a começar pela data, surge «Relatório «Registo de Riscos» descarregado.» e a linha fica no **Histórico de Relatórios** com o estado **Pronto**. O texto do ficheiro está no idioma escolhido; o que foi escrito pelos utilizadores mantém-se como foi escrito.

### REL-03 · Exportar o resumo de conformidade

- **Quem:** Administrador, CISO, Gestor de Conformidade, Consultor, Auditor Interno
- **Plano:** Starter ou superior
- **Antes de começar:** sessão iniciada.

**Passos**

1. Abra **Relatórios** e, se quiser, preencha os **Filtros**.
2. Carregue em **Exportar PDF**.

**Resultado esperado:** é descarregado o **Resumo de Conformidade** em PDF; os filtros usados aparecem no topo do documento.

### REL-04 · Gerar os relatórios por tema

- **Quem:** Administrador, CISO, Gestor de Conformidade, Consultor, Auditor Interno
- **Plano:** Starter ou superior, com acesso ao módulo do tema
- **Desde a versão:** 2026.12.35
- **Antes de começar:** ter acesso ao módulo respetivo.

**Passos**

1. Abra **Relatórios**.
2. Em **Gerar Relatório**, carregue em **PDF** num destes cartões: **Estado por Norma e SoA**, **Fornecedores e Risco de Terceiros**, **Políticas e Aceitações**, **Proteção de Dados (RGPD)** ou **Incidentes**.

**Resultado esperado:** o PDF é descarregado com um resumo e o detalhe do tema. Quando um filtro escolhido não se aplica a esse relatório, o próprio ficheiro indica que foi ignorado. Um cartão cujo módulo o utilizador não pode ver não aparece.

### REL-05 · Consultar e apagar o histórico

- **Quem:** descarregar: todos os papéis; apagar: Administrador, CISO, Gestor de Conformidade, Consultor, Auditor Interno
- **Plano:** Starter ou superior
- **Desde a versão:** 2026.12.28
- **Antes de começar:** existir pelo menos um relatório gerado.

**Passos**

1. Abra **Relatórios** e desça até **Histórico de Relatórios**.
2. Na lista **Todos os tipos**, escolha um tipo.
3. Numa linha com o estado **Pronto**, carregue em **Descarregar**.
4. Carregue no ícone **Apagar** dessa linha e depois em **Confirmar**.

**Resultado esperado:** a lista mostra só o tipo escolhido, o ficheiro é descarregado e, depois de confirmar, a linha desaparece. Quem só tem leitura vê **Descarregar**, não vê **Apagar** e lê «Tem acesso de leitura: pode descarregar os relatórios do histórico.»

### REL-06 · Gerar o relatório de uma auditoria

- **Quem:** Administrador, CISO, Gestor de Conformidade, Consultor, Auditor Interno
- **Plano:** Starter ou superior, com acesso a Auditorias
- **Antes de começar:** existir uma auditoria.

**Passos**

1. No menu, abra **Auditorias** e entre numa auditoria.
2. Abra a secção **Ações do Auditor**.
3. Carregue em **Gerar relatório de auditoria**.

**Resultado esperado:** é descarregado um PDF dessa auditoria, com as constatações, a evidência, os prazos em atraso e o que foi feito em cada ação.

### REL-07 · Agendar um relatório

- **Quem:** Administrador, CISO, Gestor de Conformidade, Consultor, Auditor Interno
- **Plano:** Starter ou superior
- **Antes de começar:** sessão iniciada.

**Passos**

1. Abra **Relatórios** e, em **Relatórios Automáticos**, carregue em **Novo agendamento**.
2. Preencha **Nome do agendamento**.
3. Escolha **Tipo de relatório**, **Formato**, **Frequência** (**Diário**, **Semanal**, **Mensal** ou **Trimestral**), e, se quiser, **Projeto**, **Norma** e **Idioma do documento**.
4. Em **Destinatários**, escreva os emails separados por vírgula.
5. Carregue em **Criar agendamento**.

**Resultado esperado:** o agendamento aparece na lista como **Ativo**, com a data do próximo envio e o número de destinatários. Se o envio de email não estiver configurado, o ecrã avisa que os ficheiros ficam no histórico mas os destinatários não são avisados.

### REL-08 · Gerar agora, pausar, alterar e apagar um agendamento

- **Quem:** Administrador, CISO, Gestor de Conformidade, Consultor, Auditor Interno
- **Plano:** Starter ou superior
- **Desde a versão:** 2026.12.28
- **Antes de começar:** existir um agendamento (REL-07).

**Passos**

1. Na linha do agendamento, carregue em **Gerar agora**.
2. Carregue em **Ativo** para o pôr em pausa e depois em **Em pausa** para o retomar.
3. Carregue no ícone **Editar**, mude o nome e carregue em **Guardar alterações**.
4. Carregue no ícone **Apagar** e depois em **Confirmar**.

**Resultado esperado:** depois de **Gerar agora** aparece uma mensagem sobre o envio e o ficheiro surge no histórico; o estado alterna entre **Ativo** e **Em pausa**; o nome novo aparece na lista; depois de confirmar, o agendamento desaparece.

### REL-09 · Painel executivo e auditorias consolidadas

- **Quem:** Administrador, CISO, Gestor de Conformidade, Consultor, Auditor Interno (o relatório de auditorias exige também acesso a Auditorias)
- **Plano:** add-on Advanced Reporting
- **Desde a versão:** 2026.12.35
- **Antes de começar:** o add-on estar ativo.

**Passos**

1. Abra **Relatórios**.
2. No cartão **Painel Executivo**, carregue em **PDF**.
3. No cartão **Auditorias, constatações e CAPA**, carregue em **Excel**.

**Resultado esperado:** os dois ficheiros são descarregados. Sem o add-on, os dois cartões mostram um cadeado com «add-on Advanced Reporting», sem botões de formato.

### REL-10 · Criar um relatório à medida

- **Quem:** Administrador, CISO, Gestor de Conformidade, Consultor, Auditor Interno
- **Plano:** add-on Advanced Reporting
- **Desde a versão:** 2026.12.35
- **Antes de começar:** o add-on estar ativo.

**Passos**

1. Abra **Relatórios**, separador **À medida**, e carregue em **Novo relatório**.
2. Preencha **Nome do relatório** e escolha **Comparar com**.
3. Em **Acrescentar indicador…**, escolha um ou mais indicadores.
4. Em **Acrescentar lista…**, escolha uma lista, marque os estados e escolha **Ordenar por**, **Sentido** e **Máx. de linhas**.
5. Carregue em **Pré-visualizar**.
6. Carregue em **Guardar relatório**.
7. Em **Relatórios guardados**, carregue em **PDF** ou **Excel**.

**Resultado esperado:** a pré-visualização mostra os indicadores e as listas pela ordem escolhida; aparece «Relatório guardado.»; o relatório fica na lista; o ficheiro é descarregado e entra no histórico com o nome do relatório.

### REL-11 · Receber o ficheiro em anexo

- **Quem:** Administrador, CISO, Gestor de Conformidade, Consultor, Auditor Interno
- **Plano:** add-on Advanced Reporting
- **Desde a versão:** 2026.12.35
- **Antes de começar:** o add-on estar ativo e o envio de email configurado.

**Passos**

1. Crie ou edite um agendamento (REL-07).
2. Marque **Anexar o ficheiro ao email**.
3. Guarde e carregue em **Gerar agora**.

**Resultado esperado:** o agendamento mostra **com anexo** e o email chega aos destinatários com o ficheiro.

### REL-12 · Comparar indicadores e ver a evolução

- **Quem:** todos os papéis
- **Plano:** add-on Advanced Reporting
- **Desde a versão:** 2026.12.35
- **Antes de começar:** o add-on estar ativo.

**Passos**

1. Abra **Relatórios**, separador **Evolução**.
2. Em **Comparar com**, escolha **Há um mês**, **Há um trimestre** ou **Há um ano**.
3. Na lista junto a **Evolução**, escolha um indicador.

**Resultado esperado:** os indicadores de hoje são apresentados com a comparação. Enquanto não houver registos desse período, o ecrã diz que a comparação aparece quando houver histórico; o gráfico aparece a partir do segundo dia de registos.

### REL-13 · Pedir o add-on Advanced Reporting

- **Quem:** todos os papéis
- **Plano:** Starter ou superior, sem o add-on
- **Desde a versão:** 2026.12.35
- **Antes de começar:** o add-on não estar ativo.

**Passos**

1. Abra **Relatórios**, separador **À medida**.
2. Carregue em **Pedir o add-on**.

**Resultado esperado:** aparece «Pedido registado», com o número do pedido. Os relatórios habituais continuam disponíveis e o que já foi gerado pode ser descarregado.

---

```yaml
codigo: CONS
titulo: Relatórios para o Conselho
rotas: /board-reports
disponivel_desde: base
```

# Relatórios para o Conselho

## Para que serve

Prepara o **Board Pack** para o órgão de gestão: escolhe as secções, pede a aprovação aos signatários e descarrega o PDF com o registo das assinaturas. A assinatura é uma aprovação registada na aplicação (quem e quando); não é uma assinatura eletrónica qualificada.

## Quem pode usar

Plano mínimo: **Professional**. Criar e pedir aprovação: Administrador, CISO, Gestor de Conformidade, Consultor, Auditor Interno. Os restantes papéis com acesso a Relatórios consultam. Quem é signatário vê e assina o pack que lhe foi pedido, mesmo sem acesso a Relatórios.

## O que encontra no ecrã

Os separadores **Sumário Executivo**, **Top Riscos**, **Por Framework**, **Itens de Ação** e **Board Packs**, e os botões **Imprimir** e **Novo Relatório**.

## Procedimentos

### CONS-01 · Criar um board pack

- **Quem:** Administrador, CISO, Gestor de Conformidade, Consultor, Auditor Interno
- **Plano:** Professional ou superior
- **Antes de começar:** sessão iniciada.

**Passos**

1. No menu, abra **Relatórios para o Conselho** e carregue em **Novo Relatório**.
2. Preencha **Título** e **Período**.
3. Em **Secções a incluir**, marque as secções.
4. Carregue em **Criar Relatório**.

**Resultado esperado:** o pack aparece no separador **Board Packs** com o estado **Rascunho**. Enquanto está em rascunho pode ser alterado com o botão **Editar**.

### CONS-02 · Descarregar o PDF

- **Quem:** todos os papéis com acesso a Relatórios, e os signatários do pack
- **Plano:** Professional ou superior
- **Desde a versão:** 2026.12.35
- **Antes de começar:** existir um board pack.

**Passos**

1. Em **Board Packs**, escolha o pack.
2. Carregue em **Descarregar PDF**.

**Resultado esperado:** é descarregado um PDF no idioma do ecrã, com o nome a começar pela data, com o resumo e as secções escolhidas.

### CONS-03 · Pedir a aprovação

- **Quem:** Administrador, CISO, Gestor de Conformidade, Consultor, Auditor Interno
- **Plano:** Professional ou superior
- **Antes de começar:** um pack em **Rascunho**; saber o email de cada signatário.

**Passos**

1. Escolha o pack.
2. Em **Solicitar aprovação do Órgão de Gestão**, preencha **Nome**, **Email** e **Cargo**.
3. Para mais pessoas, carregue em **+ Adicionar signatário**.
4. Carregue em **Pedir aprovação**.

**Resultado esperado:** o estado passa a **Aguarda Aprovação**; o conteúdo fica fixado e o ecrã diz que o PDF mostra o que os signatários aprovam. O ecrã indica a quem foi enviado email, quem não tem conta na organização (não recebe email e só pode assinar depois de ter conta) ou que o envio de email não está configurado.

### CONS-04 · Assinar

- **Quem:** a pessoa indicada como signatária, com o seu próprio utilizador
- **Plano:** Professional ou superior
- **Antes de começar:** um pack em **Aguarda Aprovação** com o seu email entre os signatários.

**Passos**

1. Abra **Relatórios para o Conselho**, separador **Board Packs**, e escolha o pack.
2. Carregue em **Descarregar PDF** e leia o documento.
3. Na linha com o seu nome, carregue em **Assinar**.

**Resultado esperado:** a sua linha passa a mostrar a data da assinatura. O botão **Assinar** não aparece nas linhas das outras pessoas. Quando todos assinam, o estado passa a **Aprovado**.

### CONS-05 · Reenviar o pedido ou retirá-lo

- **Quem:** Administrador, CISO, Gestor de Conformidade, Consultor, Auditor Interno
- **Plano:** Professional ou superior
- **Desde a versão:** 2026.12.35
- **Antes de começar:** um pack em **Aguarda Aprovação** com assinaturas em falta.

**Passos**

1. Escolha o pack e carregue em **Reenviar pedido a quem falta**.
2. Carregue em **Retirar o pedido de aprovação** e depois em **Retirar o pedido**.

**Resultado esperado:** o reenvio indica o resultado do email (se o pedido tiver acabado de ser enviado, o ecrã pede para aguardar uns minutos); depois de retirar, o pack volta a **Rascunho**, as assinaturas já feitas são retiradas e pode ser alterado.
