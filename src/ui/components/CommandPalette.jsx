// ⌘K / Ctrl+K command palette: jump to any tab, Portfolio Lab view, Quant Lab workspace,
// explorer, research topic or GCC listing chart by typing.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildCommands } from '../search.js';
import { requestNavigation } from '../navigation.js';
import { tabForKey } from '../routes.js';
import { Icon } from './Icons.jsx';
import { SearchResults, listKeys, useListId, useSearchList } from './SearchList.jsx';

const commandText = (c) => c.text;
const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export function PaletteButton({ onOpen }) {
  return <button type="button" className="ghost sm palette-btn" onClick={onOpen} aria-keyshortcuts="Meta+K Control+K" title="Search tabs, tools and listings">
    <Icon name="search" size={14} /><span>Search</span><kbd>{isMac() ? '⌘K' : 'Ctrl K'}</kbd>
  </button>;
}

// Opens on ⌘K / Ctrl+K from anywhere, and on "/" when focus is not in a text field.
export function usePaletteShortcut(setOpen) {
  useEffect(() => {
    const onKey = (event) => {
      const typing = event.target.closest?.('input, textarea, select, [contenteditable="true"]');
      if ((event.key === 'k' || event.key === 'K') && (event.metaKey || event.ctrlKey) && !event.altKey) {
        event.preventDefault();
        setOpen((open) => !open);
      } else if (event.key === '/' && !typing && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);
}

// Number keys open the tabs in bar order (1 is the first), unless focus is in a field or a dialog is open.
export function useTabKeys(go) {
  const latest = useRef(go);
  latest.current = go;
  useEffect(() => {
    const onKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      if (event.target.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="slider"]')) return;
      const id = tabForKey(event.key);
      if (!id) return;
      event.preventDefault();
      latest.current(id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

function useCatalog(open) {
  const [catalog, setCatalog] = useState(null);
  useEffect(() => {
    if (!open || catalog) return undefined;
    const controller = new AbortController();
    fetch(`${import.meta.env.BASE_URL}market-history/catalog.json`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null)).then((data) => data && Array.isArray(data.instruments) && setCatalog(data)).catch(() => {});
    return () => controller.abort();
  }, [open, catalog]);
  return catalog;
}

export function CommandPalette({ open, onClose }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const id = useListId();
  const catalog = useCatalog(open);
  const commands = useMemo(() => buildCommands({ catalog }), [catalog]);
  const list = useSearchList(commands, { text: commandText, limit: 50 });
  useEffect(() => {
    const el = dialog.current;
    if (!open || !el) return undefined;
    const opener = document.activeElement;
    if (!el.open) el.showModal();
    input.current?.focus();
    return () => { if (el.open) el.close(); opener?.focus?.(); };
  }, [open]);
  useEffect(() => { if (!open) list.setQuery(''); }, [open]);
  if (!open) return null;
  const pick = (command) => { onClose(); requestNavigation(command.target); };
  return <dialog ref={dialog} className="palette-dialog" aria-label="Search the workspace" onClose={onClose}
    onClick={(e) => e.target === dialog.current && onClose()}>
    <div className="palette">
      <label className="palette-input"><Icon name="search" size={16} />
        <input ref={input} type="text" role="combobox" aria-expanded="true" aria-controls={id} aria-autocomplete="list"
          aria-activedescendant={list.results.length ? `${id}-${list.active}` : undefined} aria-label="Search tabs, tools and listings"
          placeholder="Search tabs, explorers, research topics or listings…" value={list.query} spellCheck={false} autoComplete="off"
          onChange={(e) => list.setQuery(e.target.value)} onKeyDown={(e) => listKeys(e, { ...list, pick })} />
      </label>
      <SearchResults id={id} label="Results" {...list} pick={pick} group={(c) => c.group}
        render={(c) => <><span className="search-label">{c.label}</span><span className="search-hint">{c.hint}</span></>}
        empty={`Nothing matches “${list.query}”`} />
      <footer className="palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>↵</kbd> open</span><span><kbd>esc</kbd> close</span></footer>
    </div>
  </dialog>;
}
