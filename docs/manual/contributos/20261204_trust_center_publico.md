---
codigo: TC
titulo: Trust Center
rotas: /settings/trust-center, /trust, /trust/[slug]
disponivel_desde: base
---

# Trust Center

## Para que serve

O Trust Center é uma página pública que mostra o estado de conformidade da organização a clientes, parceiros e auditores. A organização decide se a página está ativa e que secções são visíveis. Os números apresentados são calculados a partir dos dados registados na aplicação.

## Quem pode usar

O Trust Center é um add-on de 29 €/mês ou 290 €/ano (sem IVA), incluído no plano Enterprise. Para o ativar, contacte info@icomply.pt. Sem o add-on, as definições podem ser preparadas, mas a página não fica visível ao público. A página também deixa de ser pública quando a licença está suspensa, cancelada ou expirada (ou após 30 dias de renovação por pagar).

- **Configurar:** Administrador, CISO, Gestor Compliance e Consultor. Os outros perfis, ao abrirem as definições, são encaminhados para o Dashboard.
- **Ver as páginas públicas:** qualquer pessoa com o endereço, sem iniciar sessão, desde que o Trust Center esteja ativo.

## O que encontra no ecrã

**Definições** — no menu do utilizador, no topo, **Trust Center** abre o ecrã **Trust Center Público**:

- **Estado do Trust Center:** o interruptor que publica ou esconde a página. Depois de guardado e publicado, aparece o endereço público com **Copiar** e **Ver**. Sem o add-on, o interruptor fica bloqueado e o ecrã mostra **Add-on Trust Center**.
- **Aparência:** **Título personalizado**, **Email de contacto**, **Cor de destaque** e **Mensagem pública**.
- **Informação visível ao público:** **Frameworks de Conformidade**, **Evidências**, **Auditorias** e **Políticas** vêm ligados; **Fornecedores** e **Riscos** vêm desligados.
- **Como usar o Trust Center** e o botão **Guardar configurações**, que mostra **Configurações guardadas** ou **Erro ao guardar**.

**Páginas públicas** — há duas apresentações da mesma informação:

- a página que o botão **Ver** abre, com **Pontuação Global** e **O que está verificado**;
- a página de resumo (endereço terminado em `/trust?org=` seguido do identificador da organização), com **Resumo de Conformidade**, **Controlos implementados** e **Copiar link público**.

As alterações guardadas aparecem nas duas páginas quando são abertas ou recarregadas. As duas páginas mostram **Controlos implementados** quando há controlos registados e, quando a organização liga a secção **Riscos**, **Riscos registados** e o **Resumo dos riscos** (totais por nível e por estado, sem identificar nenhum risco).

Se uma página pública não carregar, aparece **Há muitos pedidos neste momento** ou **Não foi possível carregar o Trust Center**: nada se perde; aguarde um minuto e clique em **Tentar novamente** (ou atualize a página).

### Como são contados os números

| Número | O que conta |
|---|---|
| **Evidências aprovadas** / **Evidências verificadas** | Evidências aprovadas. |
| **Políticas activas** | Políticas aprovadas. |
| **Auditorias realizadas** | Apenas auditorias concluídas. |
| **Fornecedores avaliados** | Apenas fornecedores com avaliação registada. |
| **Riscos registados** | Número de riscos no registo de riscos. Só com a secção **Riscos** ligada. |
| **Resumo dos riscos** | Os mesmos riscos repartidos por nível (Críticos 20 a 25, Altos 12 a 19, Médios 6 a 11, Baixos 1 a 5, pela pontuação inerente) e por estado (Em aberto, Mitigados, Aceites, Fechados). Nenhum risco é identificado. |
| **Controlos implementados** | Controlos unificados aplicáveis com estado implementado ou verificado. Se a organização não usar controlos unificados, os controlos implementados na Declaração de Aplicabilidade. Sem controlos registados, o número não aparece. |

## Procedimentos

