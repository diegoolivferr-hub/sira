# Leitor de cartões-resposta do SIRA

Página que lê, pela câmera do celular ou por fotos, os cartões-resposta impressos pelo SIRA
(Sistema de Registro de Avaliações), um protótipo acadêmico que usa só dados fictícios.

- **As fotos não saem do aparelho.** A leitura é feita no navegador e o código não envia nada
  a servidor nenhum. As leituras somem quando ela é fechada.
- **Não escolhe na dúvida.** Marca dupla, marca fraca, questão ilegível e cartão em branco ficam
  para a pessoa conferir, com a foto da questão ao lado.
- **Não conhece o gabarito.** A correção é feita pelo SIRA.
- Sem bibliotecas: o QR code e a leitura das bolinhas são código próprio.

## Como usar

1. No SIRA, abra a folha da turma e clique em **Ler cartões**.
2. Clique em **Abrir câmera** e enquadre o cartão inteiro, com os quatro quadrados pretos.
3. Confira os cartões com dúvida. Os outros vão sozinhos para a folha da turma.
4. Volte ao SIRA e clique em **Salvar lançamento**.

Aberta direto, sem o SIRA, a página também lê: use **Copiar respostas** e cole no SIRA.

## Arquivos

| Arquivo | O que faz |
|---|---|
| `index.html`, `estilo.css`, `icone.svg` | a página |
| `tela.js` | câmera, fotos, conferência e ligação com o SIRA |
| `trabalho.js` | roda a leitura fora da tela, para a câmera não travar |
| `leitura.js` | acha o cartão na imagem, endireita e mede as bolinhas |
| `modelo.js` | medidas do cartão e QR code (igual ao do SIRA) |
