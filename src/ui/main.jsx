import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

// The market snapshot is a data file beside the app (live/pulse.json, refreshed by CI), not part of the script,
// so the browser fetches it in parallel with the code. If it cannot be read, the copy built into the release is used.
async function loadPulse() {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}live/pulse.json`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const pulse = await response.json();
    if (!Array.isArray(pulse?.markets)) throw new Error('Unexpected snapshot.');
    return pulse;
  } catch {
    return (await import('../../data/pulse/pulse.json')).default;
  }
}

loadPulse().then((pulse) => createRoot(document.getElementById('root')).render(<App initialPulse={pulse} />));
