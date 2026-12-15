import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { IconSprite } from './components/Icon';
import { initUi } from './lib/ui';
import { initPwa } from './lib/pwa';
import './index.css';

initUi();
initPwa();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <IconSprite />
    <App />
  </StrictMode>,
);
