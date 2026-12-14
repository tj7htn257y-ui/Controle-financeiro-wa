
MEU CONTROLE FINANCEIRO
=======================

Aplicativo pessoal PWA para instalação no iPhone pela tela inicial. Funciona com
armazenamento local criptografado e integração com Supabase para autenticação
e sincronização entre aparelhos.

O QUE FOI CORRIGIDO (versão 14.7)
-----------------------------------

Problema: três investimentos idênticos (R$ 100,00, 120% do CDI, aplicado
em 01/10/2026, avaliado em 06/12/2026) mostravam o mesmo rendimento bruto
R$ 2,65 e líquido R$ 102,06, mudando só a apuração (anual, mensal, diária).
A causa era o cálculo antigo, que fazia periodValue *= (1 + taxa diária)
todo dia: o rendimento compunha diariamente DENTRO do período, então a
apuração só mudava o campo "Capital já capitalizado", nunca o bruto.

Correção: dentro de um período de apuração, o rendimento acumula SOBRE O
CAPITAL JÁ CAPITALIZADO apenas, sem compor sobre o rendimento ainda não
capitalizado do período corrente. Ao chegar a data de capitalização, o
rendimento acumulado é incorporado ao capital e passa a render no período
seguinte. Apuração diária mantém a composição diária; semanal/mensal/anual
passam a render menos, na ordem esperada.

Teste do usuário, com taxas reais do BCB (SGS 12), R$ 100,00, 120% do CDI,
01/10/2026 a 06/12/2026:

- Antes: diária, mensal e anual — bruto R$ 102,65 / lucro R$ 2,65 /
  líquido R$ 102,06 (os três iguais).
- Depois: diária — bruto R$ 102,65 / lucro R$ 2,65 / líquido R$ 102,06,
  capitalizado R$ 102,65.
- Depois: mensal — bruto R$ 102,64 / lucro R$ 2,64 / líquido R$ 102,05,
  capitalizado em 01/12/2026 R$ 102,45.
- Depois: anual — bruto R$ 102,62 / lucro R$ 2,62 / líquido R$ 102,03,
  capitalizado R$ 100,00.

O QUE FOI CORRIGIDO (versão 14.8) — COERÊNCIA
------------------------------------------------

Problema: o campo "Capital já capitalizado" mostrava a base interna de
cálculo (que só muda na data de apuração), não o saldo bruto. Então as
quatro informações não batiam entre si: capital aplicado + rendimento
bruto não era igual ao capitalizado, e capitalizado − IR não era igual
ao líquido. Exemplo no print: Lend Capital, capital R$ 500,00,
capitalizado R$ 500,00, rendimento R$ 14,43 e líquido R$ 511,19.

Correção: "Capital bruto capitalizado" agora É o saldo bruto, e as
identidades valem sempre, em todos os investimentos:
- Capital bruto capitalizado = Capital aplicado + Rendimento bruto
- Líquido = Capital bruto capitalizado − IR estimado
- Rendimento líquido = Rendimento bruto − IR estimado
A base interna de cálculo continua existindo (só incorpora o rendimento
na apuração, para não compor dentro do período), mas não é mais exibida
como capitalizado.

Exemplos conferidos, avaliação 06/12/2026:
- Lend Capital, R$ 500,00, 22,42% ao ano, 20/10/2026: aplicado R$ 500,00,
  bruto capitalizado R$ 514,43, rendimento bruto R$ 14,43, IR R$ 3,25,
  rendimento líquido R$ 11,19, líquido R$ 511,19.
- Pic Pay, R$ 200,00, 16,09% ao ano, 05/06/2026: aplicado R$ 200,00,
  bruto capitalizado R$ 216,22, rendimento bruto R$ 16,22, IR R$ 3,24,
  rendimento líquido R$ 12,98, líquido R$ 212,98.
- Teste CDI, R$ 100,00, 120% do CDI, 01/10/2026: diária, bruto
  capitalizado R$ 102,65; mensal, R$ 102,64; anual, R$ 102,62.

COMANDOS DA QUIRIDONA — GERENCIAR POR VOZ (versão 14.9)
-------------------------------------------------------

Novo: o aplicativo pode ser gerenciado por conversa, sem dar à
assistente acesso direto ao cofre. Não há API remota nem atalho:
a assistente não recebe a senha, a sessão do Supabase, o cofre
criptografado ou a chave publicável, e não existe nenhuma forma de
ela alterar os dados de fora do aplicativo.

Como funciona (Ajustes → "Comandos da Quiridona — gerenciar por voz"):
1) Fale com a Quiridona no WhatsApp, ela monta os comandos.
2) Cole aqui e confira a prévia.
3) Aplique — só o app, com sua senha já aberta, altera os dados.

Resumo para a Quiridona:
- O botão "Copiar resumo para a Quiridona" gera um texto simples,
  só com os dados já desbloqueados: totais do mês, lançamentos
  pendentes (id, descrição, valor, data, tipo e situação),
  investimentos (nome, valor, taxa, forma de rendimento, periodicidade
  e data, com capital, bruto e líquido), meta de economia e
  planejamento. Nada de senha, salt, IV, dado criptografado ou chave.
