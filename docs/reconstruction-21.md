# TECNO LIGHT 2.1.0-dev.1 — Relatório de desenvolvimento

Data: 21/12/2026. Revisão de referência: d79e75cb9b56098c35f6389c6ee5f597c937580a.

## Escopo, arquitetura e método
O protocolo de reconstrução de 23 seções e a especificação mestra de 18/12/2026 foram consultados. Mantemos Web (JavaScript/PWA), iOS (SwiftUI) e Android (Kotlin) separados, com comportamento comum de autorização, fluxo por turnos, estado real e limites de recursos. Não há integração real com QUANTUM. O método utilizou seis agentes independentes (modelos, voz, interface, iOS, Android, auditoria) e um coordenador de implementação e integração. Não foram executados 21 agentes independentes. Os papéis de engenharia, design, testes e segurança foram cobertos por essa divisão, sem equivalência fictícia.

| Ciclo | Trabalho efetivamente registrado |
|---|---|
| 1 Auditoria | Código da revisão 2.0.9 recuperado, 103 testes executados e aprovados; identificação de voz sintética forçada e política de memória móvel. |
| 2 Estrutura | Preservação do núcleo Web, perfis consultivos, armazenamento e rotas; novo esqueleto funcional Kotlin; integração Swift ampliada. |
| 3 IA e voz | Recuperação de cache com política sem download de pesos, testes de prontidão, preferência vocal natural, validação WAV e proteção de cancelamento. |
| 4 Sistemas | Frases de projeto e estilos persistíveis no cofre; recuperação textual relevante; CONCLAVE reduzido com duas gerações sequenciais; memória Swift opcional. |
| 5 Interface | Orbe de estados reais, layout responsivo, controles de voz, status e contingência identificada. |
| 6 Testes | Suite Node: 123 aprovados, zero falhas/pulados; três verificações estáticas Android. Testes físicos e compiladores nativos indisponíveis. |
| 7 Correção | Corrigida regressão de armazenamento da preferência e contrato do cache de versão; regressão 123/123. Preparação de branch separada, sem substituir release estável. |

## Resultado concreto e limites
- Testes automatizados de roteamento, cancelamento, seleção vocal, WAV, cache, memória, perfis e PWA passaram. Testes de voz e IA usam dublês; não representam som ou inferência no iPhone real.
- O runtime pode acessar rede para dependências mesmo na recuperação sem download de pesos. Não há confirmação de arquivos Gemma existentes no dispositivo ou compatibilidade no perfil protegido do iPhone. Nenhuma política de segurança foi alterada.
- Apple Foundation Models nativo usa API do sistema quando disponível. A aplicação iOS não foi compilada nesta execução. Não há IPA ou distribuição assinada.
- Android foi implementado como base N0 com reconhecimento local autorizado e TTS de catálogo instalado; sem modelo generativo, sem SDK/Gradle neste ambiente. Não há APK. Não afirmar funcionamento em dispositivo.
- ORIÓN experimental, sem garantia de naturalidade. A PWA depende dos recursos do navegador, e rearmar o microfone e tocar áudio pode exigir interação do usuário.
- Perfil padrão e configuração por projeto são preferências, não métricas científicas nem autenticação. Nome/paleta personalizados, onboarding completo, visão, câmera, notificações, mensagens, alarme nativo, dispositivos e sincronização seguem pendentes.
- LEGION: 12 perfis consultivos, sem ferramentas ou RAG especializado comprovado; aliases CONTROL/DEADELUS e LINGUS/EXAGETA são nomenclatura, não agentes adicionais. VOLANCER visual especializado e ARGUS câmera real permanecem pendentes.
- ZERO: conservador para iPhone e sequência limitada, não há telemetria física ou medição de consumo de dados, bateria, RAM ou latência real. Não há certificado de desempenho.
- No desenvolvimento não foram solicitadas chaves de API, não houve contratação de serviço pago, nem coleta de conteúdo pessoal. Dependências de terceiros devem passar auditoria de licenças e integridade antes de lançamento.
- O portão de lançamento final permanece fechado. Consulte a matriz de requisitos e o plano de testes em traceability-21.md.

## Migração e rollback
A versão 2.1 atualiza os identificadores de cache da interface apenas; não redefine a origem do cofre nem apaga o cache do modelo. Se uma preferência antiga era VOX Essencial, a primeira execução migra para automático; o usuário pode voltar a escolher a contingência expressamente. Novos campos opcionais de projetos mantêm compatibilidade com o formato anterior; versões antigas podem ignorar os campos e, ao salvar, removê-los. Antes de voltar à versão anterior, salve as configurações necessárias e não altere o cofre sem revisão. A branch main e o commit base ficam preservados.
