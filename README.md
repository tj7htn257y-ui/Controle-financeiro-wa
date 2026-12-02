Meu Controle Financeiro

Aplicativo pessoal PWA para instalação no iPhone pela tela inicial. Versão local independente, sem cadastro online e sem integração com Supabase.

Recursos

•	Receitas e despesas com data, categoria e situação (pendente, pago ou recebido)
•	Resumo mensal e pesquisa de contas por mês
•	Edição, exclusão e baixa de lançamentos
•	Planejamento financeiro por categoria e percentual da renda
•	Meta de economia configurável (padrão de 15%)
•	Dados locais no IndexedDB, criptografados com AES-GCM e chave derivada por PBKDF2
•	Exportação e restauração de backup criptografado
•	Cache offline após a primeira abertura online

Arquivos da aplicação

Mantenha estes arquivos na raiz publicada do repositório, com estes nomes exatos:

•	index.html
•	app.js
•	sw.js
•	manifest.json
•	icon-192.png
•	icon-512.png

Publicar pelo GitHub Pages

1.	Envie os arquivos individualmente para a raiz do repositório (não publique apenas uma pasta compactada).
2.	No GitHub, abra Settings → Pages.
3.	Em Build and deployment, selecione Deploy from a branch.
4.	Escolha a branch main e a pasta /(root) e salve.
5.	Aguarde o endereço HTTPS aparecer na página Pages.
6.	Abra o endereço no Safari do iPhone, toque em Compartilhar e escolha Adicionar à Tela de Início.

Primeiro uso e armazenamento

•	Abra o endereço HTTPS online pelo menos uma vez para baixar os arquivos e instalar/ativar o Service Worker.
•	Crie uma senha local com pelo menos 8 caracteres e guarde-a em local seguro.
•	Os lançamentos ficam no IndexedDB deste navegador/aparelho; não são enviados ao GitHub.
•	O aplicativo não sincroniza entre aparelhos nesta versão.
•	Exporte backups criptografados regularmente e teste a restauração antes de inserir dados importantes.
•	Não apague os dados do Safari nem os dados do site antes de confirmar que existe um backup válido.

Bateria de testes antes do uso definitivo

1.	Criar o primeiro acesso e entrar com a senha correta.
2.	Tentar entrar com senha incorreta.
3.	Criar receita e despesa pendentes, pagas e recebidas.
4.	Editar, excluir e alterar a situação dos lançamentos.
5.	Pesquisar meses diferentes e filtrar por descrição/categoria.
6.	Salvar planejamento e meta de economia.
7.	Exportar backup, confirmar o arquivo em Arquivos e restaurá-lo.
8.	Bloquear, fechar e reabrir o Safari; confirmar que os dados permanecem.
9.	Abrir o aplicativo sem internet após o primeiro carregamento online.
10.