- O usuário copia esse resumo e cola no WhatsApp, para a assistente
  ver o que já existe antes de montar os comandos.

Formato dos comandos, versão 1 (JSON):
{"version":1,"commands":[{...}, ...]}
Cada comando tem "action" e, quando for localizar algo, "id" ou
a identificação exata (desc + date + value para lançamentos;
name para investimentos). O "id" de um comando pode ser o id do
próprio comando (ex.: "cmd-1") ou o id do item; o aplicativo só
o usa como alvo quando existe um lançamento/investimento com
aquele id, senão usa a identificação exata. Se a busca sem id
encontrar mais de um item, o lote é rejeitado e nada muda. Todos
os comandos são
validados sobre uma cópia dos dados; qualquer comando inválido
rejeita o lote inteiro, antes de qualquer alteração. Depois da
prévia, o aplicativo pede confirmação e só então aplica, usando o
persist() normal (salvamento local + sincronização com o Supabase).

Exemplos — um de cada ação:
- Adicionar receita:
  {"action":"add_record","type":"in","desc":"Salário","value":4500.00,"date":"2026-12-07","category":"Salário","status":"received"}
- Adicionar despesa pendente:
  {"action":"add_record","type":"out","desc":"Mercado","value":150.00,"date":"2026-12-07","category":"Alimentação","status":"pending"}
- Marcar como pago (por desc + date + value):
  {"action":"set_record_status","desc":"Mercado","date":"2026-12-07","value":150.00,"status":"paid"}
- Excluir lançamento (por id):
  {"action":"delete_record","id":"<id do lançamento>"}
- Cadastrar investimento:
  {"action":"add_investment","name":"CDB Banco X","amount":1000.00,"type":"cdb","mode":"cdi","rate":120,"period":"monthly","date":"2026-12-07"}
- Aporte em investimento (por nome exato):
  {"action":"add_investment_movement","name":"CDB Banco X","kind":"deposit","value":200.00,"date":"2026-12-07"}
- Resgate em investimento:
  {"action":"add_investment_movement","name":"CDB Banco X","kind":"withdrawal","value":100.00,"date":"2026-12-07"}
- Ativar ou encerrar investimento:
  {"action":"set_investment_active","name":"CDB Banco X","active":false}

Regras aplicadas (as mesmas da tela, sem atalho):
- add_record: type in/out; desc de 1 a 300 caracteres; value > 0;
  date em AAAA-MM-DD; category opcional (padrão Outros); status
  opcional (padrão pending); despesa não pode ser "received" e
  receita não pode ser "paid".
- set_record_status: status pending/paid/received com a mesma regra
  de compatibilidade; settledAt é a data informada ou hoje ao sair
  de pendente para pago/recebido, e volta a nulo ao voltar para
  pendente.
- delete_record: remove o lançamento e registra o id em deletedIds,
  como a exclusão feita na tela (para a sincronização não trazê-lo
  de volta).
- add_investment: name até 120 caracteres; amount > 0; type
  cdb/lci/lca/tesouro/poupanca/outro; mode fixed/principal/cdi
  (fixed é guardado como principal, como no formulário); rate >= 0;
  period daily/weekly/monthly/annual; date válida; maturity
  opcional, igual ou posterior à aplicação.
- add_investment_movement: kind deposit/withdrawal; value > 0;
  date entre a aplicação e hoje e até o vencimento; o resgate não
  pode superar o saldo bruto na data informada.
- Os cálculos de investimentos não mudaram: continuam os da
  versão 14.8 (BCB SGS 12, apuração e coerência).

Segurança:
- A assistente nunca vê senha, sessão, salt, IV, blob criptografado
  ou chave. O resumo exportado é só texto dos dados desbloqueados.
- Os comandos só rodam dentro do aplicativo desbloqueado, após a
  prévia e a confirmação do usuário. Não há execução automática.
- A sincronização com a nuvem acontece pelo persist() normal, com
  as mesmas regras de salvamento local e de mesclagem do cofre.


O QUE MUDOU (versão 15.0)
--------------------------

Base: os arquivos enviados pelo usuário (Controle-financeiro-wa-main),
com a seção "Contas do mês" no Resumo (botões "Falta pagar" / "Pago",
criados por ele) preservada exatamente como estava. A ponte "Comandos
da Quiridona" da versão 14.9 e os cálculos de investimento da versão
14.8 (BCB SGS 12, apuração e coerência das quatro informações) foram
mantidos sem alteração. O Service Worker do zip era v14.7 e foi
atualizado para v15.0, com novo nome de cache.

Novidades:
1. Parcelamento automático no Lançar: informe o valor total, o número
   de parcelas (1 a 60) e a data da primeira; o aplicativo cria N
   lançamentos "descrição - parcela X/N", mensais, pendentes, ligados
   por um groupId. O resto dos centavos vai para a última parcela, e
   o dia é ajustado no fim do mês (ex.: 31/01 -> 28/02).
