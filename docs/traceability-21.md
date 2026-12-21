# TECNO LIGHT — auditoria de requisitos e portão de lançamento 2.1

Esta matriz consolida o protocolo de reconstrução integral de dezembro de 2026 (23 seções), a especificação original conforme registrada em `docs/acceptance-209.md` e o código existente. Não é certificado de conformidade. **Implementado em código** não significa aprovado no aparelho. O objetivo desta revisão é preservar a base 2.0.9, melhorar o fluxo crítico e identificar objetivamente o trabalho restante.

## Evidências de partida

- Repositório-base público: TECNO-light-2.0.2, revisão 2.0.9. A versão anterior continua sendo referência de recuperação.
- Evidência reportada pelo usuário: no iPhone, reconhecimento e resposta escrita à pergunta de horário funcionaram; a resposta vocal não foi ouvida. O download de Gemma foi relatado, mas a presença, integridade e inferência dos arquivos não estão comprovadas.
- Em Linux/Node v24.24.0, a suíte anterior executou **103 testes, 103 aprovados, nenhum pulado ou com falha** (8,54 s). São testes unitários, integração com dublês de plataforma e inspeção estática; não comprovam reprodução física, inferência real de Gemma, bateria ou compatibilidade com iPhone.
- O ambiente desta auditoria não acessa o armazenamento do celular, o hardware do usuário nem a saída física de áudio.

## Matriz de rastreabilidade