### TC-01 · Publicar o Trust Center

- **Quem:** Administrador, CISO, Gestor Compliance, Consultor
- **Plano:** add-on Trust Center ou Enterprise
- **Antes de começar:** sessão iniciada; organização com o add-on; Trust Center ainda oculto.
- **Desde a versão:** 2026.12.63

**Passos**

1. No topo, abra o menu do utilizador e escolha **Trust Center**.
2. Em **Estado do Trust Center**, ligue o interruptor.
3. Clique em **Guardar configurações**.
4. Clique em **Copiar**.
5. Abra o endereço copiado numa janela privada do navegador, sem iniciar sessão.

**Resultado esperado:** depois do passo 2, o ecrã pede para guardar e ainda não mostra o endereço; depois do passo 3, aparecem **Configurações guardadas**, a indicação de que o Trust Center está público e o endereço; depois do passo 4, o botão mostra **Copiado**; no passo 5, a página abre sem pedir sessão, com o nome da organização (ou o título personalizado) e **Pontuação Global**.

### TC-02 · Personalizar a página pública

- **Quem:** Administrador, CISO, Gestor Compliance, Consultor
- **Plano:** add-on Trust Center ou Enterprise
- **Antes de começar:** Trust Center publicado (TC-01).

**Passos**

1. Abra **Trust Center** no menu do utilizador.
2. Em **Aparência**, preencha **Título personalizado**, **Email de contacto**, **Cor de destaque** e **Mensagem pública**.
3. Clique em **Guardar configurações**.
4. Recarregue o ecrã.
5. Clique em **Ver**.

**Resultado esperado:** no passo 3, aparece **Configurações guardadas**; no passo 4, os quatro campos mantêm o que escreveu; no passo 5, a página pública mostra o título, a mensagem e a cor escolhidos e, ao fundo, **Questões sobre conformidade?** com o email indicado.

### TC-03 · Escolher a informação visível ao público

- **Quem:** Administrador, CISO, Gestor Compliance, Consultor
- **Plano:** add-on Trust Center ou Enterprise
- **Antes de começar:** Trust Center publicado (TC-01); pelo menos uma evidência aprovada e uma política aprovada.
- **Desde a versão:** 2026.12.30

**Passos**

1. Abra **Trust Center** no menu do utilizador.
2. Em **Informação visível ao público**, desligue **Evidências** e **Políticas**.
3. Clique em **Guardar configurações**.
4. Clique em **Ver** (se a página já estava aberta, recarregue-a).
5. Volte a ligar as duas opções, guarde e recarregue a página pública.

**Resultado esperado:** no passo 4, a página não mostra **Evidências aprovadas** nem **Políticas activas**, nem as entradas correspondentes em **O que está verificado**; no passo 5, voltam a aparecer com os números da organização.

### TC-04 · Consultar e partilhar a página de resumo

- **Quem:** qualquer pessoa com o endereço
- **Plano:** add-on Trust Center ou Enterprise
- **Antes de começar:** Trust Center publicado (TC-01); endereço da página de resumo; janela privada do navegador, sem sessão iniciada.
- **Desde a versão:** 2026.12.30

**Passos**

1. Abra o endereço da página de resumo.
2. Leia **Resumo de Conformidade**.
3. Clique em **Copiar link público**.

**Resultado esperado:** a página mostra o nome da organização e não mostra **Modo demonstração**; os números correspondem aos dados da organização; **Controlos implementados** só aparece se houver controlos registados como implementados; no passo 3, o botão mostra **Copiado!**.

### TC-05 · Confirmar os controlos implementados

- **Quem:** Administrador, CISO, Gestor Compliance, Consultor
- **Plano:** add-on Trust Center ou Enterprise
- **Antes de começar:** Trust Center publicado (TC-01); controlos registados na organização (controlos unificados ou, na falta deles, Declaração de Aplicabilidade).
- **Desde a versão:** 2026.12.30

**Passos**

