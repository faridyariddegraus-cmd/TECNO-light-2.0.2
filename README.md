# TECNO LIGHT 2.1.0-dev.1 — Reconstrução integrada (desenvolvimento)

**Estado:** código experimental para validação, não release estável. A publicação Pages anterior não foi substituída. Não há APK/IPA pronto.

- Web: preferência automática por voz portuguesa masculina/qualidade superior quando o catálogo do dispositivo a identifica; eSpeak fica como contingência voluntária. ORIÓN/Faber neural é experimental, com validação de PCM e replay do WAV.
- Modelos: tentativa de recuperação sem baixar pesos novamente, somente em cache compatível, e inferência de teste antes de anunciar prontidão. O perfil protegido do iPhone continua excluindo modelos pesados e WebGPU; cache Gemma de outro app/origem não é acessível.
- Projetos: diga "Defina frase de ativação scouting mode" no projeto selecionado e depois "Scouting mode". Diga "Defina estilo de projeto respostas em tópicos" para preferências próprias. Cofre existente é preservado.
- CONCLAVE reduzido: `/conclave pergunta` faz análise e revisão sequenciais em um modelo local já preparado, sem fingir independência ou uso de ferramentas.
- iOS: fonte SwiftUI com acesso direto ao modelo Apple quando suportado, sem alternância com Atalhos no aplicativo nativo; memória opcional protegida. Compilação/assinatura e teste físico pendentes.
- Android: nova base Kotlin de voz local e utilidades; sem Gemma integrado nem APK compilado.

[Relatório de desenvolvimento](docs/reconstruction-21.md) · [Rastreabilidade e portões](docs/traceability-21.md) · [Android](android/README.md) · [iOS](ios/README.md)

## Referência histórica da versão 2.0.9 (não são instruções para a branch 2.1)

# TECNO LIGHT 2.0.9 — Integração VOX Essencial

**Interface web:** https://faridyariddegraus-cmd.github.io/TECNO-light-2.0.2/web/index.html?v=2.0.9

O repositório preserva seu nome original. A interface usa três modos reais, sem chaves ou APIs pagas de IA:

| Modo | O que executa |
|---|---|
| Apple Intelligence via Atalhos | Entrega pergunta e contexto ao atalho local do iOS criado pelo usuário; importa explicitamente a resposta que o usuário colar. |
| Modelo no navegador (padrão) | WebLLM com WebGPU, ou alternativas CPU/WASM experimentais, autorização, download e autoteste de inferência. Sem sair da tela. |
| Utilidades locais | Comandos determinísticos de horário, data, projetos e anotações. Sem inferência generativa nem dependência de GPU. |

## Primeiro uso no iPhone
**Importante:** esta revisão usa VOX Essencial por padrão no iPhone compatível, com síntese de PCM/WAV no aparelho, sem depender de SpeechSynthesis. Utilidades protegidas no primeiro acesso e após interrupção, IA e ORIÓN sob demanda. Confira [auditoria de integração 2.0.9](docs/acceptance-209.md).
1. Abra o link da versão, toque **Conversar** e diga “Que horas são?” no modo protegido. Para testar apenas a cadeia de áudio, toque **Testar escuta e voz**. Esse teste não baixa um modelo de IA. A voz sintética local Essencial precisa de cerca de 3,3 MB de arquivos autorizados uma vez; seu WAV pode ser reproduzido diretamente na página se a saída automática permanecer inaudível. Quando o navegador não expõe recursos locais de fala, o app pede autorização explícita para os serviços de voz do aparelho, que podem usar internet. A escolha é revogável. A saudação e o eco devem ser realmente ouvidos; um evento JS sozinho não confirma som físico.
2. Se a voz passar no teste, toque **Preparar IA leve** (iPhone), autorize o modelo sugerido ou escolha outro em Inteligência e voz. Use Wi-Fi; o download inicial pode ser grande. Caso um modelo falhe, selecione alternativa explicitamente.
3. Toque **Conversar** e fale. A experiência por turnos tenta voltar à escuta depois da voz e permite encerrar dizendo TECNO, pare quando escutando. Se o Safari bloquear a nova escuta automática, haverá necessidade de novo toque.
4. O caminho Apple Intelligence via Atalhos permanece opcional e manual, nunca substitui silenciosamente o modo direto. A PWA não acessa o framework Swift. Veja [configuração e limites](docs/apple-shortcut.md).
5. Para o modelo Apple local direto, a implementação nativa exige compilação, assinatura autorizada e teste físico, não é IPA disponível.

