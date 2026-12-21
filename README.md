# TECNO LIGHT 2.0.2

Assistente voice-first em desenvolvimento. **O README é documentação, não a interface do aplicativo.**

## Abrir a interface web
- Após ativar o GitHub Pages com origem **GitHub Actions**, o endereço previsto é: https://faridyariddegraus-cmd.github.io/TECNO-light-2.0.2/
- A interface também está nos arquivos [web/](web/). Abrir arquivos no GitHub mostra o código, não executa o site.
- A publicação automática está configurada em [pages.yml](.github/workflows/pages.yml); sua ativação e o resultado do deploy ainda precisam ser confirmados em Settings → Pages e Actions.

## Estado real
- Web: interface de orbe, seleção de vozes do navegador, síntese e transcrição quando suportadas. **Sem LLM generativo na web.**
- iOS: código Swift para Foundation Models, reconhecimento local e conversa sequencial; **não compilado nem validado no iPhone**.
- Android: implementação nativa pendente.
- Sem chaves de API e sem serviços pagos obrigatórios.

## Limitações
A publicação do site não habilita o Foundation Models da Apple no navegador. Para isso é necessário um aplicativo nativo iOS compatível. O reconhecimento de fala do navegador pode depender de serviços online e não é garantidamente offline.

## Arquitetura
Veja [docs/architecture.md](docs/architecture.md) e [ios/README.md](ios/README.md).
