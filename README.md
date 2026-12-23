# Estante

Uma interface nova, limpa e em português para a biblioteca do **Calibre**, como app de desktop para Windows.
O Calibre continua instalado e faz o trabalho pesado por trás; o Estante só troca a "casca" confusa por três ações simples:

- **Adicionar** livros (botão, Ctrl+O ou arrastar para a janela)
- **Converter** para qualquer formato, com barra de progresso
- **Enviar ao Kindle**
  - por cabo: converte para AZW3 e copia para o aparelho (funciona com Kindles antigos, que aparecem como unidade de disco, e com os novos, que aparecem como dispositivo portátil/MTP)
  - pelo Send to Kindle da Amazon: converte para EPUB, abre a página oficial e a pasta com o arquivo

Na aba **Links para baixar** ficam guardados os sites de onde você baixa livros; um clique abre no navegador.

Também tem busca (Ctrl+K), filtros ("Prontos para o Kindle", "Precisam converter", "Recentes"), tema claro/escuro automático e leitura no leitor do Calibre.

## Requisitos
- Windows
- [Calibre](https://calibre-ebook.com) instalado em `C:\Program Files\Calibre2`
- Node.js

## Como rodar
```powershell
npm install --include=dev
npm start
```
Ou dê dois cliques em `Abrir Estante.cmd`.

> O Calibre original precisa estar **fechado** enquanto o Estante usa a biblioteca: os dois não podem editar a mesma biblioteca ao mesmo tempo.

## Estrutura
| Arquivo | Papel |
|---|---|
| `main.js` | Ponte com o Calibre (`calibredb`, `ebook-convert`, `ebook-viewer`), Kindle, IPC |
| `preload.js` | API segura exposta à interface |
| `kindle-mtp.ps1` | Detecta e copia para Kindles que aparecem como dispositivo portátil |
| `renderer/` | Interface (HTML, CSS, JS sem framework) |
| `HANDOFF.md` | Especificação de design: tokens, componentes, estados, acessibilidade |

## Para desenvolver
- `ESTANTE_DEMO=1` usa 8 livros de exemplo, sem tocar na biblioteca.
- `ESTANTE_SHOT=arquivo.png` salva um print da janela e fecha.

## Licença
GPL v3, a mesma do Calibre.
