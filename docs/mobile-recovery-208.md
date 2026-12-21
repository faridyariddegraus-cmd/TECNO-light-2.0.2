# TECNO LIGHT 2.0.8 — Proteção do Safari

Relato de 21/12/2026: após tocar em Conversar, o iPhone transcrevia e, no momento da resposta, o Safari exibia a mensagem de problema repetido. A captura de tela não permite distinguir encerramento por memória, erro nativo de WebKit ou outro motivo. Não há log físico do aparelho.

Alterações:
- Primeiro início da atualização no iPhone entra em utilidades locais protegidas (exceto escolha explícita anterior de Atalhos). Uma sessão interrompida também retorna a utilidades. Dados do cofre e caches existentes não são apagados.
- A recuperação usa o armazenamento da aba para conservar somente estágio técnico e horário, sem áudio, pergunta ou resposta. Uma recarga abrupta pode deixar o marcador para a próxima sessão; o mecanismo é best-effort, não um detector de crash inequívoco.
- VOX reutiliza informações de capacidades e vozes; não cria recognizers repetidamente ao atualizar botões; espera 450 ms após o encerramento nativo de captura e síntese antes da próxima operação de áudio. Não promete full duplex ou reabertura automática no Safari.
- O teste de voz no iPhone libera a IA e o runtime neural antes de executar o eco com voz do sistema. Consentimento prévio para utilização de serviços de voz que podem usar rede permanece obrigatório.
- Modelo local iOS sob demanda: apenas SmolLM2 135M q8 experimental, 48 tokens novos no máximo e contexto limitado; GPU/Gemma e Qwen grandes temporariamente ocultos para prevenir picos de memória. Pesos principais ~137 MB, fora runtime; português não validado. A aplicação não inicia esses pesos automaticamente, mesmo quando já estão em cache.
- ORIÓN ainda está disponível para instalação autorizada no modo Utilidades locais (arquivos antigos preservados), mas não restaura automaticamente e é descarregado antes de preparar IA. Os dois runtimes neurais nunca são iniciados juntos de propósito no iPhone. Durante a conversação generativa, usa-se a síntese do sistema, se autorizada.
- A animação do orbe no iPhone utiliza transformações simples. Nenhuma API paga ou inferência remota acrescentada.

Teste de aceitação no iPhone: abrir a URL 2.0.8, tocar Conversar e perguntar “Que horas são?”. A resposta precisa ser exibida e falada, seguida de retorno à escuta. Seguir pelo botão Preparar IA leve somente após verificar voz; download continua sujeito a consentimento e qualidade não garantida.

O código nativo da 2.0.7 permanece no repositório; sua compilação para simulador sem assinatura foi aprovada na CI da versão anterior. Não existe IPA assinado e testado fisicamente nesta entrega. Os testes automatizados web simulam APIs, não reproduzem o defeito do Safari real. A validação de todos os protocolos continua em [acceptance-207.md](acceptance-207.md).