2. Contas fixas mensais: marque "Conta fixa mensal" ao lançar (ex.:
   Telefone, Cpfl, Consórcio). Quando o mês seguinte for aberto, o
   aplicativo cria a cópia do mês, com o mesmo valor e categoria,
   como pendente, se ainda não existir. A seção "Contas fixas mensais"
   em Lançar lista as séries e permite parar a repetição sem apagar
   os lançamentos já criados. Nada é criado automaticamente sem o
   usuário marcar a conta como fixa.
3. Marcar como pago direto no Resumo: cada linha de "Contas do mês"
   e de "Vence nos próximos 7 dias" tem o botão "Marcar paga".
4. Resumo: "Saldo previsto do mês" (receita prevista menos despesa
   prevista) e a lista "Vence nos próximos 7 dias".
5. Gastos: filtros por categoria e por situação (pendente/pago/
   recebido), além da pesquisa que já existia.
6. Parcelas em grupo: em Gastos, cada parcela mostra "Parcela X de N"
   e tem os botões "Editar grupo" (renomeia e, se informado, divide
   um novo total) e "Excluir grupo" (com confirmação; apaga todas).
7. Lançar: botões rápidos Telefone, Cpfl, Consórcio, Convênio médico
   e Cartão, que preenchem descrição e categoria.
8. Investir: cada investimento mostra o rendimento no mês corrente,
   o vencimento quando houver, e uma nota de IR: isento (LCI/LCA/
   poupança) ou a faixa atual, avisando quando faltarem 60 dias ou
   menos para mudar de faixa (22,5% até 180 dias, 20% até 360,
   17,5% até 720, 15% acima).
9. Exportar resumo do mês (PDF): botão no Resumo que abre a
   impressão do navegador (no iPhone, Compartilhar -> Imprimir ->
   salvar como PDF), com folha limpa só com o resumo.
10. Lembrete de backup: a data do último backup exportado fica
    guardada neste aparelho; se passar de 30 dias (ou nunca tiver
    exportado), aparece um aviso no Resumo e em Ajustes.
11. Comandos da Quiridona: o comando add_record aceita os campos
    opcionais groupId e recurring; o restante do esquema v1 não mudou.

Visual (mesma identidade verde escura):
- Totais maiores no Resumo (saldo 40px), mais espaçamento, anel de
  progresso da meta de economia, cores por situação (verde recebido,
  vermelho/âmbar pendente, azul pago) e botões com altura mínima de
  44px. Em telas pequenas (até 640px) a navegação fica fixa na parte
  de baixo. Nenhuma seção existente foi removida.

O QUE MUDOU (versão 15.1) — SEPARAÇÃO POR CARTÃO
---------------------------------------------------

Base: a versão 15.0, com os botões "Contas do mês" do Resumo, a
ponte "Comandos da Quiridona" e os cálculos de investimento
(BCB SGS 12, apuração e coerência) mantidos sem alteração. O
Service Worker foi atualizado para v15.1, com cache
mcf-offline-v15-1.

Novidade: cada lançamento pode guardar em qual cartão foi feito,
para ver quanto foi gasto em cada cartão separadamente:

- Novo campo "card" nos lançamentos, com os valores exatos:
  "" (sem cartão — débito, Pix ou dinheiro), "Nubank - Danuzza",
  "Santander" e "Nubank - meu". Lançamentos antigos, sem esse
  campo, são lidos como "sem cartão": o cofre atual abre igual,
  sem migração, com as mesmas chaves de armazenamento, a mesma
  criptografia e o mesmo Supabase.
- Lançar: novo seletor "Cartão" (Sem cartão, Nubank - Danuzza,
  Santander, Nubank - meu). Ao editar um lançamento, o cartão
  atual aparece selecionado e é salvo. No parcelamento, todas
  as parcelas herdam o cartão; nas contas fixas mensais, as
  cópias dos meses seguintes também herdam.
- Gastos: novo filtro "Filtrar por cartão" (Todos os cartões,
  Nubank - Danuzza, Santander, Nubank - meu e Sem cartão). Cada
  lançamento mostra o cartão na linha de detalhes, a pesquisa
  também encontra pelo nome do cartão, e a linha de totais mostra
  a quantidade de lançamentos, o total a pagar, o total pago e o
  total a receber da lista filtrada.
- Resumo: nova seção "Cartões do mês", logo depois de "Contas do
  mês", com uma linha por cartão (incluindo "Sem cartão") e a
  linha "Total do mês": total a pagar (pendentes), total já pago
  e quantidade de lançamentos do mês, pelo mês de vencimento —
  o mesmo critério de "Contas do mês", então a soma dos cartões
  bate com "Falta pagar" e com "Pago". Exemplo: "Nubank - Danuzza,
  gastei tanto; Nubank - meu, gastei tanto".
