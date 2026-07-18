# Aester Jarvis UI

## Cómo abrir el proyecto

### Modo Aplicación de Escritorio (Recomendado)
Para usar Aester como una aplicación de escritorio nativa:
1. Asegúrate de tener Node.js y Python instalados.
2. Abre la carpeta `Aester-Jarvis-UI` y haz doble clic en el archivo **`start_aester.bat`**.
   *Este script se encargará automáticamente de iniciar el servidor en segundo plano y abrir la ventana nativa.*

### Modo Web (Tradicional)
Para ejecutar el proyecto en el navegador web localmente:
1. Abre una terminal en esta carpeta.
2. Si es la primera vez, instala las dependencias: `npm install`
3. Inicia el servidor de desarrollo: `npm run dev`
4. Abre en tu navegador `http://localhost:8001`.

## Comandos principales
- `npm install`: Instala todas las librerías necesarias.
- `npm run dev`: Inicia el servidor local de Vite para ver los cambios en tiempo real.

## Archivos principales y componentes
- **`index.html`**: Estructura principal de la interfaz y donde se cargan los componentes.
- **`src/main.js`**: Punto de entrada de JavaScript que inicializa la aplicación.
- **`style.css`**: Archivo de estilos principales.

## Ubicación de los componentes solicitados

- **Orbe (Escáner 3D visual)**:
  - En HTML: Se encuentra en `<div id="three-container"></div>`.
  - En Código: Su lógica principal (usando Three.js) está en `src/core/scene.js`.

- **Chat (Terminal)**:
  - En HTML: Se encuentra bajo `<div class="terminal-panel chat-panel">`.
  - En Código: Su lógica se controla en `src/components/chat.js` y `src/components/orb-messages.js`.

- **Monitor del Sistema (SYSTEM STATUS)**:
  - En HTML: Se encuentra en `<div class="data-panel system-status">`.
  - En Código: La actualización de datos está manejada por `src/components/system-monitor.js`.
