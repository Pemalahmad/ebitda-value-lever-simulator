import React, { useState } from 'react';
import { Segmented } from './Dots.jsx';
import { EXPLORERS, Explorers } from './quant/Explorers.jsx';
import { Research } from './quant/Research.jsx';
import { Select } from './quant/QuantChart.jsx';
import { MarketReplay } from './quant/MarketReplay.jsx';

const WORKSPACES = [['replay', 'Market Replay'], ['explore', 'Explorers'], ['research', 'Strategy research']];

export default function QuantLab() {
  const [workspace, setWorkspace] = useState('replay');
  const [tool, setTool] = useState('charts');
  return <div className="quant-lab">
    <header className="quant-heading">
      <div><h3>Quant Lab</h3><p>Backtest GCC equities and explore portfolio risk.</p></div>
      <div className="quant-workspaces" data-selected={workspace}>
        <Segmented value={workspace} onChange={setWorkspace} options={WORKSPACES} label="Quant Lab workspace" />
      </div>
    </header>
    <div hidden={workspace !== 'replay'}><MarketReplay /></div>
    <div className="quant-explorers" hidden={workspace !== 'explore'}>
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
