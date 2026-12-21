# TECNO LIGHT 2.0.3 — Core Recovery

**Interface experimental:** https://faridyariddegraus-cmd.github.io/TECNO-light-2.0.2/web/

O repositório conserva o nome original. A versão web foi reconstruída sem APIs pagas de inteligência artificial e sem chaves no cliente. Não é um aplicativo iOS/Android compilado.

## Primeiro uso
1. Abra o site em HTTPS, no Safari atualizado ou navegador com WebGPU. Aguarde o diagnóstico.
2. Escolha um modelo pequeno compatível no catálogo real do WebLLM. Gemma tem prioridade quando identificado; não é obrigatório.
3. Use **Autorizar download e iniciar**. O download começa depois da confirmação; prefira Wi-Fi e espaço livre. As estimativas na lista são de memória de GPU, não de tamanho em disco. O navegador controla seu cache; a interface não garante retomada de downloads.
4. Aguarde inicialização e autoteste de geração. Só depois o motor é marcado como pronto.
5. Digite uma mensagem e envie. Experimente a voz separadamente; se a voz falhar, o texto permanece disponível.
6. Use **Conversar** para ciclos sequenciais enquanto a fala e o modelo estiverem disponíveis. **Concluir fala** finaliza o reconhecimento. **Parar** cancela o turno; pode descarregar o motor se a geração estiver em andamento.
7. A preferência de início automático (ativada por padrão após a primeira autorização, ajustável) reabre somente o modelo previamente autorizado cujo cache é confirmado. Se não estiver em cache, autorize novamente. O botão Cancelar modelo descarrega a IA sem apagar os arquivos.

## Voz
VOX usa recursos do navegador. Por padrão, exige processamento local verificável e voz local; quando não suportado, não inicia silenciosamente serviços externos. O controle de autorização de voz pela internet vale somente para a sessão. Pode enviar áudio a um serviço do navegador; não é inferência do TECNO. Teste som e voz separadamente. A síntese dependente de gesto, reconhecimento em português, Bluetooth e interrupções exigem validação física. Não há full-duplex.

## Memória e agentes
A memória de sessão e os 12 perfis de agentes consultivos funcionam sem modelos adicionais. Nenhum perfil tem ferramentas/autonomia de controle. O cofre AES-GCM/PBKDF2 é opcional; senha de 12–256 caracteres. Abrir um cofre existente substitui a memória temporária. Bloquear limpa os textos visíveis e memória em RAM da aplicação (não garante apagamento físico). Não guarde informações sensíveis nesta versão: código do navegador, dependências de terceiros, origem compartilhada e armazenamento sujeito a exclusão limitam a proteção. Sem sincronização, notificações ou ações externas.

## Instalação
No Safari: Compartilhar → Adicionar à Tela de Início (se disponível). O service worker armazena a interface estática, não pesos do modelo, áudio ou dados do usuário. O runtime WebLLM é carregado de CDN com versão fixa; modo avião com IA não foi validado. A PWA não acessa Apple Foundation Models. Código Swift experimental em [ios/](ios/README.md) permanece não compilado.

## Validação
`node --test tests/*.test.mjs`; testes de módulos com APIs simuladas, não execução física de GPU/voz. O workflow personalizado de publicação executa testes antes de publicar; se o GitHub Pages estiver configurado para publicar diretamente de uma branch, essa execução automática é independente. Sem APK, IPA ou serviços pagos. Mais detalhes em [arquitetura](docs/architecture.md) e [recuperação](docs/recovery.md).
