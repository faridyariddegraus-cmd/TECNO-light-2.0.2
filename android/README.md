# TECNO LIGHT — Android (2.1-dev, base N0)

Aplicativo Kotlin/Android SDK, separado da PWA e do projeto iOS. Esta versão **não é uma IA generativa**: contém utilidades reais para hora, data, aritmética simples e ajuda. Usa o reconhecimento estritamente local do Android (API 31+, quando disponível), oferece escolha entre vozes em português que o mecanismo declara não exigir rede e alterna a escuta com a síntese. Não há permissão INTERNET, gravação persistida, rotina em segundo plano, chave de API ou serviço remoto. Nenhuma voz masculina é garantida: a seleção depende das vozes instaladas e deve ser testada pelo usuário.

A captura começa apenas por toque e autorização do microfone. Botão Interromper e expressão “pare” encerram a conversa; o app também cancela a captura e a síntese ao ir ao segundo plano. O diálogo roda no primeiro plano e para quando a escuta ou síntese falha. Android 26–30: entrada textual e síntese local quando disponível. Android 31+: voz local somente quando o sistema declarar sua disponibilidade. O idioma português deve estar instalado no serviço local; não há download automático.

## Compilação

Requisitos: JDK 17, Android SDK 35, Build Tools 35.0.0, Gradle 8.11.1, AGP 8.9.2, Kotlin 2.1.21. Abra esta pasta como projeto Gradle no Android Studio. Não há wrapper binário no repositório. Em ambiente autorizado com as ferramentas instaladas:

```sh
gradle :app:testDebugUnitTest :app:assembleDebug
```

APK de depuração esperado: `app/build/outputs/apk/debug/app-debug.apk`. Não altere políticas do aparelho nem ignore bloqueios de instalação. Uma versão de distribuição exige assinatura apropriada. Nenhum APK foi criado durante esta revisão no ambiente Linux (Gradle, Kotlin e SDK Android não estão instalados). Os testes JUnit estão escritos, mas **não foram executados** neste ambiente. Voz e comportamento em dispositivo físico permanecem não validados.

## Próxima integração

Gemma/runtime nativo, catálogo e verificação de arquivos existentes, detecção de capacidade e gestão de RAM, memória protegida e contratos completos MAESTRUS/NMENOS/RELAY permanecem pendentes. Nenhum botão afirma executá-los. A base atual declara o nível N0 e oferece fallback textual honesto.

Referências oficiais:
- https://developer.android.com/reference/android/speech/SpeechRecognizer
- https://developer.android.com/reference/android/speech/tts/TextToSpeech
- https://developer.android.com/reference/android/speech/tts/Voice
- https://developer.android.com/build/releases/agp-8-9-0-release-notes
