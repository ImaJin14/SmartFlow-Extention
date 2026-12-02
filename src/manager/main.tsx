import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../ui/styles.css';
import { Manager } from './Manager';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Manager />
  </StrictMode>,
);
