import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RoleAuthProvider } from './context/RoleAuthContext';
import { ThemeProvider } from './context/ThemeContext';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <ThemeProvider>
      <RoleAuthProvider>
        <App />
      </RoleAuthProvider>
    </ThemeProvider>
  </ErrorBoundary>
);
