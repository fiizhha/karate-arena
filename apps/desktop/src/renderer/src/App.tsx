import { useEffect, useState } from 'react';
import { DisplayScreen } from './pages/DisplayScreen';
import { OperatorApp } from './OperatorApp';

function useHashRoute(): string {
  const [route, setRoute] = useState(() => window.location.hash.replace(/^#/, '') || '/');
  useEffect(() => {
    const onChange = () => setRoute(window.location.hash.replace(/^#/, '') || '/');
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export function App() {
  const route = useHashRoute();
  if (route.startsWith('/display')) return <DisplayScreen />;
  return <OperatorApp />;
}
