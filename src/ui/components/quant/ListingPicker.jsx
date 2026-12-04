// Searchable GCC listing picker: type a symbol, name, sector or country across every bundled market.
import React, { useMemo, useRef, useState } from 'react';
import { GCC_EQUITY_VENUES, countrySearchText } from '../../../engine/gccMarket.js';
import { SearchResults, listKeys, useListId, useSearchList } from '../SearchList.jsx';

const listingText = (x) => `${x.symbol} ${x.name} ${x.sector ?? ''} ${countrySearchText(x.country)}`;
const display = (x) => (x ? `${x.symbol} · ${x.name}` : '');

// `country` orders that market's listings first when the box is empty.
export function ListingPicker({ label = 'Listing', instruments = [], value, country, onChange }) {
  const id = useListId();
  const input = useRef(null);
  const [open, setOpen] = useState(false);
  const current = instruments.find((x) => x.id === value);
  const ordered = useMemo(() => [...instruments].sort((a, b) => (a.country === country ? 0 : 1) - (b.country === country ? 0 : 1)), [instruments, country]);
  const items = useMemo(() => ordered.map((x) => ({ ...x, venueName: GCC_EQUITY_VENUES[x.venue]?.name ?? x.venue })), [ordered]);
  const list = useSearchList(items, { text: listingText, limit: 40 });
  const close = () => { setOpen(false); list.setQuery(''); };
  const pick = (x) => { close(); onChange(x); input.current?.blur(); };
  return <div className="listing-picker quant-control">
    <label htmlFor={`${id}-input`}><span>{label}</span></label>
    <input ref={input} id={`${id}-input`} type="text" role="combobox" aria-expanded={open} aria-controls={id} aria-autocomplete="list"
      aria-activedescendant={open && list.results.length ? `${id}-${list.active}` : undefined}
      value={open ? list.query : display(current)} placeholder={display(current) || 'Search listings'} spellCheck={false} autoComplete="off"
      onFocus={(e) => { setOpen(true); e.target.select(); }} onBlur={close}
      onChange={(e) => { setOpen(true); list.setQuery(e.target.value); }}
      onKeyDown={(e) => {
        if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) { e.preventDefault(); setOpen(true); return; }
        // Typing after Escape starts a new search instead of appending to the shown listing name.
        if (!open && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { list.setQuery(''); setOpen(true); return; }
        if (open) listKeys(e, { ...list, pick, close: () => { close(); } });
      }} />
    {open && <div className="listing-popup"><SearchResults id={id} label={`${label} results`} {...list} pick={pick}
      group={(x) => x.venueName}
      render={(x) => <><span className="search-label"><b>{x.symbol}</b> {x.name}</span><span className="search-hint">{x.sector}</span></>}
      empty="No listing matches" /></div>}
  </div>;
}
