import React, { useEffect, useState } from 'react';
import { onNavigation } from '../navigation.js';
import { Segmented } from './Dots.jsx';
import { EXPLORERS, Explorers } from './quant/Explorers.jsx';
import { Research } from './quant/Research.jsx';
import { Select } from './quant/QuantChart.jsx';
import { MarketReplay } from './quant/MarketReplay.jsx';
import { FundMoves } from './quant/FundMoves.jsx';
import { Breadth } from './quant/Breadth.jsx';
import { CHART_DEFAULTS, ChartsTool } from './quant/charts/ChartsTool.jsx';

import { QUANT_WORKSPACES as WORKSPACES } from '../routes.js';

export default function QuantLab({ pulse }) {
  const [workspace, setWorkspace] = useState('charts');
  const [tool, setTool] = useState('monte');
  const [chart, setChart] = useState(CHART_DEFAULTS);
  const updateChart = (key, value) => setChart((current) => ({ ...current, [key]: value }));
  useEffect(() => onNavigation(['workspace', 'tool'], ({ workspace: w, tool: t }) => { if (w) setWorkspace(w); if (t) setTool(t); }), []);
  return <div className="quant-lab">
    <header className="quant-heading">
      <div><h3>Quant Lab</h3><p>Read GCC charts through ten indicators, see how broad a market move is, test which signals hold up, backtest strategies and follow the region's funds.</p></div>
      <div className="quant-workspaces" data-selected={workspace}>
        <Segmented value={workspace} onChange={setWorkspace} options={WORKSPACES} label="Quant Lab workspace" />
      </div>
    </header>
    <div hidden={workspace !== 'charts'}><ChartsTool settings={chart} update={updateChart} /></div>
    {workspace === 'breadth' && <Breadth enabled />}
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
    {workspace === 'funds' && <FundMoves pulse={pulse} />}
  </div>;
}
