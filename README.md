# TECNO LIGHT 2.0.6 — Apple-first

**Interface web:** https://faridyariddegraus-cmd.github.io/TECNO-light-2.0.2/web/

O repositório preserva seu nome original. A interface usa três modos reais, sem chaves ou APIs pagas de IA:

| Modo | O que executa |
|---|---|
| Apple Intelligence via Atalhos | Entrega pergunta e contexto ao atalho local do iOS criado pelo usuário; importa explicitamente a resposta que o usuário colar. |
| Modelo no navegador | WebLLM com catálogo de modelos pequenos e GPU compatível, autorização, download, inicialização e autoteste de inferência. |
| Utilidades locais | Comandos determinísticos de horário, data, projetos e anotações. Sem inferência generativa nem dependência de GPU. |

## Primeiro uso no iPhone (iOS 27.3)
1. Abra no Safari. Quando o dispositivo iOS é identificado, a interface recomenda Apple Intelligence via Atalhos; você pode trocar de modo.
2. Na configuração Apple, copie a descrição e toque em **Criar novo atalho no iPhone**. Cole a descrição no editor de criação com Apple Intelligence, se disponível no iOS 27, ou monte as ações manualmente. Salve com o nome exato **TECNO LIGHT**.
3. Adicione **Usar Modelo → No Dispositivo** com a variável **Entrada do Atalho** no campo da pergunta. Adicione **Copiar para a Área de Transferência** usando a saída do modelo. Opcionalmente **Falar Texto** com essa mesma saída.
4. No TECNO, marque a confirmação de que o atalho existe, digite ou transcreva uma pergunta e toque em **Enviar ao Atalhos**. O botão aciona o esquema de URL oficial do aplicativo. Confirme abertura, se requisitada.
5. O Atalho gera e copia o texto se o modelo local estiver disponível. Volte à MESMA tela do TECNO, cole a resposta e toque **Importar resposta**. Não existe confirmação automática da identidade do modelo pelo Safari.
6. A espera expira em dez minutos e não salva a pergunta em armazenamento não criptografado. Cancelar a espera não cancela a execução externa do Atalho. Se a página for encerrada, envie a pergunta novamente.

Veja [passos completos e limites](docs/apple-shortcut.md). A PWA não instala atalhos ou acessa diretamente Foundation Models. A configuração única e a importação são manuais; não use dados sensíveis no URL interno/clipboard. A voz pode ser reproduzida no próprio Atalho. A execução física do fluxo depende do iPhone.

## Modelo no navegador
Escolha um modelo pequeno compatível detectado pelo catálogo WebLLM (Gemma tem prioridade), confirme o download (preferencialmente no Wi-Fi) e aguarde o autoteste. A estimativa é VRAM, não tamanho de download. O início automático usa somente cache confirmado de modelo previamente autorizado; se o cache desaparecer, confirme novamente. O runtime CDN tem versão fixa; o cache de pesos não garante todos os recursos offline. Cancelar descarrega o motor. Não há mudança silenciosa do motor, nem API de inferência externa.

## Utilidades locais
Digite /ajuda, /hora, /data, /projetos, /notas, /estado. Crie notas e projetos com /nota texto e /projeto nome. Funcionam sem GPU nem modelo; a voz ainda depende do navegador. As respostas são explicitamente determinísticas.

## ORIÓN (VOX)
ORIÓN é um perfil, não um modelo proprietário específico. A web disponibiliza a opção experimental Piper/VITS Faber em português brasileiro (aprox. 63 MB de pesos, mais runtime), via @diffusionstudio/vits-web 1.0.3. O download exige autorização, o cache OPFS é consultado, e a interface só habilita essa voz após gerar um WAV válido. O uso posterior verifica o cache; não ativa nova transferência de pesos sem autorização quando o cache desaparece. A execução real e a qualidade vocal exigem teste no aparelho; o runtime pode precisar de internet mesmo com pesos armazenados. Sem API paga ou serviço de inferência de voz.
O app nativo usa o perfil local a partir das vozes Apple instaladas (não o Piper nem Fish Speech). A sessão do Foundation Models é preparada automaticamente na abertura, sem abrir Atalhos e sem ligar o microfone antes de autorização.

## VOX, memória e agentes
A captura e a reprodução são independentes da IA. Reconhecimento local obrigatório por padrão. O usuário pode optar por serviços de voz do navegador que podem usar rede (consentimento da sessão, não é a IA do TECNO). Transcrição Apple exige toque em Enviar para abrir Atalhos, pois navegadores podem restringir lançamento externo sem gesto. Teste som, voz e reconhecimento separadamente. Não há full-duplex.
A memória separa projetos, notas e histórico. Cofre AES-GCM/PBKDF2 opcional, senha 12–256 caracteres. Abrir cofre existente troca a memória de sessão, bloquear limpa estado da página. Não guarde chaves, documentos ou dados sensíveis: origem, conteúdo CDN, clipboard e dados em memória têm limitações. Sem sincronização. Os 12 agentes são perfis consultivos de um modelo, não agentes autônomos; indisponíveis no modo determinístico.

## iOS nativo
Existe agora um projeto Xcode real em [ios/](ios/README.md) com FoundationModels, VOX nativo, perfis consultivos e diagnóstico local. A CI usa macos-26 padrão e público para compilação de simulador sem assinatura. Isso não fornece IPA instalável; assinatura Apple e teste físico permanecem necessários. Não há APK Android nesta versão.

## Instalação e validação
No Safari: Compartilhar → Adicionar à Tela de Início. O service worker armazena apenas a interface estática. Não garante IA offline.
`node --test tests/*.test.mjs` valida módulos, integração simulada e cache. GitHub Actions executa testes web; GitHub Pages publica a partir da branch configurada no repositório. O workflow manual de publicação é separado. Não há garantia de execução de voz/GPU/Apple Intelligence sem teste no dispositivo.