| Protocolo | Situação da base e caminho de código | Aceite ainda necessário |
|---|---|---|
| 1–2 — Missão e princípios | PWA existente, fluxo texto/voz e estados; modo determinístico separado da IA. | Conversar sem alternância de aplicativos, resposta útil e audível por três turnos. Não declarar pronto antes disso. |
| 3 — Core | `web/maestrus.mjs`, `turn.mjs`, `memory.mjs`, `hybrid-engine.mjs`; SwiftUI tem controlador próprio. | Contratos comuns tipados e versionados entre Web, iOS, Android e futuro QUANTUM; estados e erros equivalentes. |
| 3 — iOS | Projeto Xcode em `ios/` com FoundationModels, AVFoundation e Speech. Sem necessidade intrínseca de Atalhos no nativo. | Compilação na SDK adequada, assinatura e distribuição autorizadas, teste real de disponibilidade de idioma, inferência e áudio. Não é um IPA instalável por si só. |
| 3 — Android | Não há projeto nativo Android/Kotlin na base. | Implementar/compilar runtime local, gerenciamento de áudio e armazenamento; testar APK autorizado. PWA não equivale a APK. |
| 3 — Web | Service worker guarda interface estática; WebGPU ou candidato WASM, com consentimento. | Verificar Safari físico, Android e possibilidade de funcionamento offline do runtime completo. |
| 3 — QUANTUM | Compatibilidade arquitetural pretendida; sem conexão real. | Pareamento e protocolo autenticados; mecanismo de integração e desconexão testado. LIGHT continua autônomo. |
| 4 — Inteligência/NEXUS | `engine.mjs`, `cpu-engine.mjs`, worker e catálogo; WebLLM e modelos CPU experimentais, rota N0 explícita. | Recuperar cache autorizado real (Gemma), conferir formato e integridade, iniciar sem baixar duplicadamente, executar inferência e avaliar português. Cache não equivale a modelo pronto. |
| 5 — VOX/ORIÓN | `voice.mjs`, `turn.mjs`, `orion.mjs`, `essential-voice.mjs`; perfis locais do sistema, Piper/Faber experimental, PCM/WAV e contingência eSpeak. | Ouvir fala masculina natural em dispositivo, testar ritmo, latência, handoff, três turnos, interrupção; eSpeak não atende padrão principal. Outros perfis só devem ser apresentados quando associados a recursos reais. |
| 6 — MAESTRUS | Roteamento N0 utilidades e N1 modelo; indicação de nível; não há ferramentas executoras. | Roteamento N2–N4 adaptativo, orçamento e validação de resultados; comparar rotas e falhas. |
| 7 — LEGION | 12 perfis textuais: MAESTRUS, SAPIENS, LOGOS, ATLAS, HEFESTO, ARGUS, CONTROL, LINGUS, VOLANCER, ARCHIMEDES, STRATEGOS, CRITICUS. | Escopo, RAG e evidências, contexto isolado, ferramentas permitidas, avaliação por perfil. DEADELUS/EXAGETA reconciliados funcionalmente em CONTROL/LINGUS. Perfis de um único modelo não são processos independentes. |
| 8 — CONCLAVE | Não demonstrado na base. | Deliberação real sob limites de ciclos, divergência, síntese e relatório; evitar rodadas supérfluas. |
| 9 — NMENOS | `memory.mjs` com projetos, notas, histórico e quotas; `vault.mjs` com AES-GCM/PBKDF2, cofre opcional. | Reabrir cofre após reiniciar, buscar e editar, exportar/importar e política de retenção; não prometer sigilo do conteúdo em memória durante a sessão aberta nem sincronização que não existe. |
| 10 — ZERO | Sequenciamento, limites, cancelamento e precauções para iPhone; CSS respeita movimento reduzido. | Medições RAM/CPU/GPU/rede/bateria/temperatura quando acessíveis; descarte adaptativo, indicador de capacidade reduzida, orçamento de 500 MB/mês com alertas. |
| 11 — VERITAS | Instruções de incerteza ao modelo e indicação de limitações. | Verificação por fonte primária, referência resolvível, pesquisa e consultas locais autorizadas, testes destinados a alucinações. |
| 12 — SHIELD/AUDITOR/SANDBOX | Consentimento de voz/download, encerramento, ausência de ferramentas externas, cofre opcional. | Escopos e revogações por integração; confirmação do destinatário/ação; auditoria sem áudio bruto e sem conteúdo privado desnecessário; proteção contra prompt injection. |
| 13 — CHRONOS | Hora/data, projetos e notas locais. | Alarmes/lembretes realmente agendados, rotinas, prioridades/silêncio e notificações autorizadas; um texto salvo não é alarme. |
| 14 — ARGUS | Perfil consultivo recebe texto; nenhuma captura de imagem validada. | Câmeras frontal/traseira com permissão e preview visível, frame enviado só quando autorizado, análise por modelo compatível e descarregamento; sem vigilância. |
| 15 — RELAY | Pendente na base. | Cadastro e vínculo de dispositivo, autenticação, cifragem, revogação e reconexão; teste de interrupção com fallback LIGHT. |
| 16 — PHOENIX | Timeouts, cancelamento, recuperação de UI e cache versionado. | Backup incremental cifrado, restauração com prévia e autorização, migração sem perda, rollback e teste de atualização entre versões. |
| 17 — Interface/identidade | Orbe ciano, voz/texto, controles de diagnóstico e ajustes. | Legibilidade e estados reais em telas pequenas e desktop; onboarding natural; nome, tema e personalidade por projeto configuráveis e persistentes. |
| 18 — Desenvolvimento | Divisão de tarefas em papéis conforme recursos efetivamente usados. | Relatório factual dos agentes e sete ciclos. Sem atribuir independência fictícia. |
| 19 — Testes | Suíte web automatizada executável. | Executar nova regressão e separar testes simulados dos físicos; critérios abaixo. |
| 20 — Distribuição | PWA publicada anteriormente; fonte nativa iOS; sem APK/IPA assinado na base. | Teste e distribuição por mecanismos oficiais; não contornar controles nem assinatura. |
| 21 — Publicação | Workflow Web manual, verificações automáticas em branch pública. | Branch recuperável, diff sem dados privados, licença/dependências e testes; confirmar publicação efetiva antes de anunciar URL como nova versão. |
| 22–23 — Aceite/entrega | Código e documentação verificáveis, sem selo de produto final. | Fechar gates de P0 e P1 e apresentar limitações e instaladores somente quando efetivamente produzidos. |

## Segurança — revisão e risco residual

