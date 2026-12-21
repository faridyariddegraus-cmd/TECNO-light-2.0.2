# TECNO LIGHT 2.0.2

## Acessar
Site: https://faridyariddegraus-cmd.github.io/TECNO-light-2.0.2/

## Web: Gemma local experimental
A versão web agora possui **código de integração real** com WebLLM para executar um modelo Gemma no navegador **se** WebGPU, catálogo de modelos, memória e armazenamento forem compatíveis.

1. Abrir o site em navegador com WebGPU.
2. Selecionar um Gemma identificado no catálogo e clicar **Baixar e iniciar Gemma**.
3. Aguardar download e inicialização. Depois usar **Conversar** ou digitar e **Enviar fala**.
4. Opcionalmente habilitar **Iniciar Gemma automaticamente nas próximas visitas**. O download pode ser grande e consumir dados móveis; a escolha é opt-in.

**Não houve teste de execução do Gemma em iPhone nesta entrega.** O navegador pode não suportar WebGPU, a versão da biblioteca pode não conter modelos Gemma pré-configurados, ou a memória do dispositivo pode ser insuficiente. Nesse caso a interface mostra o motivo; não há resposta fictícia.

O carregamento automático depende da preferência explícita do usuário. A primeira execução exige download de arquivos do modelo; visitas futuras podem reutilizar cache, sem garantia.

O reconhecimento de fala e a síntese dependem do navegador e **não são garantidamente offline**. A IA Gemma, quando iniciada, executa localmente. A conversa é sequencial, não full-duplex. Não há chaves de API nem cobrança de inferência.

## iOS
Há código Swift para Apple Foundation Models e voz em `ios/`, ainda sem compilação e validação em dispositivo. A versão web não tem acesso ao Apple Foundation Models.

## Android e agentes
Android nativo, memória durável e agentes avançados ainda precisam de implementação e testes.

## Documentação
[Arquitetura](docs/architecture.md) · [iOS](ios/README.md)
