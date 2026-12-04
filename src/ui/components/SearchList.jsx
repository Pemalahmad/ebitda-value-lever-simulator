// Type-to-filter list shared by the command palette and the listing picker
// (WAI-ARIA combobox with a listbox popup; the input keeps focus, arrows move the active option).
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { rankItems } from '../search.js';

export function useSearchList(items, { text, limit = 60 }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const results = useMemo(() => rankItems(items, query, { text, limit }), [items, query, text, limit]);
  useEffect(() => setActive(0), [query, items]);
  return { query, setQuery, results, active: Math.min(active, Math.max(0, results.length - 1)), setActive };
}

// Keyboard handling for the input that owns the list. Returns true when it handled the key.
export function listKeys(event, { results, active, setActive, pick, close }) {
  const move = (to) => { event.preventDefault(); setActive((to + results.length) % Math.max(1, results.length)); };
  if (event.key === 'ArrowDown') move(active + 1);
  else if (event.key === 'ArrowUp') move(active - 1);
  else if (event.key === 'Home' && event.ctrlKey) move(0);
  else if (event.key === 'End' && event.ctrlKey) move(results.length - 1);
  else if (event.key === 'Enter') { if (results[active]) { event.preventDefault(); pick(results[active]); } }
  else if (event.key === 'Escape' && close) { event.preventDefault(); event.stopPropagation(); close(); }
  else return false;
  return true;
}

// The listbox. `group(item)` adds a heading whenever it changes; `render(item)` draws a row.
export function SearchResults({ id, label, results, active, setActive, pick, group, render, empty = 'No matches' }) {
  const list = useRef(null);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active, results]);
  // The empty state keeps the id the combobox points at with aria-controls.
  if (!results.length) return <p id={id} className="search-empty" role="status">{empty}</p>;
  let last = null;
  return <ul ref={list} id={id} className="search-results" role="listbox" aria-label={label}>
    {results.map((item, k) => {
      const heading = group?.(item);
      const showHeading = heading && heading !== last;
      last = heading;
      return <React.Fragment key={item.id}>
        {showHeading && <li className="search-group" role="presentation">{heading}</li>}
        <li id={`${id}-${k}`} role="option" aria-selected={k === active} className="search-option"
          onPointerMove={() => k !== active && setActive(k)} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(item)}>
          {render(item)}
        </li>
      </React.Fragment>;
    })}
  </ul>;
}

export const useListId = () => `sl${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
