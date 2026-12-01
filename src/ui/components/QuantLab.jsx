import React, { useState } from 'react';
import { Segmented } from './Dots.jsx';
import { EXPLORERS, Explorers } from './quant/Explorers.jsx';
import { Research } from './quant/Research.jsx';
import { Select } from './quant/QuantChart.jsx';

const WORKSPACES = [['explore', 'Explorers'], ['research', 'Strategy research']];

export default function QuantLab() {
  const [workspace, setWorkspace] = useState('explore');
  const [tool, setTool] = useState('monte');
  return <div className="quant-lab">
    <header className="quant-heading">
      <div><h3>Quant Lab</h3><p>Explore risk, portfolios and strategy evidence with seeded experiments.</p></div>
      <Segmented value={workspace} onChange={setWorkspace} options={WORKSPACES} label="Quant Lab workspace" />
    </header>
    <div hidden={workspace !== 'explore'}>
      <nav className="quant-explorer-nav" aria-label="Quant explorers">{EXPLORERS.map(([id, label]) =>
        <button key={id} type="button" aria-pressed={tool === id} onClick={() => setTool(id)}>{label}</button>)}</nav>
      <div className="quant-explorer-select"><Select label="Explorer" value={tool} options={EXPLORERS} onChange={setTool} /></div>
      <Explorers tool={tool} />
    </div>
    <div hidden={workspace !== 'research'}>
      <Research openOverfit={() => { setTool('overfit'); setWorkspace('explore'); }} />
    </div>
  </div>;
}
