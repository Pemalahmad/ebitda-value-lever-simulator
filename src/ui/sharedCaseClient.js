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

async function request(endpoint, session, action, value, signal) {
  let response;
  try {
    response = await fetch(`${CASE_BACKEND_ORIGIN}/rest/v1/rpc/${endpoint}`, {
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
      'This workspace has reached its 100-link limit', 'This workspace has reached its 100-case limit',
      'A case with a committee review cannot be deleted.', 'Invalid member link.', 'Enter a member name.',
      'This workspace has reached its 100-member limit.', 'A member with this name already exists. Use a replacement link.',
      'Committee member not found.', 'Shared case not found.', 'Voting is closed.', 'Choose a position and enter a comment.',
      'The vote is no longer collecting.', 'Discussion is closed.', 'Enter a discussion comment.',
      'This case has reached its discussion comment limit.', 'Open discussion before recording a final decision.',
      'Enter the decision, chair name, rationale and any required conditions.', 'Enter a valid follow-up date.',
      'The voting deadline has passed.', 'Choose a future voting deadline.', 'Choose a valid voting deadline and reminder.',
      'This case has no saved Decision Brief.', 'The Decision Brief or exports exceed the shared case size limit.',
      'Load the shared case before attaching its brief.', 'A Decision Brief is already saved to this case.',
      'A newer Decision Brief has been published. Open the latest version before revising.',
      'Keep the revision note within 300 characters.', 'Choose a valid voting reminder.', 'The deadline can only change while votes are sealed.'];
    throw new Error(safe.includes(problem.message) ? problem.message : 'The workspace could not complete the request. Try again.');
  }
  return response.json();
}

export const workspaceRequest = (session, action, value = null, signal) =>
  request('portfolio_case_workspace', session, action, value, signal);

export const caseReviewRequest = (session, action, value, signal) =>
  request('portfolio_case_review', session, action, value, signal);

export const caseBriefRequest = (session, action, value, signal) =>
  request('portfolio_case_brief', session, action, value, signal);
