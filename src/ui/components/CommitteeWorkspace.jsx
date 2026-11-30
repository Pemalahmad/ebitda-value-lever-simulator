import React, { useEffect, useState } from 'react';
import { readPortfolioCase } from '../../engine/index.js';
import { newWorkspaceToken, parseWorkspaceLink, readWorkspaceSession, saveWorkspaceSession, workspaceLink, workspaceRequest } from '../sharedCaseClient.js';

export function useCommitteeWorkspace(invitation, clearInvitation) {
  const [session, setSession] = useState(() => invitation ?? readWorkspaceSession());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((current) => current + 1);

  useEffect(() => { if (invitation) clearInvitation(); }, [invitation, clearInvitation]);
  useEffect(() => {
    if (!session) return undefined;
    const controller = new AbortController();
    let running = false;
    let denied = false;
    const sync = async () => {
      if (running || denied) return;
      running = true;
      try {
        const result = await workspaceRequest(session, 'list', null, controller.signal);
        if (controller.signal.aborted) return;
        const cases = result.cases.flatMap((item) => {
          try { return [readPortfolioCase(item)]; } catch { return []; }
        });
        saveWorkspaceSession(session);
        setData({ session, ...result, cases });
        setError('');
      } catch (problem) {
        if (controller.signal.aborted) return;
        if (problem.accessDenied) {
          denied = true;
          saveWorkspaceSession(null);
          setData(null);
        }
        setError(problem.message);
      } finally {
        running = false;
      }
    };
    const visible = () => { if (document.visibilityState === 'visible') void sync(); };
    void sync();
    const timer = setInterval(visible, 15_000);
    document.addEventListener('visibilitychange', visible);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [session, revision]);

  const connect = (next) => {
    setError('');
    setData(null);
    setSession(next);
  };
  const disconnect = () => {
    saveWorkspaceSession(null);
    connect(null);
  };
  const create = async () => {
    const next = { workspace: crypto.randomUUID(), token: newWorkspaceToken() };
    await workspaceRequest(next, 'create');
    saveWorkspaceSession(next);
    connect(next);
  };
  const active = data?.session === session ? data : null;
  const mutate = async (action, value) => {
    if (active?.role !== 'editor') throw new Error('Editor access is required.');
    await workspaceRequest(session, action, value);
    refresh();
  };
  return { session, data: active, error, connect, create, disconnect, mutate, refresh };
}

export function CommitteeWorkspace({ workspace, showShared }) {
  const [join, setJoin] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [link, setLink] = useState(null);
  const role = workspace.data?.role;

  const run = async (task) => {
    setPending(true);
    setNotice('');
    try { await task(); } catch (error) { setNotice(error.message); }
    finally { setPending(false); }
  };
  const presentLink = async (url, label) => {
    setLink({ url, label });
    try { await navigator.clipboard.writeText(url); setNotice(`${label} copied.`); }
    catch { setNotice(`Copy the ${label.toLowerCase()} below.`); }
  };
  const connect = (event) => {
    event.preventDefault();
    try {
      const url = new URL(join);
      const invitation = parseWorkspaceLink(url.hash.slice(1));
      if (!invitation) throw new Error();
      workspace.connect(invitation);
      showShared(true);
      setJoin('');
      setNotice('');
    } catch {
      setNotice('Paste a complete Portfolio Lab workspace link.');
    }
  };
  const disconnect = () => {
    workspace.disconnect();
    showShared(false);
    setLink(null);
    setConfirmRevoke(false);
    setNotice('');
  };

  return <section className="committee-workspace" aria-label="Committee workspace">
    <div className="committee-heading">
      <div><h3>Committee workspace</h3>
        <p>{role === 'editor' ? 'Editor access · Publish saved cases and manage committee links.' :
          role === 'viewer' ? 'View-only access · Compare, open and export shared cases.' :
            workspace.session && !workspace.error ? 'Connecting to the workspace…' : 'Open the same case library on another device.'}</p>
      </div>
      {workspace.session && <div className="case-library-actions">
        <button type="button" className="ghost sm" onClick={workspace.refresh}>Refresh shared cases</button>
        <button type="button" className="ghost sm" disabled={pending} onClick={disconnect}>Disconnect</button>
      </div>}
    </div>
    {!workspace.session && <div className="committee-setup">
      <button type="button" className="ghost" disabled={pending} onClick={() => run(async () => {
        await workspace.create();
        setNotice('Workspace created. Keep your private editor link for access from another device, then publish a case.');
      })}>Create committee workspace</button>
      <form onSubmit={connect}>
        <label>Workspace link<input value={join} onChange={(event) => setJoin(event.target.value)} autoComplete="off" /></label>
        <button className="ghost" type="submit" disabled={!join.trim() || pending}>Open workspace</button>
      </form>
    </div>}
    {role === 'editor' && <div className="committee-setup">
      <button type="button" className="ghost" disabled={pending} onClick={() => run(async () => {
        const token = newWorkspaceToken();
        await workspace.mutate('invite', token);
        await presentLink(workspaceLink({ workspace: workspace.session.workspace, token }), 'Committee link');
      })}>Create view-only link</button>
      <button type="button" className="ghost" disabled={pending}
        onClick={() => { setLink({ url: workspaceLink(workspace.session), label: 'Editor link' }); setNotice('Copy this link and keep it private.'); }}>Show private editor link</button>
      {confirmRevoke
        ? <><button type="button" className="ghost neg" disabled={pending} onClick={() => run(async () => {
          await workspace.mutate('revoke');
          setLink(null);
          setConfirmRevoke(false);
          setNotice('All view-only links were revoked.');
        })}>Confirm revoke all links</button>
        <button type="button" className="ghost" onClick={() => setConfirmRevoke(false)}>Cancel</button></>
        : <button type="button" className="ghost" disabled={pending} onClick={() => setConfirmRevoke(true)}>Revoke view-only links</button>}
    </div>}
    {link && <label className="committee-link">{link.label}<input aria-label={link.label} readOnly value={link.url} onFocus={(event) => event.target.select()} />
      <small>{link.label === 'Editor link' ? 'Keep this link private. It allows publishing, deletion and access management.' : 'Anyone with this link can view and export the published cases.'}</small>
    </label>}
    {workspace.error && <p className="neg" role="alert">{workspace.error}</p>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
