# Aplicativo nativo iOS — código-fonte

## Requisitos
- Mac com Xcode e SDK iOS que inclua o framework FoundationModels.
- iPhone compatível com Apple Intelligence e modelo disponível.
- Permissões de microfone e reconhecimento de fala.
- Configurar o deployment target conforme a versão do SDK que oferece FoundationModels (iOS 26 ou superior).

## Montagem no Xcode
1. Criar projeto iOS App em SwiftUI, com deployment target iOS 26+.
2. Adicionar todos os arquivos de `ios/TecnoLight/` ao target do aplicativo.
3. Adicionar as descrições de privacidade no Info.plist:
   - `NSMicrophoneUsageDescription`: "TECNO precisa do microfone para conversar por voz."
   - `NSSpeechRecognitionUsageDescription`: "TECNO transcreve sua fala para responder."
4. Assinar com uma equipe Apple autorizada e compilar no Xcode.
5. Testar disponibilidade do modelo, reconhecimento offline pt-BR, vozes instaladas, áudio e interrupções no iPhone.

## Funcionalidade implementada em fonte
- Seleção de motor de IA com disponibilidade real do Foundation Models.
- Sessão de geração textual local via FoundationModels.
- Captura de microfone e reconhecimento de fala local, **se disponível**.
- Seleção de voz do sistema, síntese e amostra.
- Botões para iniciar, concluir fala e interromper.
- Continuidade de contexto dentro de uma sessão Foundation Models.

## Limitações explícitas
- Não há compilação, assinatura nem teste em iPhone nesta entrega.
- Não há detecção automática de fim de fala por VAD, nem barge-in full-duplex; "Concluir fala" encerra o turno manualmente.
- Não há pacote Fish Speech ou vozes de terceiros incluídos.
- Não há IA Android, nem sincronização com o TECNO principal.
- Apple Foundation Models pode não estar disponível por idioma, configuração ou dispositivo. A disponibilidade do modelo não garante reconhecimento de fala local em pt-BR.
- Swift APIs podem exigir pequenos ajustes conforme a versão exata do Xcode; validar com compilação.
