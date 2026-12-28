import '@fontsource-variable/instrument-sans';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { useAtlas } from './useAtlas';

function Root() {
  const { atlas, failed } = useAtlas();
  if (failed) {
    return (
      <p className="startup" role="alert">
        The structure list did not load. Check your connection, then reload the page.
      </p>
    );
  }
  if (!atlas) return <p className="startup">Loading the structure list…</p>;
  return <App atlas={atlas} />;
}

createRoot(document.getElementById('root')!).render(<Root />);
