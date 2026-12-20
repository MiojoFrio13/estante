# Handoff Spec: Estante — nova interface para o Calibre (v0.1)

## Overview
App de desktop (Windows) que substitui a interface do Calibre nas três tarefas do dia a dia: **adicionar**, **converter** e **enviar ao Kindle**. O Calibre continua instalado e é usado só como motor (`calibredb`, `ebook-convert`, `ebook-viewer`). A biblioteca original não é alterada de forma diferente do que o próprio Calibre faria.

**Por que existe:** a interface do Calibre expõe dezenas de opções para tarefas que, na prática, são um clique. O Estante esconde decisões técnicas (qual formato, qual pasta) e mostra só a próxima ação.

**Stack:** Electron 39 · HTML/CSS/JS sem framework · IPC com `contextIsolation`.

| Arquivo | Papel |
|---|---|
| `main.js` | Ponte com o Calibre, conversão com progresso, Kindle USB, IPC |
| `preload.js` | API segura `window.estante` |
| `renderer/index.html · styles.css · app.js` | Interface |
| `Abrir Estante.cmd` | Atalho para abrir o app |

## Layout
Grade de 2 colunas fixa + painel sobreposto.

```
┌──────────────┬──────────────────────────────────────┐
│ Sidebar 248px│ Topbar: busca (máx 560) · ordenação   │
│ + Adicionar  │ Banner de aviso (condicional)         │
│ Filtros (4)  │ Título da vista (serif 30)            │
│              │ Grade de capas auto-fill ≥150px       │
│ Card Kindle  │                                       │
│ Biblioteca   │                    ┌─ Drawer 380px ──┐│
└──────────────┴────────────────────┴─────────────────┘┘
```
- Janela mínima 900×600. A grade se adapta por `auto-fill, minmax(var(--cover-w), 1fr)`.
- Drawer abre por cima do conteúdo (não empurra a grade) para a seleção não "pular".

## Design Tokens Used
| Token | Claro | Escuro | Uso |
|---|---|---|---|
| `--color-paper` | #F4F1EA | #171614 | Fundo do app |
| `--color-surface` | #FFFDF8 | #201F1C | Cards, drawer, inputs |
| `--color-surface-2` | #ECE7DC | #2A2825 | Sidebar, badges, esqueleto |
| `--color-ink` / `-2` / `-3` | #1E1C19 / #5C574F / #8C867C | #EEE9DF / #B8B1A5 / #847E74 | Texto principal / secundário / terciário |
| `--color-accent` | #1F5F57 | #5BB3A6 | Botão primário, foco, seleção, badges Kindle |
| `--color-warn` (+ `-soft`) | #A6611A | #E0A35E | Banner, conversão em andamento |
| `--color-danger` | #A8322D | — | Aviso de erro |
| `--font-display` | Iowan Old Style → Palatino → Georgia | | Marca, títulos, capas sem imagem |
| `--font-ui` | Segoe UI Variable → Segoe UI | | Todo o resto |
| `--text-xs…2xl` | 12 · 13 · 14 · 17 · 22 · 30 px | | Escala tipográfica |
| `--space-1…7` | 4 · 8 · 12 · 16 · 24 · 32 · 48 px | | Espaçamento |
| `--radius-sm/md/lg` | 6 · 10 · 14 px | | Botões / cards / dropzone |
| `--dur-fast/med` + `--ease` | 120 · 220 ms, cubic-bezier(.2,.7,.2,1) | | Movimento |

Tema escuro automático por `prefers-color-scheme`.

## Components
| Componente | Variantes | Dados | Notas |
|---|---|---|---|
| `.btn` | primary · secondary · ghost · `-lg` · `-sm` · `-block` | — | Altura mínima 36 (lg 44, sm 28) |
| `.nav-item` | default · hover · `is-active` | contador | Filtros: Todos · Prontos p/ Kindle · Precisam converter · Recentes (14 dias) |
| `.book` (card) | default · hover · `is-selected` · skeleton | capa, título, autor, badges | Título 2 linhas, autor 1 linha com reticências |
| `.cover` | imagem · fallback gerado | `cover`, título | Fallback: gradiente com matiz derivado do título + nome; lombada de 6px |
| `.badge` | neutro · `kindle` (EPUB/AZW3) · `busy` | formatos | Máx. 4 por card; durante conversão vira "AZW3 42%" |
| Drawer | aberto · fechado · convertendo | livro | Ação primária depende do Kindle (ver abaixo) |
| `.toast` | info · ok · erro · progresso | — | Fila no canto inferior esquerdo da área de conteúdo |
| Card Kindle | desconectado · `is-on` | letra da unidade | Detecção a cada 3 s |