- Comandos da Quiridona: o add_record aceita o campo opcional
  "card", validado contra a lista acima (valor fora da lista
  rejeita o lote inteiro, como qualquer comando inválido).
  Comandos antigos, sem "card", continuam válidos e entram como
  sem cartão. O resumo em texto copiado para a Quiridona agora
  inclui o cartão de cada lançamento pendente. Exemplo:
  {"action":"add_record","type":"out","desc":"Mercado","value":150.00,"date":"2026-12-07","category":"Alimentação","status":"pending","card":"Santander"}
- Backup: exportar e restaurar preserva o campo "card" (ele faz
  parte do lançamento dentro do cofre criptografado). Backups
  antigos, sem o campo, restauram normalmente como sem cartão.

Para classificar os lançamentos que já existem (por exemplo, os
de janeiro de 2027), edite cada um em Gastos e escolha o cartão
no seletor — eles passam a contar no total daquele cartão.

PUBLICAR A VERSÃO 15.1
------------------------

1. (Recomendado) Antes de publicar, exporte um backup em
   Ajustes → Segurança e backup e guarde o arquivo.
2. No repositório do GitHub Pages, substitua os arquivos da raiz
   pelos do zip da v15.1: index.html, app.js, sw.js,
   manifest.json, icon-192.png e icon-512.png. No mínimo,
   index.html + app.js + sw.js precisam ser substituídos juntos.
3. Não apague os dados do Safari nem os dados do site: o cofre
   local e a conta continuam os mesmos.
4. Abra o aplicativo online uma vez para ele baixar a versão nova
   (cache mcf-offline-v15-1). Entre com a mesma conta e a mesma
   senha de sempre e confira o Resumo: a seção "Cartões do mês"
   deve aparecer depois de "Contas do mês", com os lançamentos
   antigos em "Sem cartão".

O QUE MUDOU (versão 15.2) — RESUMO SEM META DE ECONOMIA
---------------------------------------------------------

Base: a versão 15.1, com a separação por cartão de crédito, os
botões "Contas do mês" do Resumo, a ponte "Comandos da Quiridona"
e os cálculos de investimento (BCB SGS 12, apuração e coerência)
mantidos sem alteração. O Service Worker foi atualizado para
v15.2, com cache mcf-offline-v15-2.

Novidade: a pedido do usuário, o card "Meta de economia" (anel
de progresso, texto e barra) foi removido da aba Resumo. É só a
exibição que saiu:

- O dado da meta continua guardado no cofre (goal/goalUpdatedAt),
  então sincronização e backup continuam compatíveis com os
  dados atuais, sem migração.
- A configuração da meta continua na aba Planejar (percentual e
  botão "Salvar meta de economia").
- Nada mais mudou: separação por cartão, Contas do mês,
  Cartões do mês, parcelamento, contas fixas, previsto,
  vencimentos, investimentos e criptografia seguem iguais.

PUBLICAR A VERSÃO 15.2
------------------------

1. (Recomendado) Antes de publicar, exporte um backup em
   Ajustes → Segurança e backup e guarde o arquivo.
2. No repositório do GitHub Pages, substitua os arquivos da raiz
   pelos do zip da v15.2: index.html, app.js, sw.js,
   manifest.json, icon-192.png e icon-512.png. No mínimo,
   index.html + app.js + sw.js precisam ser substituídos juntos.
3. Não apague os dados do Safari nem os dados do site: o cofre
   local e a conta continuam os mesmos.
4. Abra o aplicativo online uma vez para ele baixar a versão nova
   (cache mcf-offline-v15-2). Entre com a mesma conta e a mesma
   senha de sempre e confira o Resumo: o card "Meta de economia"
   não aparece mais; "Contas do mês" e "Cartões do mês" continuam
   no lugar.

O QUE MUDOU (versão 15.3) — CARTÕES POR MÊS NO RESUMO
--------------------------------------------------------

Base: a versão 15.2 (que já inclui a separação por cartão da
15.1 e o Resumo sem o card da meta de economia), com os botões
"Contas do mês" do Resumo, a ponte "Comandos da Quiridona" e os
cálculos de investimento (BCB SGS 12, apuração e coerência)
mantidos sem alteração. O Service Worker foi atualizado para
v15.3, com cache mcf-offline-v15-3.

Novidade: a pedido do usuário, a pesquisa do valor de cada
cartão por mês saiu da aba Gastos e foi para o Resumo:

- Gastos: o filtro "Filtrar por cartão" foi removido. A lista
  continua discriminando cada gasto com o cartão dele na linha
  de detalhes ("Cartão: Santander", por exemplo), e os demais
  filtros (mês, pesquisa por texto, categoria e situação) e a
  linha de totais continuam iguais. A pesquisa por texto ainda
  encontra pelo nome do cartão.
- Resumo: a seção "Cartões do mês" ganhou a pesquisa de mês
  ("Pesquisar mês dos cartões"). Ao abrir, mostra o mês atual;
  escolhendo outro mês (por exemplo, março de 2027), mostra
  para aquele mês o total a pagar, o total já pago e a
  quantidade de lançamentos de cada cartão (Nubank - Danuzza,
  Santander, Nubank - meu e Sem cartão), mais a linha "Total
  do mês", com o mês escolhido escrito na tela. O critério
  continua sendo o mês de vencimento (data do lançamento), e a
  soma dos cartões bate com o total do mês escolhido.