Confira a [auditoria atualizada de todos os requisitos originais](docs/acceptance-209.md) e a [auditoria anterior](docs/acceptance-207.md).

## Modelo no navegador
O catálogo WebLLM detecta modelos WebGPU. Alternativas CPU/ONNX WASM com Transformers.js 3.8.1: SmolLM2 135M q8 (~137 MB de pesos; inglês prioritário) ou Qwen2.5 0.5B q8 (~512 MB; multilíngue), experimental e não validado no iPhone. Confirme o download em Wi-Fi e aguarde autoteste. Estimativas de GPU são VRAM, não tamanho de download; CPU indica pesos principais, não RAM ou custo total. Fora do iPhone, o início automático usa somente cache confirmado de modelo previamente autorizado; se o cache desaparecer, confirme novamente. O runtime CDN tem versão fixa; o cache de pesos não garante todos os recursos offline. Cancelar descarrega o motor. Não há mudança silenciosa do motor, nem API de inferência externa.

## Utilidades locais
Digite /ajuda, /hora, /data, /projetos, /notas, /estado. Crie notas e projetos com /nota texto e /projeto nome ou diga “anote ...”, “crie projeto ...”, “ative projeto ...”. Funcionam sem GPU nem modelo; a voz ainda depende do navegador. As respostas são explicitamente determinísticas.

## VOX Essencial
O eSpeak-NG em português brasileiro usa um runtime gratuito de cerca de 3,3 MB obtido do upstream fixado, com SHA-256 conferido, renderização local em worker, áudio PCM/WAV e controles de mídia. Não é voz neural. O usuário autoriza o download; não envia suas respostas a serviços de voz. Cache pode ser removido pelo navegador. Veja fontes/licença, testes e limitações na auditoria.

## ORIÓN (VOX)
ORIÓN é um perfil, não um modelo proprietário específico. A web disponibiliza a opção experimental Piper/VITS Faber em português brasileiro (aprox. 63 MB de pesos, mais runtime), via @diffusionstudio/vits-web 1.0.3. No iPhone o runtime neural é preparado apenas no modo Utilidades locais e liberado antes da IA. O download exige autorização, o cache OPFS é consultado, e a interface só habilita essa voz após gerar um WAV válido. O uso posterior verifica o cache; não ativa nova transferência de pesos sem autorização quando o cache desaparece. A execução real e a qualidade vocal exigem teste no aparelho; o runtime pode precisar de internet mesmo com pesos armazenados. Sem API paga ou serviço de inferência de voz.
O app nativo usa o perfil local a partir das vozes Apple instaladas (não o Piper nem Fish Speech). A sessão do Foundation Models é preparada automaticamente na abertura, sem abrir Atalhos e sem ligar o microfone antes de autorização.

## VOX, memória e agentes
A captura e a reprodução são independentes da IA. Reconhecimento local obrigatório por padrão. O usuário pode optar por serviços de voz do navegador que podem usar rede (consentimento salvo no dispositivo e revogável; não é IA generativa do TECNO). Transcrição Apple exige toque em Enviar para abrir Atalhos, pois navegadores podem restringir lançamento externo sem gesto. Teste som, voz e reconhecimento separadamente. Não há full-duplex.
A memória separa projetos, notas e histórico. Cofre AES-GCM/PBKDF2 opcional, senha 12–256 caracteres. Abrir cofre existente troca a memória de sessão, bloquear limpa estado da página. Não guarde chaves, documentos ou dados sensíveis: origem, conteúdo CDN, clipboard e dados em memória têm limitações. Sem sincronização. Os 12 agentes são perfis consultivos de um modelo, não agentes autônomos; indisponíveis no modo determinístico.

## iOS nativo
Existe agora um projeto Xcode real em [ios/](ios/README.md) com FoundationModels, VOX nativo, perfis consultivos e diagnóstico local. A CI usa macos-26 padrão e público para compilação de simulador sem assinatura. Isso não fornece IPA instalável; assinatura Apple e teste físico permanecem necessários. Não há APK Android nesta versão.

## Instalação e validação
No Safari: Compartilhar → Adicionar à Tela de Início. O service worker armazena apenas a interface estática. Não garante IA offline.
`node --test tests/*.test.mjs` valida módulos, integração simulada e cache. GitHub Actions executa testes web; GitHub Pages publica a partir da branch configurada no repositório. O workflow manual de publicação é separado. Não há garantia de execução de voz/GPU/Apple Intelligence sem teste no dispositivo.
