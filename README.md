# Console de Atendimento

Sistema web desenvolvido para facilitar a rotina da equipe de suporte, centralizando informações e ferramentas utilizadas diariamente.

## Funcionalidades

- **Respostas prontas:** consulte, pesquise, copie e favorite orientações.
- **Contatos:** encontre rapidamente telefones e ramais dos setores.
- **Links úteis:** acesse sistemas e ferramentas da equipe.
- **Pesquisa global:** encontre respostas, contatos e links em uma única pesquisa.
- **Bloco de notas:** anotações privadas de cada usuário.
- **Gerenciamento de equipe:** controle de usuários e permissões.
- **Favoritos:** organize os itens mais utilizados, com preferência individual.
- **Patch Notes:** acompanhe as novidades publicadas na tela de login.
- **Gestão de atualizações:** administradores criam, editam, publicam, retiram do ar e arquivam notas de versão.
- **Sinalizações de conteúdo:** colaboradores reportam respostas e scripts desatualizados; administradores acompanham e revisam os relatos.

## Tecnologias

- HTML, CSS e JavaScript
- Supabase — banco de dados e autenticação
- Vercel — hospedagem

## Sinalizações de conteúdo

A migration `supabase/console-sinalizacoes.sql` cria a fila interna de revisão.

- Membros ativos podem sinalizar respostas prontas e scripts publicados.
- O formulário permite classificar o problema como desatualizado, incorreto, não funcional ou sugestão, com detalhes opcionais.
- Cada colaborador pode manter apenas uma sinalização aberta/em análise por item; relatos duplicados são bloqueados pelo banco.
- Colaboradores consultam somente os próprios relatos; administradores ativos consultam e atualizam toda a fila.
- Administradores podem marcar como em análise, resolver ou descartar e abrir o item original diretamente da fila.
- A tabela possui RLS e privilégios explícitos; não é acessível à role `anon`.
- Não inclua dados de pacientes, informações clínicas, senhas ou credenciais nos relatos.

## Imagens nas respostas

O armazenamento das imagens ilustrativas é configurado por `supabase/imagens-respostas.sql`. O bucket privado `console-respostas` entrega os arquivos a membros ativos. Imagens pequenas também podem ser vinculadas no campo `imagem_data`, que acompanha a linha protegida pela mesma RLS das respostas.

## Patch Notes

A tabela `public.console_atualizacoes` armazena o histórico de versões. A configuração está dividida em duas migrations, que devem ser aplicadas nesta ordem:

1. `supabase/console-atualizacoes.sql` — cria a tabela, políticas RLS, índices e registros históricos.
2. `supabase/console-atualizacoes_privileges.sql` — restringe os privilégios SQL explícitos, deixando `anon` somente com leitura.

As duas migrations já foram aplicadas no projeto Supabase conectado.

- Usuários não autenticados consultam somente registros publicados e não arquivados, exibidos na tela de login.
- Administradores ativos podem criar, editar, publicar, retirar do ar e arquivar atualizações.
- Rascunhos e itens arquivados permanecem restritos a administradores ativos pelas políticas RLS.
- O script também insere três notas históricas referentes a alterações registradas no GitHub em 10/11/2026. O seed evita duplicação em execuções posteriores.

## Biblioteca de scripts Tampermonkey

A aba **Scripts** reúne arquivos `.user.js` revisados pela administração, com descrição, versão, sistemas atendidos e navegadores testados.

Configuração do Supabase aplicada no projeto conectado:

1. `supabase/console-scripts.sql` — tabela `public.console_scripts`, bucket privado `console-scripts` e políticas RLS.
2. `supabase/console-scripts-filename-fix.sql` — validação da extensão `.user.js`.
3. `supabase/console-scripts-storage-read-policy.sql` — restringe o Storage a arquivos ligados a scripts publicados; administradores ativos podem ler os arquivos de rascunhos.
4. `supabase/console-scripts-source-column.sql` — permite anexos iniciais guardados como conteúdo textual protegido por RLS.
5. `supabase/console-scripts-distribution.sql` — cria tokens individuais para os endereços estáveis de instalação e atualização.
6. `supabase/console-scripts-install-bootstrap-versions.sql` — incrementa o patch dos scripts já publicados no primeiro pacote, para que instalações antigas aceitem a nova URL de atualização.

