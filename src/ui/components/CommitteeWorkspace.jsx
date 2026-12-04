import React, { useEffect, useState } from 'react';
import { readPortfolioCase } from '../../engine/index.js';
import { newWorkspaceToken, parseWorkspaceLink, readWorkspaceSession, saveWorkspaceSession, workspaceLink, workspaceRequest, caseReviewRequest } from '../sharedCaseClient.js';

export function useCommitteeWorkspace(invitation, clearInvitation) {
  const [session, setSession] = useState(() => invitation ?? readWorkspaceSession());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((current) => current + 1);

  // Keep the invitation before it leaves the address bar, so a failed first connection does not lose it.
  // A refused invitation is removed again below.
  useEffect(() => { if (invitation) { saveWorkspaceSession(invitation); clearInvitation(null); } }, [invitation, clearInvitation]);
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
  const mutateReview = async (action, value) => {
    await caseReviewRequest(session, action, value);
    refresh();
  };
  return { session, data: active, error, connect, create, disconnect, mutate, mutateReview, refresh };
}

export function CommitteeWorkspace({ workspace, showShared }) {
  const [join, setJoin] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [link, setLink] = useState(null);
  const [memberName, setMemberName] = useState('');
  const [pendingRevoke, setPendingRevoke] = useState(null);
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
    setPendingRevoke(null);
    setNotice('');
  };

  const memberLink = (action, member) => run(async () => {
    setLink(null);
    const token = newWorkspaceToken();
    await workspace.mutateReview(action, { ...member, token });
    setMemberName('');
    await presentLink(workspaceLink({ workspace: workspace.session.workspace, token }), 'Member voting link');
  });

  return <section className="committee-workspace" aria-label="Committee workspace">
    <div className="committee-heading">
      <div><h3>Committee workspace</h3>
        <p>{role === 'editor' ? 'Chair access · Publish cases, manage members and record decisions.' :
          role === 'member' ? `Committee member · ${workspace.data.memberName}` :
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
    {role === 'editor' && <details className="case-review-members">
      <summary>Committee members</summary>
      <p>Give each member their own voting link. Replacing or revoking a link preserves their submitted votes.</p>
      <form className="committee-setup" onSubmit={(event) => {
        event.preventDefault();
        void memberLink('invite_member', { name: memberName });
      }}>
        <label>Member name<input value={memberName} onChange={(event) => setMemberName(event.target.value)} maxLength={80} required /></label>
        <button className="ghost" type="submit" disabled={!memberName.trim() || pending}>Create voting link</button>
      </form>
      {workspace.data.members?.length > 0 && <ul className="review-member-list" aria-label="Committee member links">
        {workspace.data.members.map((member) => <li key={member.id}>
          <span><strong>{member.name}</strong> · {member.active ? 'Active link' : 'Access revoked'}</span>
          <div className="case-library-actions">
            <button type="button" className="ghost sm" disabled={pending} aria-label={`Replace link for ${member.name}`}
              onClick={() => memberLink('reissue_member', { memberId: member.id })}>Replace link</button>
            {member.active && (pendingRevoke === member.id
              ? <><button type="button" className="ghost sm neg" disabled={pending} onClick={() => run(async () => {
                await workspace.mutateReview('revoke_member', { memberId: member.id });
                setPendingRevoke(null);
                setLink(null);
                setNotice('Member access revoked.');
              })}>Confirm revoke member</button><button type="button" className="ghost sm" onClick={() => setPendingRevoke(null)}>Cancel</button></>
              : <button type="button" className="ghost sm" disabled={pending} aria-label={`Revoke link for ${member.name}`}
                onClick={() => setPendingRevoke(member.id)}>Revoke link</button>)}
          </div>
        </li>)}
      </ul>}
    </details>}
    {link && <label className="committee-link">{link.label}<input aria-label={link.label} readOnly value={link.url} onFocus={(event) => event.target.select()} />
      <small>{link.label === 'Editor link' ? 'Keep this link private. It gives chair access and controls the case library.' :
        link.label === 'Member voting link' ? 'Send only to the named member. The link lets its holder submit votes under their name.' :
          'Anyone with this link can view and export the published cases.'}</small>
    </label>}
    {workspace.error && <p className="neg" role="alert">{workspace.error}</p>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
