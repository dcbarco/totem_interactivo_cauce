# CAUCE Kiosko

Aplicación interactiva para un kiosko táctil vertical de gran formato, parte del proyecto **CAUCE** (Circuito Abierto Universitario de Conocimiento Expandido) de la Universidad de Caldas. Es una pieza de divulgación científica que vive en una sala expositiva: una pantalla 4K vertical con multitouch IR sobre vidrio, en modo kiosco. La app aloja **4 experiencias intercambiables** (se construyen en prompts posteriores); este repositorio contiene el chasis y el núcleo compartido más una experiencia "hola mundo".

## Stack

- **Vite** + **TypeScript** (modo estricto)
- **Three.js** como motor gráfico (importación modular)
- **GSAP** para animaciones puntuales
- **lil-gui** + **stats.js** solo en modo desarrollo
- Shell en vanilla TS/HTML/CSS (sin frameworks de UI)
- Deploy en **Cloudflare Pages**

## Hardware objetivo

SAT TK555V2 — pantalla 55" 4K UHD vertical (2160×3840), Intel Core i5 12.ª gen, **Intel UHD integrada** (sin GPU dedicada), 8 GB RAM, multitouch IR sobre vidrio templado. Windows en modo kiosco con Chrome/Edge en fullscreen. El budget de GPU es ajustado: las simulaciones pesadas renderizan a FHD (ver `RenderTargetPool`) y `devicePixelRatio` se limita a 2.

## Desarrollo

```bash
npm install
npm run dev
```

Vite abre el navegador automáticamente. Deberías ver el fondo teal oscuro, "CAUCE" centrado y "Toca para probar"; cada toque genera un círculo de color que se desvanece. En desarrollo aparece el contador de FPS (stats.js) en la esquina superior izquierda y el cursor permanece visible.

## Build

```bash
npm run build      # tsc (typecheck) + vite build → dist/
npm run preview    # sirve dist/ localmente para verificar
```

## Deploy a Cloudflare Pages

1. Hacé `git init`, commit y push del repo a GitHub/GitLab.
2. En el dashboard de Cloudflare Pages: **Create a project → Connect to Git** y elegí el repo.
3. Configuración de build:
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Node version:** 18 o superior (variable `NODE_VERSION`).
4. El archivo `public/_headers` define las cabeceras de seguridad y el cacheo de `/assets/*`. Vite lo copia a `dist/_headers` durante el build y Cloudflare lo aplica automáticamente.

## Panel de administración

Oculto por diseño (kiosko público). Para abrirlo: **4 toques rápidos (en menos de 2 segundos) en la esquina superior izquierda** (zona de 100×100 px). Muestra la lista de experiencias (botones grandes), el FPS actual y un botón "Cerrar". Se cierra con "Cerrar" o tras 60 segundos sin interacción. El cambio de experiencia es manual desde aquí; no hay scheduling.

## Estructura de carpetas

```
cauce-kiosko/
├── public/
│   ├── fonts/                 # fuentes web (.woff2) — placeholder
│   ├── textures/              # texturas — placeholder
│   └── _headers               # cabeceras Cloudflare Pages (se copia a dist/)
├── src/
│   ├── core/
│   │   ├── App.ts             # orquestador: renderer, loop, switch de experiencias
│   │   ├── PointerManager.ts  # punteros táctiles + One Euro Filter
│   │   ├── InactivityWatcher.ts  # attract mode por inactividad
│   │   ├── RenderTargetPool.ts   # pool de render targets (budget GPU)
│   │   ├── Theme.ts           # paleta y tokens de marca CAUCE
│   │   ├── AdminPanel.ts      # panel oculto (gesto secreto)
│   │   ├── ExperienceRegistry.ts # registro de experiencias
│   │   └── types.ts           # interfaces compartidas (Experience, Pointer, ...)
│   ├── experiences/
│   │   └── _placeholder/
│   │       └── PlaceholderExperience.ts
│   ├── shaders/               # GLSL — placeholder
│   ├── styles/
│   │   └── main.css
│   └── main.ts
├── index.html
├── vite.config.ts
├── tsconfig.json
└── package.json
```

