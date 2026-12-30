import { createRoot } from 'react-dom/client';
import App from './App';
import { loadCustom } from './custom';
import './styles.css';

// Voliteľný priečinok custom/ sa načíta pred prvým vykreslením, aby téma nepreblikla.
void loadCustom()
  .catch(() => null)
  .then((custom) => createRoot(document.getElementById('root')!).render(<App custom={custom} />));