- Nada mais mudou: campo "card" e seus valores, seletor de
  cartão no Lançar/editar, parcelamento e contas fixas
  herdando o cartão, Contas do mês, meta de economia fora do
  Resumo (só na configuração da aba Planejar), investimentos,
  criptografia, Supabase e chaves de armazenamento seguem
  iguais, sem migração — o cofre atual abre igual.

PUBLICAR A VERSÃO 15.3
------------------------

1. (Recomendado) Antes de publicar, exporte um backup em
   Ajustes → Segurança e backup e guarde o arquivo.
2. No repositório do GitHub Pages, substitua os arquivos da raiz
   pelos do zip da v15.3: index.html, app.js, sw.js,
   manifest.json, icon-192.png e icon-512.png. No mínimo,
   index.html + app.js + sw.js precisam ser substituídos juntos.
   (Se a v15.2 ainda não foi publicada, publicar direto a v15.3
   já inclui as duas mudanças.)
3. Não apague os dados do Safari nem os dados do site: o cofre
   local e a conta continuam os mesmos.
4. Abra o aplicativo online uma vez para ele baixar a versão nova
   (cache mcf-offline-v15-3). Entre com a mesma conta e a mesma
   senha de sempre e confira: no Resumo, "Cartões do mês" tem a
   pesquisa de mês; na aba Gastos, não há mais o filtro por
   cartão, mas cada gasto continua mostrando o cartão dele.

O QUE MUDOU (versão 15.4) — CORES DE PAGO E RECEBIDO
--------------------------------------------------------

Base: a versão 15.3 (que já inclui a separação por cartão da
15.1, o Resumo sem o card da meta de economia da 15.2 e os
Cartões do mês com pesquisa de mês da 15.3), com os botões
"Contas do mês" do Resumo, a ponte "Comandos da Quiridona" e os
cálculos de investimento (BCB SGS 12, apuração e coerência)
mantidos sem alteração. O Service Worker foi atualizado para
v15.4, com cache mcf-offline-v15-4.

Novidade: a pedido do usuário, as cores de destaque dos
lançamentos nas listas (aba Gastos e últimos lançamentos do
Resumo) foram trocadas, mantendo o mesmo tom claro:

- Lançamento pago (despesa paga): destaque em vermelho claro
  (fundo translúcido, borda suave e selo "Pago" em vermelho).
  Antes o pago era azul claro.
- Lançamento recebido (receita recebida): destaque em azul
  claro, o mesmo azul que antes era do pago, com selo
  "Recebido" em azul. Antes o recebido não tinha destaque.
- Lançamento pendente (A pagar / A receber): continua sem
  destaque de fundo, como antes.
- Os valores continuam como estavam: receita em verde com +,
  despesa em vermelho com −.
- Nada mais mudou: campo "card" e seus valores, seletor de
  cartão no Lançar/editar, parcelamento e contas fixas
  herdando o cartão, Cartões do mês com pesquisa de mês no
  Resumo, sem filtro de cartão na aba Gastos, Contas do mês,
  meta de economia fora do Resumo (só na configuração da aba
  Planejar), investimentos, criptografia, Supabase e chaves
  de armazenamento seguem iguais, sem migração — o cofre
  atual abre igual.

PUBLICAR A VERSÃO 15.4
------------------------

1. (Recomendado) Antes de publicar, exporte um backup em
   Ajustes → Segurança e backup e guarde o arquivo.
2. No repositório do GitHub Pages, substitua os arquivos da raiz
   pelos do zip da v15.4: index.html, app.js, sw.js,
   manifest.json, icon-192.png e icon-512.png. No mínimo,
   index.html + app.js + sw.js precisam ser substituídos juntos.
   (Se alguma versão anterior ainda não foi publicada, publicar
   direto a v15.4 já inclui todas as mudanças.)
3. Não apague os dados do Safari nem os dados do site: o cofre
   local e a conta continuam os mesmos.
4. Abra o aplicativo online uma vez para ele baixar a versão nova
   (cache mcf-offline-v15-4). Entre com a mesma conta e a mesma
   senha de sempre e confira na aba Gastos: o que foi pago fica
   em vermelho claro, o que foi recebido fica em azul claro e o
   pendente continua sem destaque.

O QUE MUDOU (versão 15.5) — VISUAL CLEAN EM VERDE
--------------------------------------------------------

Base: a versão 15.4. Mudança SOMENTE visual, inspirada em
aplicativo de banco (topo colorido arredondado com saldo em
destaque, fundo claro, cards brancos arredondados, grade de
atalhos e navegação inferior), mantendo o verde do aplicativo
no lugar do vermelho da referência. O Service Worker foi
atualizado para v15.5, com cache mcf-offline-v15-5, e o
app.js é carregado como app.js?v=15.5.

