import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { MemoryRepertoireStore } from './storage/MemoryRepertoireStore.ts';
import './styles.css';

const store = new MemoryRepertoireStore();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App store={store} />
  </StrictMode>,
);
