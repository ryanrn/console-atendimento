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

## Tecnologias

- HTML, CSS e JavaScript
- Supabase — banco de dados e autenticação
- Vercel — hospedagem

## Patch Notes

A tabela `public.console_atualizacoes` armazena o histórico de versões. A configuração está dividida em duas migrations, que devem ser aplicadas nesta ordem:

1. `supabase/console-atualizacoes.sql` — cria a tabela, políticas RLS, índices e registros históricos.
2. `supabase/console-atualizacoes_privileges.sql` — restringe os privilégios SQL explícitos, deixando `anon` somente com leitura.

As duas migrations já foram aplicadas no projeto Supabase conectado.

- Usuários não autenticados consultam somente registros publicados e não arquivados, exibidos na tela de login.
- Administradores ativos podem criar, editar, publicar, retirar do ar e arquivar atualizações.
- Rascunhos e itens arquivados permanecem restritos a administradores ativos pelas políticas RLS.
- O script também insere três notas históricas referentes a alterações registradas no GitHub em 10/11/2026. O seed evita duplicação em execuções posteriores.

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