- Topo verde (gradiente verde escuro) arredondado embaixo, com
  título, mês, status da nuvem, botões Sincronizar/Sair em
  pílulas, saldo realizado em destaque grande, olho para
  ocultar/mostrar os valores do topo (só esconde na tela, não
  altera dados) e Recebido/Pago em blocos translúcidos, com
  pendente/previsto logo abaixo.
- Fundo claro (cinza bem claro) e cards brancos com cantos
  arredondados e sombra leve em todas as abas (Resumo, Gastos,
  Lançar, Investir, Planejar, Ajustes e login).
- Grade de Atalhos no Resumo (Lançar, Gastos, Cartões,
  Investir, Planejar, Contas do mês, Ajustes e Quiridona),
  usando a navegação existente; Cartões, Contas do mês e
  Quiridona rolam até o card correspondente.
- Navegação inferior fixa branca, com ícone e nome de cada
  aba; a aba ativa fica em verde.
- Campos claros arredondados, botões verdes em pílula quando
  cabível, alvos de toque confortáveis e área segura do
  iPhone respeitada.
- Destaques mantidos: pago em vermelho claro e recebido em
  azul claro, no mesmo tom claro (fundos translúcidos iguais
  aos da 15.4; só os selos "Pago"/"Recebido" foram ajustados
  para leitura sobre o fundo claro). Pendente sem destaque.
- Nada de lógica mudou: cálculos de investimento (BCB SGS 12,
  apuração e coerência das quatro figuras), criptografia,
  Supabase, sincronização, dados salvos, IDs de elementos,
  separação por cartão, Cartões do mês com pesquisa de mês,
  Gastos sem filtro de cartão mas com o cartão em cada gasto,
  Contas do mês, Comandos da Quiridona e meta de economia fora
  do Resumo seguem iguais, sem migração — o cofre atual abre
  igual. No app.js só o comentário de versão mudou.

PUBLICAR A VERSÃO 15.5
------------------------

1. (Recomendado) Antes de publicar, exporte um backup em
   Ajustes → Segurança e backup e guarde o arquivo.
2. No repositório do GitHub Pages, substitua os arquivos da
   raiz pelos do zip da v15.5: index.html, app.js, sw.js,
   manifest.json, icon-192.png e icon-512.png. No mínimo,
   index.html + app.js + sw.js precisam ser substituídos
   juntos. (Publicar direto a v15.5 já inclui todas as
   mudanças das versões anteriores ainda não publicadas.)
3. Não apague os dados do Safari nem os dados do site: o
   cofre local e a conta continuam os mesmos.
4. Abra o aplicativo online uma vez para ele baixar a versão
   nova (cache mcf-offline-v15-5). Entre com a mesma conta e
   a mesma senha de sempre e confira: topo verde com o saldo,
   atalhos no Resumo, navegação embaixo e os cartões do mês.

O QUE MUDOU (versão 15.6) — RESUMO LIMPO: CONTAS POR MÊS E CARTÕES
-------------------------------------------------------------------

Base: a versão 15.5 (visual clean em verde). O Resumo ficou
mais limpo: as seções abertas "Contas do mês" e "Cartões do
mês" saíram da tela do Resumo e viraram painéis próprios,
abertos pelos atalhos. O Service Worker foi atualizado para
v15.6, com cache mcf-offline-v15-6, e o app.js é carregado
como app.js?v=15.6.

- Atalho "Contas por mês" (antes "Contas do mês"): abre o
  painel Contas por mês, com pesquisa de mês para ver
  qualquer mês, passado ou futuro (padrão: mês atual), pelo
  mês de vencimento. Dentro dele ficam os botões Falta pagar
  e Pago com os totais daquele mês e a lista de contas, com
  marcar como paga funcionando igual a antes.
- Atalho "Cartões" (já existia): abre o painel Cartões, com a
  mesma estrutura que estava em "Cartões do mês" — pesquisa
  de mês (padrão: mês atual) e totais por cartão (Nubank -
  Danuzza, Santander, Nubank - meu e Sem cartão) com a pagar,
  já pago e quantidade, somando o total do mês escolhido.
- Nos dois painéis há o botão "Voltar ao Resumo" e a barra
  inferior continua disponível, marcando Resumo.
- No Resumo ficam o topo verde com saldo, os atalhos e
  "Vence nos próximos 7 dias".
- Meses futuros mostram os lançamentos já existentes naquele
  mês (parcelas etc.). Contas fixas mensais continuam entrando
  pela regra atual, quando o mês chega/é aberto.
- Nada de lógica de cálculo mudou: investimentos (BCB SGS 12,
  apuração e coerência das quatro figuras), criptografia,
  Supabase, sincronização, dados salvos, separação por cartão,
  Gastos sem filtro de cartão mas com o cartão em cada gasto,
  pago em vermelho claro, recebido em azul claro, Comandos da
  Quiridona, olho de ocultar saldo e meta de economia fora do
  Resumo seguem iguais, sem migração.

PUBLICAR A VERSÃO 15.6
------------------------

