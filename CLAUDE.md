# Noites Ermas — regras do projeto

## Animações

- Nenhuma animação pode cair abaixo de 48 fps. Anime só `transform` e `opacity`
  (nada de `width`/`height`/`top`/`left`/`box-shadow` animados). Prefira CSS ou
  FLIP a re-renderizar React a cada quadro, e desenhe visualizações contínuas
  (ondas, progresso) num `<canvas>` com `requestAnimationFrame`. Confira no
  painel Performance antes de entregar.
