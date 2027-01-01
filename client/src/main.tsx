import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { ServerRepertoireStore } from './storage/ServerRepertoireStore.ts';
import './styles.css';

const store = new ServerRepertoireStore();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App store={store} />
  </StrictMode>,
);
