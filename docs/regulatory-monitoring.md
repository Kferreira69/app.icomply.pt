# Regulatory Monitoring: fontes oficiais

Verificado a 4 de dezembro de 2026. A lista que o produto lê está em `backend/src/regulatory-feed/sources.ts`.

## Como funciona

- Leitura três vezes por dia (7h10, 13h10 e 19h10), só quando há pelo menos uma organização com o add-on. «Atualizar agora» tem um intervalo mínimo de 30 minutos.
- Só são pedidos os endereços fixos da lista. Nenhum dado de clientes é enviado às fontes, pelo que não há alteração à política de privacidade nem à DPA.
- Identificação nos pedidos: `iComply-RegulatoryMonitor/1.0`.
- São guardadas as publicações dos últimos 90 dias que tocam em pelo menos um tema. Os temas vêm da própria fonte e de palavras no título e no início do resumo (PT, EN, ES, FR).
- Quando a fonte não indica data (propostas do EUR-Lex), o ecrã mostra o dia da recolha e di-lo.
- Alerta diário às 7h30 aos administradores, só com o que é novo.

## Fontes incluídas

| País | Fontes |
|---|---|
| Portugal (ativas por defeito) | Diário da República (Série I; Série II só atos normativos de reguladores), CNPD (página de notícias), CNCS, MENAC |
| União Europeia (ativas por defeito) | EUR-Lex (legislação e propostas), EDPB, EDPS, EBA, ESMA, EIOPA, BCE — Supervisão Bancária, AMLA, Comissão Europeia (Digital, Serviços financeiros, Imprensa), Tribunal de Justiça, Agência dos Direitos Fundamentais, OLAF, Agência Europeia do Ambiente, EU-OSHA |
| Espanha | AEPD, BOE (disposições gerais), SEPBLAC, Banco de España |
| França | CNIL, AMF |
| Reino Unido | legislation.gov.uk, NCSC, FCA |
| Itália | Garante Privacy |
| Internacional | OCDE (Observatório de IA) |

Banco de Portugal, CMVM, ASF, ANACOM e ACT não têm entrada própria: os seus atos publicados no Diário da República são apanhados pela Série I e pelo filtro da Série II.

A rever: os feeds da EU-OSHA repetem a mesma entrada, por isso quase nada vem dessa fonte.

## Fontes não incluídas

| Motivo | Fontes |
|---|---|
| Recusam a leitura automática | Banco de Portugal, ANACOM, Legifrance, ICO, ACPR, CCN-CERT, GAFI, ISO, Conselho da Europa, Autoridade Europeia do Trabalho |
| Sem feed utilizável | CMVM, ASF, Autoridade da Concorrência, ERC, ERSE, CITE, Parlamento, Governo, EFRAG, ANSSI, AFA, DPC (Irlanda), BaFin, BSI, CNMV |
| Certificado do servidor mal configurado | ACT, DGERT, CITE |
| Decisão de não ler | ENISA: sem feed, e o robots.txt do sítio exclui agentes de IA. Oferece alertas por email. |
| Fora do âmbito | Avisos técnicos de vulnerabilidades (CERT): não são alterações regulatórias |

Não se contorna nenhuma recusa nem se desliga a verificação de certificados. Algumas destas fontes podem aceitar um pedido formal de acesso ou ter subscrição por email.
