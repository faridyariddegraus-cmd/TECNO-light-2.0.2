# TECNO LIGHT 2.0.2

Assistente pessoal **voice-first**, offline-first, multiplataforma e sem dependência obrigatória de APIs externas.

## Estado verificável
Esta é uma **base inicial de desenvolvimento**, não um aplicativo iOS compilado. Não há integração ativa com Apple Foundation Models, modelo generativo embarcado, voz premium ou conversa full-duplex nativa. Não declarar esses recursos como prontos.

## Princípios
- O usuário escolhe entre os mecanismos de IA **efetivamente disponíveis**; mecanismos não detectados aparecem indisponíveis.
- Nenhuma chave de API é solicitada nesta etapa.
- Conversação por voz deve ter escuta, detecção de pausas, interrupção da fala (barge-in), síntese, cancelamento e indicadores de privacidade.
- Vozes são descobertas no dispositivo; vozes premium externas não são incluídas sem arquivos e licenças verificadas.
- O projeto antigo permanece independente.
- Segurança SHIELD: microfone com permissão explícita, indicadores e nenhuma gravação bruta persistida por padrão.
- ZERO: uso adaptativo de energia e recursos.
- NMENOS: memória local e exportação sob controle do usuário.

## Estrutura
- `web/`: protótipo de seleção de vozes e demonstração de fluxo de voz usando APIs do navegador, quando disponíveis.
- `ios/`: contrato e ponto de partida Swift para Foundation Models, Speech e AVSpeechSynthesizer.
- `docs/`: arquitetura e limitações.

## Testar a versão web
Servir a pasta `web` por HTTPS ou localhost (por exemplo `python3 -m http.server 8080 --directory web`). A interface web NÃO usa Foundation Models da Apple. Voz e reconhecimento de fala no navegador dependem de suporte e podem usar serviços do navegador/SO; portanto não são garantidamente offline. Para processamento estritamente local, usar uma implementação nativa verificada.

## Próximas etapas
Implementar aplicativo iOS nativo, verificar APIs Apple disponíveis no SDK alvo, testar no aparelho, depois integrar motor de conversa, seleção de voz, memória e demais agentes. Android terá adaptador próprio. Não colocar segredos em repositório público.
