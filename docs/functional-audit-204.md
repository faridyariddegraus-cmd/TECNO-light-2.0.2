# TECNO LIGHT 2.0.4 — revisão dos controles

## Web
- Modo Apple: o envio abre URL do Atalhos; a transcrição não lança app após operação assíncrona. A resposta é importada explicitamente, nunca simulada ou declarada verificada. A espera possui prazo, cancelamento e bloqueio de mudança de projeto. Clipboard exige ação; fallback de colagem manual.
- Modo WebLLM: só consulta o catálogo quando selecionado. Sem GPU, não baixa modelo e informa alternativa local. Download, cancelamento, progressão, autoteste e recarga autorizada têm funções concretas.
- Modo local: comandos determinísticos; perfis de IA desabilitados, sem simulação de raciocínio generativo.
- Voz: início/fim, voz selecionada, prévia, testes de tom e síntese, cancelamento, opção de autorizar voz via rede. Controle indisponível fica desabilitado com diagnóstico; desligar autorização ou colocar captura em segundo plano interrompe operação.
- Memória: criação/seleção de projeto, notas, remoção, limpar histórico, abrir/bloquear cofre, isolamento de projeto. Confirmação de perda de memória de sessão. Não se persiste texto da transferência sem cofre autorizado.
- Diagnóstico e PWA: verificação de plataforma, motor local (quando selecionado), áudio, pacote de idioma quando suportado, instalação do shell, atualização.

## iOS
Projeto Xcode com modelo do dispositivo, verificação real de disponibilidade e idioma, geração, transcrição e síntese. O build de simulador não valida disponibilidade de hardware, nem instala no iPhone.

## Validação
Testes unitários e de integração com APIs simuladas, não reprodução de hardware. Teste real de Atalhos requer configuração e ação do usuário no dispositivo, conforme docs/apple-shortcut.md. Permanecem pendentes integração completa de ZERO, SHIELD, VERITAS, PHOENIX, CHRONOS, RELAY, CONCLAVE, automações reais e versão Android. Não há botões anunciando esses recursos como operacionais.
