# RA Documentos para iPhone (app web)

Versão web do app **RA Documentos**, para os corretores que usam iPhone. Faz o mesmo que o app Android:
o mesmo login, o mesmo formulário e os mesmos envios, que vão para o mesmo servidor e o mesmo Google Drive.

**Endereço:** https://documentos.racostaconnect.com/app

O servidor, o painel do escritório e o app Android ficam no repositório
[ra-documentos](https://github.com/racostarayansilva-oss/ra-documentos). Este repositório só tem o app web.

## Como o corretor instala no iPhone

1. Abra **https://documentos.racostaconnect.com/app** no **Safari**.
2. Toque em **Compartilhar** (o quadrado com a seta para cima).
3. Toque em **Adicionar à Tela de Início** e depois em **Adicionar**.
4. Abra o **RA Documentos** pelo ícone, como um app, e entre com o e-mail e a senha que o escritório enviou.

## O que tem

- **Situação:** Envio inicial, Novas documentações, Pendência, Cumprimento de exigência e Reprotocolo.
  No Envio inicial, a seção do INSS fica oculta.
- **CPF** com máscara 000.000.000-00 (no máximo 11 números) e **telefone** com máscara (00) 00000-0000.
- **Documentos:**
  - **Escanear documento:** abre a câmera e deixa o papel mais branco e o texto mais nítido. Uma página por vez.
  - **Tirar foto**, **Fotos** (várias de uma vez) e **PDF**. Pode misturar e reordenar.
  - Muitas folhas: o scanner do próprio iPhone (app Notas, *Escanear Documentos*) corta e endireita sozinho.
    Salve em Arquivos e anexe pelo botão PDF. O app explica isso na tela.
  - As fotos são reduzidas no próprio iPhone (cerca de 300 KB por página) e tudo vira um PDF só, como no Android.
- **Rascunho:** o que foi preenchido e os documentos anexados ficam guardados no iPhone. Trocar de aba,
  fechar o app ou o Safari recarregar a página não apaga nada. O rascunho é apagado depois do envio e ao sair da conta.
- **Meus envios:** situação de cada envio, atualizada sozinha enquanto há envio em andamento, com os links da pasta e do dossiê.

### Diferença para o Android

O scanner do app Android (ML Kit do Google) acha as bordas da folha, corta e endireita várias páginas de uma vez.
Um site não tem acesso a esse scanner no iPhone. Por isso o **Escanear documento** daqui só melhora a foto, e
para muitas folhas o caminho é o scanner do app Notas.

## Desenvolvimento

```bash
npm install
npm run dev        # http://localhost:5173/app/ (a API vai para http://localhost:3100)
npm test
npm run build      # gera dist/
```

Para testar com o servidor de produção: `SERVIDOR=https://documentos.racostaconnect.com npm run dev`.

Para testar no iPhone pela rede local, `npm run dev` mostra o endereço da rede (Network).
A câmera do Safari exige HTTPS fora do `localhost`; sem ele, use os botões **Fotos** e **PDF**.

## Publicar

O servidor do RA Documentos serve este app em `/app`, a partir da pasta `/opt/ra-documentos-web/dist` da VPS
(montada no container em `/srv/web`, variável `PASTA_WEB`).

```bash
bash infra/publicar.sh
```

O script gera o build e troca o conteúdo da pasta na VPS. Não é preciso reiniciar o servidor.
Precisa da chave SSH da VPS em `~/.ssh/ra_connect_vps` (ou `CHAVE=...`).

| Arquivo | O quê |
|---|---|
| [src/App.tsx](src/App.tsx) | Telas: login, troca de senha, Novo envio e Meus envios |
| [src/api.ts](src/api.ts) | Chamadas ao servidor (`/api`), com o mesmo formato do app Android |
| [src/pdf.ts](src/pdf.ts) | Redução das fotos, modo documento e montagem do PDF |
| [src/rascunho.ts](src/rascunho.ts) | Rascunho guardado no iPhone (formulário e documentos) |
| [src/mascaras.ts](src/mascaras.ts) | Máscaras de CPF e telefone (cópia da do app Android) |
| [public/sw.js](public/sw.js) | Service worker: abre como app; nunca guarda dados da API |
