# BlueZone — módulos locais revisados

Projeto acadêmico de estacionamento rotativo com dois aplicativos: **cidadão em Flutter/Dart** e **fiscal em Kotlin/Android**. Esta revisão reorganiza os fluxos em torno de uma **API local Node.js 24 com SQLite**, permitindo que os dois módulos consultem os mesmos tickets sem acessar as contas antigas do Firebase.

**Situação:** execução local em revisão, sem demonstração online. Os tickets e ocorrências são fictícios, não autorizam estacionamento em vias públicas, não geram multas e não realizam cobranças. Pix, cartão, mapas e geolocalização real permanecem desconectados.

## Origem acadêmica e créditos

O material original está em [BlueZone-by-GardenPark/moduloFiscal--MVP](https://github.com/BlueZone-by-GardenPark/moduloFiscal--MVP), commit `10e434627f9d07c47838543f3a82669653851d5c`. A cópia disponível contém os arquivos `bluezone_cidadaoPJFinal.zip` e `ProjetoFiscal2.0.zip`; o histórico consultado identifica **LucasCherri** como autor do snapshot. Os módulos integram um trabalho acadêmico em equipe. A contribuição individual de cada integrante não é inferida a partir dos arquivos compactados.

**Carlos Fontes** mantém esta revisão, seus testes e a documentação. A reimplementação local não altera os créditos do trabalho anterior. As cópias originais e seus arquivos compactados foram preservados fora deste repositório de revisão. `docs/original-source/` contém referências de código anteriores, sem configuração ativa dos serviços. Não foi localizada uma licença no material consultado; nenhuma licença permissiva foi atribuída a arquivos de terceiros.

## Fluxo cidadão

1. Iniciar uma sessão local com o perfil de teste cidadão.
2. Informar uma placa fictícia no formato tradicional ou Mercosul e escolher de **1 a 4 horas**.
3. Criar o ticket aguardando a gravação no servidor. Não há etapa de pagamento simulado nem mensagem dizendo que algo foi pago.
4. Consultar o protocolo, a duração e a contagem regressiva baseada no horário recebido da API.
5. Atualizar a situação pelo servidor ou encerrar o ticket de teste. Depois de encerrado ou expirado, criar outro teste.

Reenvios do mesmo conteúdo utilizam o mesmo protocolo. Uma placa com ticket ativo não recebe outro ticket. A duração é respeitada: ela não é substituída pelos temporizadores de poucos segundos do protótipo antigo. A contagem da interface é indicativa; a consulta fiscal e a validade local são calculadas pelo servidor.

## Fluxo fiscal

1. Iniciar uma sessão local com o perfil fiscal de teste.
2. Consultar uma placa. A tela limpa a consulta anterior antes de validar ou buscar novamente.
3. Distinguir ticket local ativo, expirado, cancelado ou inexistente. Uma consulta vazia não reaproveita a situação regular de outro veículo.
4. Preencher uma descrição fictícia e capturar **quatro imagens em sequência**, com prévia e remoção da última captura.
5. Registrar a ocorrência e as imagens na mesma transação, aguardando a confirmação. Repetir o envio preserva o protocolo em vez de duplicar os registros.

A captura usa o aplicativo de câmera do Android e recebe miniaturas JPEG. Essa opção evita os quatro disparos simultâneos, caminhos não inicializados e nomes fixos que sobrescreviam arquivos no original. Captura em alta resolução, recuperação após encerramento pelo sistema e validação em hardware permanecem trabalhos futuros.

## Arquitetura e tecnologias

| Componente | Tecnologias |
| --- | --- |
| Cidadão | Flutter 3.50.0, Dart 3.14, Material UI 1.11.1, HTTP 1.6.0 |
| Fiscal | Kotlin integrado ao Android Gradle Plugin 9.3.1, Android SDK 36, Java 17 |
| Serviço local | Node.js 24, HTTP e crypto nativos |
| Dados | SQLite com transações, parâmetros SQL, chaves estrangeiras e índices |
| Verificação | Node test runner, Flutter Test, JUnit e GitHub Actions |

As pastas `citizen/` e `fiscal/` são aplicativos independentes. `server/service.mjs` mantém as regras e a persistência; `server/index.mjs` oferece o contrato HTTP. O fiscal recebe somente placa, situação e horário do ticket, sem identidade ou sessão do cidadão. Imagens de ocorrências só são consultáveis pela sessão fiscal proprietária.

Os perfis são escolhidos explicitamente para o teste local; **isso não é um sistema de login de agentes municipais**. As sessões expiram em oito horas e os tokens são armazenados como hash na API. O servidor escuta apenas no loopback, limita formatos e tamanho dos envios e rejeita origens externas. O banco e quaisquer imagens de teste ficam em `.local/`, fora do Git.

## Executar no VS Code

Requisitos: **Node.js 24**, **Flutter 3.50.0**, **Java 17**, Android SDK 36 e emulador Android API 24 ou superior. Abra `bluezone-local.code-workspace` para ver os dois módulos e a API.

Na raiz do repositório:

```sh
node server/index.mjs
```

Em outro terminal, para o cidadão:

```sh
cd citizen
flutter pub get
flutter run -d chrome
```

O cidadão web usa `http://127.0.0.1:18092`. Para testar no emulador, execute `flutter run -d <id-do-emulador>`; o endereço padrão passa a ser `http://10.0.2.2:18092`.

Para o fiscal, abra `fiscal/` no Android Studio ou compile no terminal com o SDK Android configurado:

```sh
cd fiscal
./gradlew testDebugUnitTest assembleDebug
```

No Windows, use `gradlew.bat`. Instale o APK debug gerado no emulador e inicie a sessão fiscal. Os dois aplicativos devem usar a mesma API. Emuladores acessam o loopback do computador por `10.0.2.2`; não há acesso pela rede nem publicação para celulares físicos nesta etapa. As variantes debug permitem HTTP somente nesses endereços locais.

Uma porta diferente pode ser definida com `PORT` no servidor e `--dart-define=BLUEZONE_API_URL=http://127.0.0.1:PORTA` no cliente Flutter. No fiscal o endereço fica no construtor de `LocalApi`; mantenha-o restrito ao loopback.

## Verificação

```sh
node --test server/service.test.mjs
cd citizen
flutter analyze
flutter test
flutter build web
```

Os **nove testes de API passaram localmente em 01/12/2026**, usando HTTP e SQLite reais. Verificam perfis e expiração, placas e durações, reenvios simultâneos, consulta sem resultado, cancelamento e isolamento, quatro imagens e idempotência de ocorrências, acesso privado às imagens, persistência após reiniciar e rejeição de origem externa/JSON inválido.

Os testes Flutter de domínio, contrato HTTP e telas, os dois testes JUnit e as compilações ainda estão **pendentes de execução**. O workflow verifica o cidadão e o fiscal separadamente e gera artefatos locais; não publica um site. Câmera física, comportamento visual no Android e comunicação entre dois aplicativos em emuladores também precisam de verificação. O código escrito não é apresentado como uma integração já homologada.

## Limites e próximos passos

A proposta original usava Firebase e mapas, e incluía telas de Pix/cartão. A revisão local remove a confirmação de pagamento por cópia de chave ou passagem do tempo. Não foram configurados provedores de pagamento, contas Firebase, mapas, notificações, geolocalização nem emissão de infrações reais. Para restaurar essas integrações será necessário configurar serviços próprios, autenticação apropriada, regras de acesso e validação independente dos fluxos de pagamento e fiscalização.

O objetivo atual é demonstrar organização de regras, comunicação entre Flutter e Kotlin, persistência, controle de estado e tratamento de falhas num ambiente local reproduzível, preservando a origem acadêmica do projeto.


No VS Code, as tarefas de API e testes usam `node scripts/run.mjs server` e `node scripts/run.mjs test`. O iniciador seleciona Node 24 instalado ou o runtime local do Codex quando disponível. Em outra máquina, instale Node 24 ou informe `NODE24_PATH`; caminhos pessoais não são gravados no repositório.
