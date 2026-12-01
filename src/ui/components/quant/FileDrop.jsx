// CSV picker that also accepts a dropped file. Non-CSV files are refused before they are read.
import React, { useState } from 'react';

const CSV_TYPES = new Set(['', 'text/csv', 'text/plain', 'application/csv', 'application/vnd.ms-excel']);
export const isCsv = (file) => /\.csv$/i.test(file.name) && CSV_TYPES.has(file.type);

export function FileDrop({ label, hint = 'Drop a CSV here or choose a file', onFile, ariaLabel }) {
  const [over, setOver] = useState(false);
  const [error, setError] = useState(null);
  const take = (file) => {
    if (!file) return;
    if (!isCsv(file)) { setError(`Drop a .csv file (${file.name} is not one).`); return; }
    setError(null);
    onFile(file);
  };
  const stop = (event) => { event.preventDefault(); event.stopPropagation(); };
  return <div className="file-drop-wrap">
    <label className={`file-drop quant-control${over ? ' over' : ''}`}
      onDragEnter={(e) => { stop(e); setOver(true); }} onDragOver={(e) => { stop(e); e.dataTransfer.dropEffect = 'copy'; }}
      onDragLeave={(e) => { stop(e); if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
      onDrop={(e) => { stop(e); setOver(false); take(e.dataTransfer.files?.[0]); }}>
      <span>{label}</span>
      <span className="file-drop-hint">{hint}</span>
      <input type="file" accept=".csv,text/csv" aria-label={ariaLabel} onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        take(file);
      }} />
    </label>
    {error && <small className="neg" role="alert">{error}</small>}
  </div>;
}
