import { CASE_BACKEND_KEY, CASE_BACKEND_ORIGIN } from '../config/caseBackend.js';

const SESSION_KEY = 'evls.committee-workspace.1';

function credentials(workspace, token) {
  if (typeof workspace !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(workspace)
    || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
  return { workspace, token };
}

export function parseWorkspaceLink(hash) {
  const params = new URLSearchParams(hash);
  return credentials(params.get('workspace'), params.get('access'));
}

export function workspaceLink({ workspace, token }) {
  const url = new URL(window.location.pathname, window.location.origin);
  url.hash = new URLSearchParams({ tab: 'cases', workspace, access: token });
  return url.href;
}

export function readWorkspaceSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY));
    return credentials(saved?.workspace, saved?.token);
  } catch {
    return null;
  }
}

export function saveWorkspaceSession(session) {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // This browser may disable site storage. The connection lasts for this visit.
  }
}

export const newWorkspaceToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) => n.toString(16).padStart(2, '0')).join('');

export async function workspaceRequest(session, action, value = null, signal) {
  let response;
  try {
    response = await fetch(CASE_BACKEND_ORIGIN + '/rest/v1/rpc/portfolio_case_workspace', {
      method: 'POST',
      headers: { apikey: CASE_BACKEND_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_action: action, p_workspace: session.workspace, p_token: session.token, p_value: value }),
      signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Could not reach the committee workspace. Check your connection and retry.');
  }
  if (response.status === 401 || response.status === 403) {
    const error = new Error('This workspace link is invalid or has been revoked.');
    error.accessDenied = true;
    throw error;
  }
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    const safe = ['Workspace creation is temporarily limited', 'A different snapshot already uses this case ID',
      'This workspace has reached its 100-link limit', 'This workspace has reached its 100-case limit'];
    throw new Error(safe.includes(problem.message) ? problem.message : 'The workspace could not complete the request. Try again.');
  }
  return response.json();
}
