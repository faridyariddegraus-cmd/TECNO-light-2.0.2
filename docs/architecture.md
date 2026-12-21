# Arquitetura TECNO LIGHT 2.0.2

## Seleção de mecanismos
Cada adaptador implementa `id`, `displayName`, `availability()`, `capabilities()`, `generate(prompt)`, `cancel()`. `availability` informa disponível, indisponível ou desconhecido, com motivo. A seleção é sempre explícita e persistida localmente; não trocar silenciosamente de IA.

## Pipeline de conversação
1. Permissão de microfone concedida por ação do usuário.
2. Captura e transcrição incremental, quando disponível.
3. Detecção de fim de turno (VAD/pausa) e envio do texto à IA selecionada.
4. Resposta textual transmitida à síntese vocal.
5. Interrupção (barge-in) cancela fala e geração em andamento.
6. Estado visível: ocioso, ouvindo, processando, falando, erro.
7. Sem persistência de áudio bruto por padrão; consentimento explícito para histórico.

## iOS
Aplicativo Swift/SwiftUI necessário para acessar Apple Foundation Models. Detectar disponibilidade real de `SystemLanguageModel` e distinguir modelo ausente, restrito e pronto. `Speech` e `AVFoundation` para transcrição e síntese, com verificação de suporte offline; `AVAudioSession` para rota e interrupções. Implementar gerenciamento de interrupções, eco, Bluetooth e áudio de fundo apenas quando validado. Requer Xcode, SDK compatível, permissões e testes reais.

## Vozes
Prioridade: vozes locais em português disponíveis no sistema, com prévia, velocidade e escolha persistida. Voz masculina grave e natural é preferência, não garantia de disponibilidade. Pacotes do JARVIS original e Fish Speech só após verificação de licença, tamanho, desempenho e origem. Nunca anunciar voz instalada sem arquivo e teste.

## Android
Adaptadores Android SpeechRecognizer/TextToSpeech e eventual modelo local somente quando disponível e validado; não presumir equivalência ao iOS.

## Agentes
MAESTRUS coordena; CONTROL e LINGUS são agentes especiais; NMENOS, SHIELD, ZERO, VERITAS, PHOENIX, CHRONOS e RELAY preservam contratos anteriores. Nenhum agente simulado deve ser descrito como executando inferência real.

## Segurança
Não usar serviços pagos, nem embutir chaves no cliente; minimizar dados, confirmar ações externas e documentar limitações de cada motor.