1. Conte os controlos aplicáveis com estado implementado ou verificado (controlos unificados) ou, se não os usar, os controlos implementados na Declaração de Aplicabilidade.
2. Abra a página de resumo e veja **Controlos implementados**.

**Resultado esperado:** o número da página é igual ao contado no passo 1, e é o mesmo na página que o botão **Ver** abre. Numa organização sem nenhum controlo registado, a indicação **Controlos implementados** não aparece.

### TC-06 · Retirar o Trust Center de público

- **Quem:** Administrador, CISO, Gestor Compliance, Consultor
- **Plano:** add-on Trust Center ou Enterprise
- **Antes de começar:** Trust Center publicado (TC-01).
- **Desde a versão:** 2026.12.30

**Passos**

1. Abra **Trust Center** no menu do utilizador.
2. Desligue o interruptor em **Estado do Trust Center**.
3. Clique em **Guardar configurações**.
4. Numa janela privada, abra o endereço público que usava (recarregue se já estava aberto).

**Resultado esperado:** a página mostra **Trust Center não disponível** e não apresenta nenhum dado da organização.

### TC-07 · Mostrar o resumo dos riscos

- **Quem:** Administrador, CISO, Gestor Compliance, Consultor
- **Plano:** add-on Trust Center ou Enterprise
- **Antes de começar:** Trust Center publicado (TC-01); pelo menos um risco no registo de riscos.
- **Desde a versão:** 2026.12.63

**Passos**

1. Abra **Trust Center** no menu do utilizador.
2. Em **Informação visível ao público**, ligue **Riscos**.
3. Clique em **Guardar configurações**.
4. Clique em **Ver**.
5. Desligue **Riscos**, guarde e recarregue a página pública.

**Resultado esperado:** no passo 4, a página mostra **Riscos registados** com o número de riscos da organização e o **Resumo dos riscos**, em que a soma por nível e a soma por estado são iguais a esse número, sem nomes nem descrições; no passo 5, as duas indicações desaparecem.

### TC-08 · Organização sem o add-on

- **Quem:** Administrador, CISO, Gestor Compliance, Consultor
- **Plano:** sem o add-on e fora do plano Enterprise
- **Antes de começar:** sessão iniciada.
- **Desde a versão:** 2026.12.63

**Passos**

1. Abra **Trust Center** no menu do utilizador.
2. Preencha **Título personalizado** e clique em **Guardar configurações**.
3. Numa janela privada, abra o endereço público da organização.

**Resultado esperado:** no passo 1, o ecrã mostra **Add-on Trust Center**, o interruptor está bloqueado e não há endereço público; no passo 2, aparece **Configurações guardadas**; no passo 3, a página mostra **Trust Center não disponível**.

### TC-09 · Confirmar quem acede às definições

- **Quem:** Visualizador (ou outro perfil só de consulta)
- **Plano:** todos
- **Antes de começar:** sessão iniciada com esse perfil.
- **Desde a versão:** base

**Passos**

1. Na barra de endereço, acrescente `/settings/trust-center` ao endereço da aplicação e confirme.

**Resultado esperado:** o ecrã **Trust Center Público** não abre; a aplicação encaminha para o Dashboard.

### TC-10 · Organização que deixou de ter o add-on com a página publicada

- **Quem:** Administrador, CISO, Gestor Compliance, Consultor
- **Plano:** add-on Trust Center retirado depois de a página ter sido publicada
- **Antes de começar:** sessão iniciada.
- **Desde a versão:** 2026.12.63

**Passos**

1. Abra **Trust Center** no menu do utilizador.
2. Desligue o interruptor em **Estado do Trust Center** e clique em **Guardar configurações**.

**Resultado esperado:** no passo 1, o ecrã explica que a página não está visível mas continua definida como pública, e o interruptor está ligado e pode ser desligado; no passo 2, aparece **Configurações guardadas**, o interruptor fica desligado e bloqueado e a página não volta a aparecer quando o add-on for reativado.
