# Test Novel — exemplo do TINE VN Runtime

Visual Novel completa e jogável para demonstrar o runtime e o
`definitions.js`: dois personagens (Mika e Daichi) com expressões
diferentes, dois cenários (sala de aula e parque), diálogos, escolhas,
variáveis, condição de afinidade, uma CG, dois finais e
salvamento/carregamento pelo slot 1. Todos os recursos são registrados
uma única vez em `definitions.js` e referenciados por id em `story.js`
(nós `scene`, `character`, `audio` e `cg`) — incluindo fade de cenário
na abertura, dissolve para o parque, slide-right na entrada do Daichi e
fade na entrada triste da Mika.

## Como jogar

Opção 1 — direto no navegador, a partir desta pasta:

```bash
python3 -m http.server 8000
# abra http://localhost:8000
```

Opção 2 — como aplicativo desktop: crie um projeto com `tine new`,
copie os arquivos web daqui (`index.html`, `style.css`, `script.js`,
`story.js`, `tine/` e `assets/`) por cima da pasta gerada e rode
`tine run` (desenvolvimento) ou `tine build` (executável).

Clique na caixa de diálogo para avançar (o primeiro clique completa a
linha em digitação). Use os botões Salvar/Carregar/Reiniciar no canto
superior para testar os salvamentos.

## Arquivos

- `story.js` — a narrativa em objetos JavaScript (`window.novelStory`)
- `definitions.js` — catálogo central (`window.novelDefinitions`): personagens/expressões, cenários, músicas, sons e CG por id
- `tine/tine-vn.js` — cópia do runtime do template
- `script.js` — `TINE.start(...)` e os botões de salvamento
- `assets/` — fundos, sprites e áudio gerados para o exemplo
  (PNG e WAV procedurais; troque pelos seus arquivos livremente)
