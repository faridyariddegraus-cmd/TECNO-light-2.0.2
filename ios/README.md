# Aplicativo nativo iOS (código fonte)

Projeto SwiftUI para iPhone e iPad com iOS 26 ou posterior. O app usa `SystemLanguageModel.default` (Apple Foundation Models no dispositivo), sem APIs de IA externas, chaves ou modelos Gemma adicionais. A PWA tem integração independente e não acessa diretamente o framework Swift.

## Requisitos e abertura
- Xcode com SDK do iOS 26 ou posterior. Abra `TecnoLight.xcodeproj` e use o esquema `TecnoLight`.
- Para executar em iPhone físico, são necessários um aparelho compatível, Apple Intelligence habilitada e pronta, suporte ao idioma e assinatura Apple devidamente autorizada. Não é um IPA assinado.
- Para somente compilar em simulador, sem assinatura:
  ```sh
  xcodebuild -project ios/TecnoLight.xcodeproj -scheme TecnoLight \
    -configuration Debug -destination 'generic/platform=iOS Simulator' \
    CODE_SIGNING_ALLOWED=NO build
  ```
- O workflow `ios-native.yml` usa apenas runner padrão `macos-26` em repositório público e confirma compilação e permissões declaradas. Compilação não confirma funcionamento físico do modelo ou áudio.

## Funções
- Na versão 2.0.7, fila de retorno à escuta invalidada ao parar ou interromper; finalização da transcrição aguarda resultado definitivo com prazo; tratamento de interrupção do sistema e remoção de dispositivo de áudio. O botão pode interromper a fala para iniciar nova escuta; não é barge-in acústico. Teste de voz independente do modelo e fallback ORIÓN quando identificador salvo desaparece.
- Verificação de disponibilidade em primeiro plano e contexto recente limitado entre rotações de sessão. Nenhuma alegação de áudio de aparelho físico ou IPA instalado.
- Preparação automática da sessão Apple quando o aplicativo entra em primeiro plano; pré-aquecimento omitido no modo de baixo consumo. Não abre Atalhos, não cria geração fictícia e não inicia o microfone sem ação.
- ORIÓN é o perfil padrão de VOX: prefere uma voz masculina portuguesa instalada, com prioridade a pt-BR e qualidade mais alta; aplica tom ligeiramente mais grave. Se não existir uma voz masculina, informa a alternativa escolhida. Não representa pesos Fish Speech instalados.
- Verificação real da disponibilidade do Apple Foundation Models e do português brasileiro.
- Autoteste explícito que só declara geração bem-sucedida depois de receber texto não vazio do modelo.
- Os 12 perfis consultivos são instruções diferentes aplicadas ao modelo local, não ferramentas de controle remoto. Mudar de perfil descarta a sessão anterior.
- Mensagens digitadas e transcrições, resposta textual, cópia, prévia da voz sem modelo, seleção e velocidade da voz instalada.
- Transcrição explícita independente da IA; reconhecimento exige suporte no dispositivo e não faz fallback de áudio para servidores.
- Conversação por turnos (escuta, processamento, síntese, retorno à escuta), com botão Parar. Interrupção, negação de permissão e callbacks obsoletos não liberam geração paralela.
- Limites de contexto: sessão breve (até quatro turnos; mensagens limitadas a 2200 bytes) para reduzir recursos. NMENOS permite guardar, opcionalmente, até 12 trechos de turnos concluídos (7 dias, poda ao abrir/salvar), em arquivo protegido pelo iOS e excluído do backup automático. A recuperação inclui somente os dois últimos trechos do perfil ativo. É possível revisar, apagar cada trecho ou limpar toda a memória. Não guarda áudio.
- Comandos exatos de horário, data e parada não dependem da IA. A ferramenta determinística é identificada na resposta, sem confundir seu resultado com geração de modelo. Quando a IA não está pronta, o app ainda aceita esses comandos por texto e voz (se o reconhecimento local estiver disponível).
- ORIÓN mostra o nome, gênero correspondente e nível de qualidade anunciado pelo sistema; o teste auditivo continua necessário.

## Limitações a validar
- Build de CI para simulador não equivale a um app iOS distribuível. Não há assinatura, IPA, instalação física ou teste de Apple Intelligence no iPhone.
- Não há escuta simultânea à fala (barge-in acústico), reconhecimento garantido em segundo plano, cancelamento de eco validado, garantia de voz em modo avião ou qualidade específica de voz. Dizer “parar” é reconhecido durante a escuta, e o botão Parar funciona durante a síntese.
- A detecção de pausa utiliza estabilidade da transcrição por aproximadamente 2 s e tempo máximo de escuta de 50 s; pode falhar em hesitações ou frases longas.
- O modelo pode recusar, falhar ou ultrapassar o contexto. A interface informa as falhas e não sintetiza respostas fictícias.
- O aplicativo não acessa notificações, arquivos, mensagens ou aplicativos externos. Sem Gemma nativo, memória de projetos completa, exportação/importação de memória, sincronização ou agentes executores neste módulo. O arquivo NMENOS usa Data Protection do iOS; a proteção em aparelho bloqueado e o cenário de falha de gravação exigem teste físico.
- O sistema pode descarregar o modelo, gerir suas vozes ou não disponibilizar português. Somente teste em aparelho físico valida a experiência e o funcionamento offline.

## Validação da revisão nativa 2.1
O ambiente Linux utilizado nesta revisão não oferece Swift/Xcode para iOS. Os testes Node de contrato estrutural não executam Swift, síntese, reconhecimento, File Protection ou modelo Apple. A compilação macOS em CI e o teste no iPhone continuam necessários.