## States and Interactions
| Elemento | Estado | Comportamento |
|---|---|---|
| Card de livro | Hover | Sobe 3px, sombra maior (220 ms) |
| Card de livro | Clique / Enter | Abre o drawer; foco vai para a ação primária |
| Drawer | Kindle no cabo | Primária = **Copiar para o Kindle (cabo)** |
| Drawer | Sem Kindle | Primária = **Enviar pelo Send to Kindle**; botão do cabo desabilitado com dica |
| Copiar (cabo) | Sem AZW3 | Converte para AZW3 (Kindle não lê EPUB via USB), depois copia para `X:\documents` |
| Send to Kindle | Sem EPUB | Converte para EPUB, copia para `Downloads\Estante - Para o Kindle`, abre a pasta e amazon.com/sendtokindle |
| Converter | Formato já existe | Pede confirmação antes de substituir |
| Converter | Em andamento | Toast com barra (%), badge `busy`, botões do drawer desabilitados |
| Conversão | Sucesso | Formato adicionado ao livro via `calibredb add_format`, grade recarrega |
| Adicionar | Botão / Ctrl+O / arrastar arquivos | `calibredb add`; duplicados são ignorados e informados |
| Busca | Digitação | Filtra título, autor, série e tags; sem acento e sem caixa; debounce 120 ms |
| Banner | Calibre original aberto | "Feche o Calibre original…" + **Tentar de novo** |

## Responsive Behavior
| Largura | Mudança |
|---|---|
| ≥ 1280 | 5–6 colunas de capas |
| 900–1279 | 3–4 colunas; drawer sobrepõe parte da grade |
| < 900 | Não suportado (mínimo da janela) |

## Edge Cases
- **Calibre original aberto:** o `calibredb` recusa abrir a biblioteca → banner com instrução. Os dois não podem editar a mesma biblioteca juntos.
- **Calibre não instalado:** banner com link para instalar.
- **Biblioteca vazia:** estado vazio com instrução de arrastar.
- **Busca sem resultado:** "Nada encontrado" com o termo buscado.
- **Filtro "Precisam converter" vazio:** mensagem positiva ("Tudo pronto para o Kindle").
- **Livro sem capa:** capa gerada (gradiente + título + autor).
- **Livro sem arquivo:** converter/ler desabilitados com dica.
- **Títulos longos:** 2 linhas no card, 5 na capa gerada, quebra livre no drawer.
- **Kindle novo (2024+) via MTP:** não aparece como unidade → usar Send to Kindle (dica no erro).
- **Nome de arquivo inválido:** caracteres proibidos no Windows são removidos; limite de 120 caracteres.
- **Biblioteca em outro lugar:** clicar no caminho na sidebar para escolher outra pasta (valida `metadata.db`).

## Animation / Motion
| Elemento | Gatilho | Animação | Duração | Easing |
|---|---|---|---|---|
| Card | hover | translateY(-3px) + sombra | 220 ms | `--ease` |
| Drawer | abrir/fechar | translateX(100% → 0) | 220 ms | `--ease` |
| Toast | entrar | fade + sobe 8px | 220 ms | `--ease` |
| Barra de progresso | % | largura | 220 ms | `--ease` |
| Esqueleto | carregando | pulso de opacidade | 1,2 s loop | ease-in-out |

Tudo desligado com `prefers-reduced-motion`.

## Accessibility Notes
- **Ordem de foco:** Adicionar → filtros → card Kindle → biblioteca → busca → ordenação → cards → drawer.
- **Atalhos:** Ctrl+K busca · Ctrl+O adicionar · Esc fecha drawer (ou limpa a busca).
- Cards são `<button>` com `aria-label="Título, de Autor"`; grade com `role="list"`.
- Drawer com `aria-hidden` sincronizado; ao fechar, o foco volta ao card de origem.
- Banner `role="alert"`; fila de toasts e card Kindle com `aria-live="polite"`.
- Progresso com `role="progressbar"` e `aria-valuenow`.
- Foco visível em 2px na cor de destaque em todos os controles.

## Próximas versões (fora do MVP)
1. Editar metadados e capa.
2. Conversão em lote (selecionar vários).
3. Envio por e-mail ao Kindle direto do app (SMTP do próprio Calibre).
4. Opções de conversão "avançadas" escondidas atrás de um único botão.
5. Instalador `.exe` (electron-builder) e ícone próprio.

## Para desenvolver
- `ESTANTE_DEMO=1` → usa 8 livros de exemplo (não toca na biblioteca).
- `ESTANTE_SHOT=arquivo.png` (+ `ESTANTE_SHOT_JS=…`) → salva um print da janela e fecha.
- Seu sistema tem `NODE_ENV=production`: para instalar dependências use `npm install --include=dev`.
- Licença: GPL v3 (mesma do Calibre).