1. (Recomendado) Antes de publicar, exporte um backup em
   Ajustes → Segurança e backup e guarde o arquivo.
2. No repositório do GitHub Pages, substitua os arquivos da
   raiz pelos do zip da v15.6: index.html, app.js, sw.js,
   manifest.json, icon-192.png e icon-512.png. No mínimo,
   index.html + app.js + sw.js precisam ser substituídos
   juntos. (Publicar direto a v15.6 já inclui todas as
   mudanças das versões anteriores ainda não publicadas.)
3. Não apague os dados do Safari nem os dados do site: o
   cofre local e a conta continuam os mesmos.
4. Abra o aplicativo online uma vez para ele baixar a versão
   nova (cache mcf-offline-v15-6). Entre com a mesma conta e
   a mesma senha de sempre e confira: Resumo limpo, atalho
   Contas por mês abrindo o painel com pesquisa de mês e
   atalho Cartões abrindo os totais por cartão.

O QUE MUDOU (versão 15.7) — QUIRIDONA, GLASS MODE E DESTAQUE
----------------------------------------------------------------

Base: a versão 15.6 (Resumo limpo, painéis Contas por mês e
Cartões). Mudança só de visual e de nome visível. O Service
Worker foi atualizado para v15.7, com cache mcf-offline-v15-7,
e o app.js é carregado como app.js?v=15.7.

- Nome: onde estava "Piridona" na tela, agora está
  "Quiridona" (com Q-U-I): atalho com microfone nos Atalhos
  do Resumo, seção "Comandos da Quiridona" em Ajustes, botão
  "Copiar resumo para a Quiridona" e o cabeçalho do resumo
  copiado. Identificadores internos do código (IDs de
  elementos e nomes de funções) foram mantidos de propósito,
  para não quebrar nada; eles não aparecem na tela.
- Glass Mode em todos os botões: fundo translúcido com blur,
  borda clara suave e sombra leve — atalhos, botões de ação,
  Falta pagar/Pago, voltar, Sincronizar/Sair, olho de ocultar
  saldo, botões de formulário e barra inferior. O texto
  continua bem legível sobre o fundo claro e sobre o topo
  verde.
- Destaque do selecionado em azul claro: só o botão ativo
  (aba atual da barra inferior, Falta pagar ou Pago ativo,
  atalho da tela aberta) fica em azul claro bem visível; os
  demais ficam sem fundo/apagados. Corrigido o problema de
  os itens do menu inferior parecerem todos selecionados ao
  mesmo tempo.
- Nada de lógica mudou: investimentos (BCB SGS 12, apuração
  e coerência das quatro figuras), criptografia, Supabase,
  sincronização, dados salvos, separação por cartão, painéis
  Contas por mês e Cartões, pago em vermelho claro, recebido
  em azul claro e olho de ocultar saldo seguem iguais, sem
  migração.

PUBLICAR A VERSÃO 15.7
------------------------

1. (Recomendado) Antes de publicar, exporte um backup em
   Ajustes → Segurança e backup e guarde o arquivo.
2. No repositório do GitHub Pages, substitua os arquivos da
   raiz pelos do zip da v15.7: index.html, app.js, sw.js,
   manifest.json, icon-192.png e icon-512.png. No mínimo,
   index.html + app.js + sw.js precisam ser substituídos
   juntos.
3. Não apague os dados do Safari nem os dados do site: o
   cofre local e a conta continuam os mesmos.
4. Abra o aplicativo online uma vez para ele baixar a versão
   nova (cache mcf-offline-v15-7), feche e abra de novo.
   Entre com a mesma conta e confira: atalho "Quiridona" nos
   Atalhos, botões em vidro (glass) e só a aba atual da barra
   inferior destacada em azul claro.

BASE DE CÁLCULO — BCB SGS 12 E APURAÇÃO
----------------------------------------

- Fonte: Banco Central, série SGS 12 (CDI, % ao dia, por dia útil), conforme
  B3 Caderno de Fórmulas. A taxa do dia é a taxa já publicada; fim de
  semana e feriado não têm taxa e não rendem — nenhuma taxa é inventada.
- Data da aplicação conta; data da avaliação/resgate não conta (o rendimento
  do dia da avaliação ainda não terminou).
- CDI: rendimento do período = capital capitalizado × soma das taxas diárias
  do BCB no período, cada taxa multiplicada pelo percentual do CDI
  (por exemplo, 120% = 1,20 × taxa do dia).
- Modo fixo/principal: rendimento do período = capital capitalizado ×
  taxa do período × dias corridos / dias totais do período (pro-rata linear).
- Capital bruto capitalizado = capital aplicado (principal) + rendimento
  bruto acumulado. Lucro = bruto − capital aplicado. O capitalizado não é
  somado ao lucro.
- Líquido = capital bruto capitalizado − IR estimado. Rendimento líquido =
  rendimento bruto − IR estimado. IR regressivo por lote: 22,5% até 180 dias,
  20% até 360 dias, 17,5% até 720 dias e 15% acima, só sobre o lucro ainda
  aplicado; o IR já apurado em resgates não é somado de novo.
