// ── 思考流背景（固定區域 + 滾動 + 漸層消失） ──

const thoughts = [
  'Escuchando tu intención...',
  'Analizando contexto...',
  'Revisando memoria local...',
  'Preparando una respuesta clara...',
  'Aester está contigo...'
];

let container = null;
let textArea = null;
let intervalId = null;
let lineIndex = 0;
let currentLine = null;
let charIdx = 0;
let typeTimer = null;

function createContainer() {
  container = document.createElement('div');
  container.id = 'thought-stream';
  container.style.cssText = `
    position: fixed;
    bottom: 30px;
    left: 50%;
    transform: translateX(-50%);
    width: 45%;
    max-width: 600px;
    height: 250px;
    pointer-events: none;
    z-index: 2;
    overflow: hidden;
    -webkit-mask-image: linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.3) 30%, rgba(0,0,0,0.8) 70%, rgba(0,0,0,1) 100%);
    mask-image: linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.3) 30%, rgba(0,0,0,0.8) 70%, rgba(0,0,0,1) 100%);
  `;

  textArea = document.createElement('div');
  textArea.style.cssText = `
    position: absolute;
    bottom: 0;
    left: 0;
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 0 10px;
  `;

  container.appendChild(textArea);
  document.body.appendChild(container);
}

function startNewLine() {
  const text = thoughts[lineIndex % thoughts.length];
  lineIndex++;

  const line = document.createElement('div');
  line.style.cssText = `
    font-family: "TheGoodMonolith", monospace;
    font-size: 14px;
    letter-spacing: 1.5px;
    line-height: 1.8;
    color: rgba(var(--accent-rgb), 0.45);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    text-align: center;
  `;
  line.textContent = '';
  // 新行加到底部，舊的往上推然後頂部漸層消失
  textArea.appendChild(line);

  // 限制行數，移除最頂部（最舊）的
  while (textArea.children.length > 12) {
    textArea.removeChild(textArea.firstChild);
  }

  // 逐字打出
  currentLine = { el: line, text, charIdx: 0 };
  if (typeTimer) clearInterval(typeTimer);
  typeTimer = setInterval(() => {
    if (!currentLine) return;
    if (currentLine.charIdx < currentLine.text.length) {
      currentLine.el.textContent = currentLine.text.substring(0, currentLine.charIdx + 1);
      currentLine.charIdx++;
    } else {
      clearInterval(typeTimer);
      typeTimer = null;
      currentLine = null;
    }
  }, 40);
}

export function initThoughtStream() {
  // Desactivado en la piel final para mantener la interfaz limpia y sin textos distractores.
  return;
}

export function stopThoughtStream() {
  if (intervalId) clearInterval(intervalId);
  if (typeTimer) clearInterval(typeTimer);
}
