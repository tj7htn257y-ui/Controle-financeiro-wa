MEU CONTROLE FINANCEIRO

Aplicativo pessoal PWA para instalação no iPhone pela tela inicial. Funciona com
armazenamento local criptografado e integração com Supabase para autenticação
e sincronização entre aparelhos.

O QUE FOI CORRIGIDO (versão 14.7)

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

•	Antes: diária, mensal e anual — bruto R$ 102,65 / lucro R$ 2,65 /
líquido R$ 102,06 (os três iguais).
•	Depois: diária — bruto R$ 102,65 / lucro R$ 2,65 / líquido R$ 102,06,
capitalizado R$ 102,65.
•	Depois: mensal — bruto R$ 102,64 / lucro R$ 2,64 / líquido R$ 102,05,
capitalizado em 01/12/2026 R$ 102,45.
•	Depois: anual — bruto R$ 102,62 / lucro R$ 2,62 / líquido R$ 102,03,
capitalizado R$ 100,00.

BASE DE CÁLCULO — BCB SGS 12 E APURAÇÃO

•	Fonte: Banco Central, série SGS 12 (CDI, % ao dia, por dia útil), conforme
B3 Caderno de Fórmulas. A taxa do dia é a taxa já publicada; fim de
semana e feriado não têm taxa e não rendem — nenhuma taxa é inventada.
•	Data da aplicação conta; data da avaliação/resgate não conta (o rendimento
do dia da avaliação ainda não terminou).
•	CDI: rendimento do período = capital capitalizado × soma das taxas diárias
do BCB no período, cada taxa multiplicada pelo percentual do CDI
(por exemplo, 120% = 1,20 × taxa do dia).
•	Modo fixo/principal: rendimento do período = capital capitalizado ×
taxa do período × dias corridos / dias totais do período (pro-rata linear).
•	Bruto = capital já capitalizado + rendimento acumulado no período corrente.
Lucro = bruto − capital aplicado (principal). O capital capitalizado não é
somado ao lucro.
•	Líquido = bruto − IR estimado. IR regressivo por lote: 22,5% até 180 dias,
20% até 360 dias, 17,5% até 720 dias e 15% acima, só sobre o lucro ainda
aplicado; o IR já apurado em resgates não é somado de novo.
•	Resgates encerram o período em curso e incluem o rendimento acumulado até
a véspera do resgate no saldo resgatável.

RECURSOS

•	Receitas e despesas com data, categoria e situação (pendente, pago ou recebido).
•	Resumo mensal e pesquisa de contas por mês.
•	Edição, exclusão e baixa de lançamentos.
•	Planejamento financeiro por categoria e percentual da renda.
•	Meta de economia configurável (padrão de 15%).
•	Armazenamento local no IndexedDB.
•	Criptografia AES-GCM 256 bits com chave derivada por PBKDF2/SHA-256.
•	Autenticação por e-mail e senha com Supabase Auth.
•	Cofre criptografado sincronizado com Supabase.
•	Atualização em tempo real por Supabase Realtime.
•	Exportação e restauração de backup criptografado.
•	Cache offline após a primeira abertura online.

ARQUITETURA E SEGURANÇA

•	Os dados financeiros são criptografados antes de serem gravados no IndexedDB
ou enviados ao Supabase.
•	A tabela utilizada na nuvem é public.financial_vaults.
•	O isolamento entre usuários é reforçado por Row Level Security (RLS).
•	A chave pública/publicável do Supabase pode estar no cliente.
•	Nunca colocar service_role ou chave secreta no app.js.
•	O aplicativo mantém o salvamento local mesmo quando a internet está indisponível.
•	A sincronização com a nuvem depende de uma conta autenticada e de conexão ativa.
•	O GitHub hospeda os arquivos da aplicação; não é o banco de dados dos lançamentos.

STATUS DE SALVAMENTO

O aplicativo diferencia três situações:

1.	Salvo no aparelho e sincronizado com a nuvem.
2.	Salvo no aparelho, mas com sincronização pendente ou falha.
3.	Salvo somente no aparelho, sem conta conectada.

Uma mensagem de salvamento local não deve ser interpretada como confirmação
de envio ao Supabase. Consulte o status exibido no aplicativo.

ARQUIVOS DA APLICAÇÃO

Mantenha estes arquivos na raiz publicada do repositório:

•	index.html
•	app.js
•	sw.js
•	manifest.json
•	icon-192.png
•	icon-512.png

PUBLICAR PELO GITHUB PAGES

1.	Envie os arquivos individualmente para a raiz do repositório.
2.	No GitHub, abra Settings → Pages.
3.	Em Build and deployment, selecione Deploy from a branch.
4.	Escolha a branch main e a pasta /(root) e salve.
5.	Aguarde o endereço HTTPS aparecer na página Pages.
6.	Abra o endereço HTTPS no Safari do iPhone.
7.	Toque em Compartilhar e escolha Adicionar à Tela de Início.

PRIMEIRO USO

1.	Abra o aplicativo com conexão à internet.
2.	Crie uma conta com e-mail e senha ou entre em uma conta existente.
3.	Se o Supabase exigir confirmação de e-mail, confirme a mensagem recebida.
4.	Use a mesma senha da conta para abrir o cofre criptografado.
5.	Faça um lançamento de teste e confira o status de sincronização.
6.	Para usar sem internet, abra previamente o aplicativo online ao menos uma vez.

USO OFFLINE

•	O modo local permite abrir um cofre existente neste aparelho sem internet.
•	Alterações feitas offline permanecem no IndexedDB criptografado.
•	Ao recuperar a conexão e entrar na conta, use Sincronizar agora para reconciliar
os dados.
•	Não apague os dados do Safari nem os dados do site antes de exportar e validar
um backup.

BACKUP

•	Exporte backups criptografados regularmente.
•	Guarde o arquivo em local seguro.
•	A senha do backup é necessária para restaurá-lo.
•	Teste a restauração antes de inserir dados importantes.
•	O backup é uma proteção adicional; não substitui a confirmação de sincronização.

TESTES ANTES DO USO DEFINITIVO

1.	Criar uma conta e confirmar o e-mail, se solicitado.
2.	Entrar com a senha correta e testar uma senha incorreta.
3.	Criar receitas e despesas pendentes, pagas e recebidas.
4.	Editar, excluir e alterar a situação dos lançamentos.
5.	Pesquisar meses diferentes e filtrar por descrição/categoria.
6.	Salvar o planejamento e a meta de economia.
7.	Conferir se o status informa sincronização concluída ou pendente.
8.	Verificar no Supabase se existe uma linha do usuário em financial_vaults.
9.	Abrir a mesma conta em outro aparelho e conferir os dados.
10.	Testar modo offline e sincronização após reconectar.
11.	Exportar backup, confirmar o arquivo em Arquivos e testar a restauração.
12.	Bloquear, fechar e reabrir o Safari; confirmar que os dados permanecem.

NOTA SOBRE O BANCO

Estas melhorias são de código do aplicativo e documentação.
Não exigem alteração de tabelas, colunas, índices ou políticas RLS do Supabase.