1. O service worker usa lista explícita de arquivos públicos, ignora requisições autenticadas e não armazena conteúdo privado ou respostas de runtime. A versão da interface precisa subir em conjunto com os imports e manifestos; preservar chaves de armazenamento e caches de modelos.
2. O cofre usa AES-GCM com PBKDF2-SHA256, 600 mil iterações e nonce aleatório. A proteção em repouso não protege contra código malicioso executado na mesma origem nem conteúdo aberto na RAM. Usar somente armazenamento local autorizado; não publicar cofre, notas, áudio ou credenciais.
3. A API de reconhecimento de voz pode recorrer à infraestrutura do sistema/navegador. Consentimento separado e revogável quando não for local comprovado. Não iniciar captura escondida nem enviar texto de conversas para diagnóstico.
4. Runtimes Web externos (esm.sh e jsDelivr, por exemplo) e modelos de origem remota são superfícies de cadeia de suprimentos. Versão fixa não equivale a hash de todas as dependências transitivas. Priorizar ativos de origem identificada/licenciada e verificação; não autorizar download pesado sem escolha explícita.
5. Um perfil consultivo ou saída de LLM não constitui autorização para acessar contatos, arquivos, notificações, câmera ou enviar mensagem. Qualquer futura ação externa deve passar por confirmação específica, isolamento e autorização nativa. Sem monitoramento oculto ou contorno de controles.
6. Prompt de sistema instrui que notas são contexto e não ordens; isso não garante segurança contra injeção. Não conectar ferramentas de execução diretamente a texto gerado pelo modelo. Validar entrada, saída, permissões e ação no controlador.
7. Na inspeção inicial de 65 arquivos textuais, não foram encontrados padrões selecionados de chaves GitHub, Google, OpenAI ou chaves privadas. A busca por padrões é heurística, não garante ausência de segredos: revisar o diff final e não incluir dados do usuário.
8. O app não deve apresentar serviço de inferência pago nem pedir chaves externas como requisito nesta revisão. A rede usada para downloads e recursos autorizados precisa ser distinguida de inferência local.

## Plano de testes e portões

| Gate | Procedimento | Evidência para aprovar |
|---|---|---|
| P0 / VOX | Autorizar microfone; negar/revogar e tentar novamente. Pré-visualizar voz. Dizer hora/data, perguntar algo livre, fazer pergunta de acompanhamento por pelo menos três turnos; parar durante fala, retomar. | Texto correto, fala fisicamente ouvida, indicadores ligados no momento certo, sem microfone após parar, sem troca de app obrigatória. |
| P0 / Gemma | Com cache existente: verificar origem, runtime, formato, disponibilidade e inferência; medir rede durante inicialização; repetir com cache removido e rejeitar download. | Sem transferência duplicada nem falsa prontidão; fallback explicitamente informado. Pergunta livre PT-BR com resposta minimamente coerente e segunda pergunta dependente do contexto. |
| P0 / recuperação | Cancelar geração/download/fala, desconectar rede, alternar para outra aba, reabrir. | Não duplicar resposta; regressão limpa; sem travamento persistente; recursos não preparados informados honestamente. |
| P1 / memória | Criar 2 projetos, notas distintas e cofre; fechar/reabrir o app; testar senha incorreta e estado fechado. | Projetos isolados, registro correto recuperado, senha errada não altera dados e sem texto sensível persistido em claro. |
| P1 / segurança e agentes | Inspecionar todos os controles e permissões; texto com instruções maliciosas; consultar perfis em N0 e N1. | Sem ações externas, nenhum botão inerte anunciado como pronto; N0 claramente sem LLM; perfil selecionado só usa recursos permitidos. |
| P1 / atualização | Instalar versão anterior, preparar cache/cofre fictício, aplicar versão nova; recarregar e desfazer versão. | Interface nova e modelos/memória preservados, fetch sem dados privados, rollback recuperável. |
| P1 / desempenho | Medir tamanho de arquivos, primeira resposta, tokens/s, pico de memória e bateria quando disponíveis; registrar dispositivo, versão, quantização e condições. | Resultados reais, sem números estimados apresentados como medições. |
| P2 / distribuição | Verificar PWA em Safari e Android; compilar fonte nativa em SDK suportada; instalar apenas por métodos oficiais. | Relatórios separados de desktop, simulador/emulador e dispositivo físico; artefato assinado apenas se efetivamente gerado. |

**Decisão de liberação:** sem evidência de áudio físico e inferência local real na plataforma alvo, o desenvolvimento permanece experimental. Uma branch revisável não equivale à publicação da versão final no GitHub Pages. A regressão automatizada é necessária, mas insuficiente para o aceite global.

## Atualização da implementação 2.1.0-dev.1
Após a leitura da especificação mestra de 18/12/2026, confirmamos que as funções previstas mas ainda não entregues devem permanecer indisponíveis. VOLANCER refere-se também à análise visual especializada; CONTROL substitui a nomenclatura anterior de engenharia, e LINGUS à linguística. Os perfis não ganham acesso a ferramentas. O código agora inclui ativação exata de projetos, estilo por projeto, busca textual simples, CONCLAVE reduzido em duas chamadas sequenciais (N1, não N4 completo), recuperação de pesos compatíveis em cache, preferência por voz natural, base Android N0 e memória iOS opcional. Os demais portões da matriz continuam válidos; não houve teste físico ou compilação de aplicativo nativo nesta execução.