Scripts já adicionados e publicados na biblioteca:
- `Copiar codigo MS (Salesforce)-1.0.user.js`
- `Abrir Downloads em Blob (visualizar em vez de baixar)-1.0.user.js`

Os dois anexos mantêm o código original, sem modificações. Os downloads desses anexos são gerados a partir do conteúdo preservado no banco; novos uploads feitos pelo painel continuam usando o bucket privado.

- Membros ativos podem consultar e baixar apenas scripts publicados e não arquivados.
- Administradores ativos podem enviar, editar, publicar, retirar do ar e arquivar scripts.
- A Edge Function `tampermonkey-script` cria links de instalação para membros ativos e entrega o código apenas quando o script está publicado e não arquivado. Ela usa a service role exclusivamente no servidor e o bucket `console-scripts` continua privado.
- O bucket é privado, limita cada arquivo a 256 KiB e aceita conteúdo JavaScript/texto.
- O Console não executa os arquivos: o botão **Instalar no Tampermonkey** abre o instalador da extensão, e **Baixar .user.js** permanece disponível como alternativa manual.
- A entrega injeta `@version`, `@updateURL` e `@downloadURL` usando a versão cadastrada; o arquivo original armazenado permanece intacto.
- Quem instalou scripts antes desse recurso precisa reinstalar uma vez pelo novo botão para registrar o endereço estável de atualização. As atualizações seguintes usam esse mesmo endereço.
- O botão **Instalar no Tampermonkey** abre diretamente o instalador do navegador. A pessoa confirma a instalação na extensão; não há instalação silenciosa.
- A URL de instalação e atualização é individual e estável por script. O código servido recebe `@version`, `@updateURL` e `@downloadURL` automaticamente, sem alterar o arquivo original guardado.
- A URL pública só entrega o script enquanto ele estiver publicado e não arquivado. O endpoint valida o token individual e consulta o bucket privado; o bucket não é tornado público.
- Para receber novas versões pelo mesmo endereço, o colaborador precisa instalar o script pelo novo botão uma vez. Depois, o Tampermonkey verifica atualizações conforme a configuração da extensão.
- O formulário exige `.user.js`, o cabeçalho `==UserScript==`, `@name` e `@match` ou `@include`.
- Antes de publicar, revise o código, o escopo `@match` e as permissões `@grant`. Não inclua credenciais ou dados de pacientes.

## Atualização automática do Console

O Console verifica a versão publicada em `/version.json` a cada 60 segundos enquanto há uma sessão ativa. Quando encontra uma versão diferente, exibe um aviso e atualiza automaticamente assim que não houver edição, painel aberto, ação em andamento ou anotação pendente de sincronização. O botão **Atualizar agora** permite antecipar a atualização quando a tela estiver segura.

**Checklist obrigatório de publicação:** mantenha o valor de `version` em `version.json` igual ao conteúdo de `<meta name="console-version">` no `index.html`. Incremente os dois valores em todo deploy que altere a aplicação. O `vercel.json` desativa o cache do documento principal e do arquivo de versão para que a verificação receba os dados publicados mais recentes.

Na primeira publicação desse mecanismo, quem já estiver com uma sessão antiga aberta precisará atualizar a página uma vez para carregar o verificador. Depois disso, as próximas versões serão detectadas automaticamente.

## Permissões

**Administrador:** gerencia usuários e informações compartilhadas.

**Membro:** consulta informações, copia conteúdos e organiza seus favoritos.

## Objetivo

Agilizar os atendimentos, padronizar orientações e facilitar o acesso às informações utilizadas pela equipe.

## Observações

- O acesso é individual.
- As informações compartilhadas ficam armazenadas no Supabase.
- Não devem ser armazenados dados sensíveis de pacientes, senhas ou credenciais.
- O sistema não substitui as plataformas oficiais de atendimento.

---

Desenvolvido para uso interno da equipe de suporte.