## Cómo añadir una nueva experiencia

1. Creá una carpeta en `src/experiences/<mi-experiencia>/` con una clase que implemente la interfaz `Experience` (ver `src/core/types.ts`). El ciclo de vida es: `init(ctx)` → (`update(dt)` + `render()` por frame) → `destroy()`. Los hooks `onPointerDown/Move/Up`, `onAttractEnter/Exit` y `onResize` son opcionales.
2. La experiencia recibe un `ExperienceContext` con la escena, la cámara ortográfica compartida (espacio de píxeles, origen arriba-izquierda), el renderer, el mapa de punteros activos, el tamaño en píxeles, los tokens del tema y el `RenderTargetPool`. Una experiencia 3D puede crear su propia cámara.
3. Registrala en `src/main.ts`:

   ```ts
   app.registry.register('mi-id', 'Nombre visible', () => new MiExperiencia());
   ```

4. Ya aparece en el AdminPanel y se puede activar tocándola. Para arrancar con ella, cambiá la llamada inicial `app.switchToExperience('mi-id')`.

## Experiencias

- **Cauce Generativo** (`src/experiences/01-cauce-generativo/`) — experiencia inicial. Ríos abstractos que fluyen hacia abajo siguiendo un *flow field* de noise, con partículas, palabras a la deriva, confluencias y trazos creados al tocar. Es la experiencia con la que arranca la app.
- **Placeholder** — el "hola mundo" del chasis, disponible en el AdminPanel para diagnóstico.

## Desviaciones de la especificación

### Cauce Generativo

- **Doble representación del flow field (GPU + CPU).** El noise se calcula en GLSL para el *fondo visual* (se escribe a un `RenderTarget` del pool), tal como pide la spec. Pero el movimiento de partículas/cauces/palabras se muestrea con un **puerto del mismo Simplex noise en CPU** (`FlowField.ts`), porque leer la textura del flow field de vuelta a CPU cada frame (`readPixels`) provoca stalls de pipeline que romperían los 60fps en la GPU integrada del kiosko. Ambas usan los mismos parámetros, así que coinciden visualmente.
- **Cauces como ribbon mesh custom** (no `THREE.Line2`). `Line2` no soporta grosor variable por vértice ni opacidad por vértice, ambos requeridos (cabeza gruesa/opaca → cola fina/transparente). Se añadieron dos shaders no listados en la spec: `shaders/trail.vert` y `shaders/trail.frag`.
- **Palabras flotantes como `PlaneGeometry` + `CanvasTexture`** (no `THREE.Sprite`). Bajo la cámara Y-down compartida, un `Sprite` queda con el texto invertido verticalmente; un plano con `texture.flipY = false` lo orienta correctamente. Las texturas se pre-renderizan una sola vez en `init()`.

### Chasis base

- **`PlaceholderExperience` dibuja el texto con un overlay HTML** en lugar de geometría de texto Three.js. Renderizar tipografías en Three requiere cargar/parsear fuentes; para un "hola mundo" un overlay DOM es más simple y liviano. Los círculos de toque sí son geometría Three.js, por lo que el pipeline gráfico queda verificado.
- Se añadieron helpers menores no listados explícitamente: `PALETTE` y `randomPaletteColor()` en `Theme.ts` (usados por el placeholder y el admin), todos dentro de archivos ya especificados.
- **`_headers` se ubicó en `public/`** en vez de la raíz del proyecto. Cloudflare Pages busca el archivo en el directorio de salida (`dist/`), y Vite solo copia a `dist/` lo que está en `public/`. Desde la raíz nunca llegaría al deploy; desde `public/` sí.

## Restricciones del proyecto

- TypeScript estricto; el código pasa `tsc --noEmit` sin errores.
- Sin `localStorage`/`sessionStorage`/cookies/IndexedDB (kiosko público, no se persiste nada).
- Sin audio, sin frameworks de UI, sin analytics, sin scheduling.
- Comentarios en español (el equipo mantiene el proyecto en español).
