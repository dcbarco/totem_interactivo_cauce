// ===========================================================================
// main.ts — punto de entrada
// Crea la App, registra las experiencias disponibles y arranca con la primera
// experiencia real (Cauce Generativo). El placeholder queda disponible en el
// AdminPanel para diagnóstico.
// ===========================================================================

import './styles/main.css';

import { App } from './core/App.ts';
import { PlaceholderExperience } from './experiences/_placeholder/PlaceholderExperience.ts';
import { CauceGenerativoExperience } from './experiences/01-cauce-generativo/CauceGenerativoExperience.ts';
import { TintaEnAguaExperience } from './experiences/02-tinta-en-agua/TintaEnAguaExperience.ts';
import { RioDeSaberesExperience } from './experiences/03-rio-de-saberes/RioDeSaberesExperience.ts';
import { VorticeExperience } from './experiences/04-vortice/VorticeExperience.ts';

const container = document.getElementById('app');
if (!container) {
  throw new Error('No se encontró el contenedor #app en el DOM.');
}

const app = new App(container);

// Registro de experiencias. En prompts posteriores se añadirán las demás.
app.registry.register(
  'cauce-generativo',
  'Cauce Generativo',
  () => new CauceGenerativoExperience(),
);
app.registry.register(
  'tinta-en-agua',
  'Tinta en Agua',
  () => new TintaEnAguaExperience(),
);
app.registry.register(
  'rio-de-saberes',
  'Río de Saberes',
  () => new RioDeSaberesExperience(),
);
app.registry.register(
  'vortice',
  'Vórtice',
  () => new VorticeExperience(),
);
app.registry.register(
  'placeholder',
  'Placeholder (hola mundo)',
  () => new PlaceholderExperience(),
);

// Experiencia inicial: la primera experiencia real.
void app.switchToExperience('cauce-generativo');
app.start();