- Resgates encerram o período em curso e incluem o rendimento acumulado até
  a véspera do resgate no saldo resgatável.

RECURSOS
--------

- Receitas e despesas com data, categoria, cartão (Nubank - Danuzza,
  Santander, Nubank - meu ou sem cartão) e situação (pendente, pago
  ou recebido), com totais por cartão no Resumo.
- Resumo mensal e pesquisa de contas por mês.
- Edição, exclusão e baixa de lançamentos.
- Planejamento financeiro por categoria e percentual da renda.
- Meta de economia configurável (padrão de 15%).
- Armazenamento local no IndexedDB.
- Criptografia AES-GCM 256 bits com chave derivada por PBKDF2/SHA-256.
- Autenticação por e-mail e senha com Supabase Auth.
- Cofre criptografado sincronizado com Supabase.
- Atualização em tempo real por Supabase Realtime.
- Exportação e restauração de backup criptografado.
- Cache offline após a primeira abertura online.

ARQUITETURA E SEGURANÇA
-----------------------

- Os dados financeiros são criptografados antes de serem gravados no IndexedDB
  ou enviados ao Supabase.
- A tabela utilizada na nuvem é public.financial_vaults.
- O isolamento entre usuários é reforçado por Row Level Security (RLS).
- A chave pública/publicável do Supabase pode estar no cliente.
- Nunca colocar service_role ou chave secreta no app.js.
- O aplicativo mantém o salvamento local mesmo quando a internet está indisponível.
- A sincronização com a nuvem depende de uma conta autenticada e de conexão ativa.
- O GitHub hospeda os arquivos da aplicação; não é o banco de dados dos lançamentos.

STATUS DE SALVAMENTO
--------------------

O aplicativo diferencia três situações:

1. Salvo no aparelho e sincronizado com a nuvem.
2. Salvo no aparelho, mas com sincronização pendente ou falha.
3. Salvo somente no aparelho, sem conta conectada.

Uma mensagem de salvamento local não deve ser interpretada como confirmação
de envio ao Supabase. Consulte o status exibido no aplicativo.

ARQUIVOS DA APLICAÇÃO
---------------------

Mantenha estes arquivos na raiz publicada do repositório:

- index.html
- app.js
- sw.js
- manifest.json
- icon-192.png
- icon-512.png

PUBLICAR PELO GITHUB PAGES
--------------------------

1. Envie os arquivos individualmente para a raiz do repositório.
2. No GitHub, abra Settings → Pages.
3. Em Build and deployment, selecione Deploy from a branch.
4. Escolha a branch main e a pasta /(root) e salve.
5. Aguarde o endereço HTTPS aparecer na página Pages.
6. Abra o endereço HTTPS no Safari do iPhone.
7. Toque em Compartilhar e escolha Adicionar à Tela de Início.

PRIMEIRO USO
------------

1. Abra o aplicativo com conexão à internet.
2. Crie uma conta com e-mail e senha ou entre em uma conta existente.
3. Se o Supabase exigir confirmação de e-mail, confirme a mensagem recebida.
4. Use a mesma senha da conta para abrir o cofre criptografado.
5. Faça um lançamento de teste e confira o status de sincronização.
6. Para usar sem internet, abra previamente o aplicativo online ao menos uma vez.

USO OFFLINE
-----------

- O modo local permite abrir um cofre existente neste aparelho sem internet.
- Alterações feitas offline permanecem no IndexedDB criptografado.
- Ao recuperar a conexão e entrar na conta, use Sincronizar agora para reconciliar
  os dados.
- Não apague os dados do Safari nem os dados do site antes de exportar e validar
  um backup.

BACKUP
------

- Exporte backups criptografados regularmente.
- Guarde o arquivo em local seguro.
- A senha do backup é necessária para restaurá-lo.
- Teste a restauração antes de inserir dados importantes.
- O backup é uma proteção adicional; não substitui a confirmação de sincronização.

TESTES ANTES DO USO DEFINITIVO
------------------------------

1. Criar uma conta e confirmar o e-mail, se solicitado.
2. Entrar com a senha correta e testar uma senha incorreta.
3. Criar receitas e despesas pendentes, pagas e recebidas.
4. Editar, excluir e alterar a situação dos lançamentos.
5. Pesquisar meses diferentes e filtrar por descrição/categoria.
6. Salvar o planejamento e a meta de economia.
7. Conferir se o status informa sincronização concluída ou pendente.
8. Verificar no Supabase se existe uma linha do usuário em financial_vaults.
9. Abrir a mesma conta em outro aparelho e conferir os dados.
10. Testar modo offline e sincronização após reconectar.
11. Exportar backup, confirmar o arquivo em Arquivos e testar a restauração.
12. Bloquear, fechar e reabrir o Safari; confirmar que os dados permanecem.

NOTA SOBRE O BANCO
------------------

Estas melhorias são de código do aplicativo e documentação.
Não exigem alteração de tabelas, colunas, índices ou políticas RLS do Supabase.
