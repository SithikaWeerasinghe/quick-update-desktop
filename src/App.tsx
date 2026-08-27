import { useEffect, useState } from 'react';
import TitleBar from './components/TitleBar';

const App = () => {
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    window.quickUpdate.getAlwaysOnTop().then(setPinned);
  }, []);

  const handleTogglePin = async () => {
    const next = await window.quickUpdate.toggleAlwaysOnTop();
    setPinned(next);
  };

  return (
    <div className="app-shell">
      <TitleBar
        pinned={pinned}
        onTogglePin={handleTogglePin}
        onMinimize={() => window.quickUpdate.minimize()}
        onClose={() => window.quickUpdate.close()}
      />
      <main className="app-body">
        <p className="placeholder-text">Ready for your next update.</p>
      </main>
    </div>
  );
};

export default App;
