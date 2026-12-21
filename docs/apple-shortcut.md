# Apple Intelligence por Atalhos no iPhone/iPad

Esta integração web não acessa diretamente Foundation Models. Ela abre, por ação do usuário, um **atalho criado pelo próprio usuário** e recebe manualmente a resposta que ele decide colar. Não prova a identidade do modelo que gerou o conteúdo. No aplicativo nativo futuro a consulta será direta.

## Pré-requisitos

- iPhone/iPad compatível com Apple Intelligence, habilitada nas configurações e disponível no idioma utilizado.
- A ação **Usar Modelo** no app Atalhos com a opção **No Dispositivo** disponível. O iOS 27.3 satisfaz a versão mínima da ação, mas a disponibilidade do modelo também depende do aparelho e das configurações.
- Nome exato do atalho: **TECNO LIGHT** (sem sufixo ou caracteres extras).

## Configuração única no iPhone

1. Abra **Atalhos**, crie um atalho novo e renomeie para **TECNO LIGHT**.
2. Adicione **Usar Modelo** (Use Model). Selecione **No Dispositivo** (On-Device), e não Computação Privada na Nuvem ou Modelo de Extensão/ChatGPT.
3. No campo do prompt dessa ação, insira a variável **Entrada do Atalho** (Shortcut Input), não as palavras literais. Toque no campo e escolha essa variável na barra de variáveis; se necessário, mantenha o campo pressionado para abrir o menu de variáveis especiais. Se a versão do app oferecer configuração de tipos de entrada, aceite texto. Não configure uma pergunta fixa: a PWA fornece o texto em cada turno.
4. Adicione **Copiar para a Área de Transferência** (Copy to Clipboard), usando a variável **Resposta**/**Resultado** da ação anterior como entrada. Se houver opção de cópia somente local, prefira-a. Isso será a ponte de volta.
5. Opcionalmente adicione **Falar Texto** (Speak Text), também usando a variável **Resposta** da ação Usar Modelo, para ouvir a resposta pelo próprio iOS.
6. Salve. No TECNO, escolha Apple Intelligence via Atalhos e envie uma pergunta de teste não sensível, como "Quanto é 2 + 2?". Confirme a abertura do Atalho. O app Atalhos deve gerar e copiar a saída. Volte manualmente à mesma tela do TECNO e cole a resposta no campo indicado; confirme a importação.

Se nada foi gerado, abra o Atalhos diretamente, revise a ação Usar Modelo e confirme que o campo recebe **Entrada do Atalho**. Se a ação/modelo não aparecer, isso indica que o caminho nativo via Atalhos precisa de configuração ou não está disponível: a PWA não pode ativá-lo sozinha. Use outro motor realmente disponível, se houver. **Não desative proteções do dispositivo nem altere restrições para forçar a integração.**

## Limites e privacidade

- O esquema documentado pela Apple é `shortcuts://run-shortcut?name=...&input=text&text=...`. Não se usa URL HTTPS de retorno contendo pergunta ou resposta; não há envio de prompt para um servidor pelo módulo.
- O Safari pode solicitar aprovação para abrir o Atalhos. A PWA não pode detectar se o atalho foi criado, o modelo escolhido nele, a conclusão do processamento nem autenticar o texto colado.
- O turno pendente permanece apenas na RAM da página e expira após 10 minutos. Ao recarregar ou fechar a página, reenvie a pergunta. Não se lê a área de transferência automaticamente.
- A cópia é intermediada pelo sistema e pode permanecer na área de transferência. Evite informações sensíveis; se necessário, limpe a área de transferência depois.
- O modelo do dispositivo não precisa de uma API paga e, quando disponível e pronto, executa localmente. Não garante acurácia ou acesso a ferramentas/serviços. A voz e a transcrição também dependem dos recursos do sistema/navegador.
- O app limita preventivamente o comprimento do esquema URL e elimina apenas pares históricos mais antigos se necessário. Isso não garante que todas as versões do Safari aceitem todo tamanho de entrada.
- A voz automática/ouvir imediatamente no Atalhos depende da ação opcional Falar Texto; a importação da resposta na PWA é manual. Não há promessa de conversação em tempo real neste modo.

## Referências oficiais

- [Executar atalhos por esquema de URL](https://support.apple.com/guide/shortcuts/apd624386f42/ios)
- [Usar Apple Intelligence no Atalhos (inclui a ação Usar Modelo)](https://support.apple.com/guide/shortcuts/use-apple-intelligence-in-shortcuts-tpg3vrvwmclv/ios)
- [Tipos de variáveis nos Atalhos: Entrada do Atalho](https://support.apple.com/guide/shortcuts/apdd2b316022/ios)
- [Tipos de entrada nos Atalhos](https://support.apple.com/guide/shortcuts/input-types-apd7644168e1/ios)
