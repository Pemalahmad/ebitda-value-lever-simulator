import React, { useState } from 'react';
import { votingDeadlineLabel } from '../caseReview.js';
import { Pill } from './Dots.jsx';

const titles = {
  vote_reminder: 'Voting reminder',
  all_voted: 'Everyone has voted',
  deadline_passed: 'Voting deadline passed',
  brief_revised: 'Decision Brief revised',
  decision_recorded: 'Final decision recorded',
};

function detail(notice) {
  if (notice.kind === 'brief_revised') return `The chair published Decision Brief version ${notice.briefVersion}.`;
  if (notice.kind === 'vote_reminder') return `Vote by ${votingDeadlineLabel(notice.deadlineAt)}.`;
  if (notice.kind === 'decision_recorded') return 'The chair recorded the final outcome.';
  const count = `${notice.submitted} of ${notice.eligible} active members submitted a vote.`;
  return notice.kind === 'deadline_passed' ? `${votingDeadlineLabel(notice.deadlineAt)} · ${count}` : count;
}

export function CommitteeInbox({ workspace, openCase, openBrief }) {
  const notices = workspace.data.notifications ?? [];
  const unread = workspace.data.unreadNotifications ?? 0;
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const read = async (notice) => {
    setPending(true);
    setError('');
    try {
      await workspace.mutateReview(notice ? 'read_notice' : 'read_all_notices', notice ? { id: notice.id } : {});
    } catch (problem) {
      setError(problem.message);
    } finally { setPending(false); }
  };
  return <section className="committee-inbox" aria-label="Committee notifications">
    <details>
      <summary><span>Notifications</span>{unread > 0 && <Pill>{unread} unread</Pill>}</summary>
      {unread > 0 && <button className="ghost sm" type="button" disabled={pending} onClick={() => read(null)}>Mark all read</button>}
      {error && <p role="alert" className="neg">{error}</p>}
      {notices.length === 0 ? <p>No committee notifications yet.</p> : <ul className="review-notices">
        {notices.map((notice) => {
          const item = workspace.data.cases.find(({ id }) => id === notice.caseId);
          return <li key={notice.id} data-unread={!notice.readAt}>
            <div><strong>{titles[notice.kind]}</strong>{item && <span> · {item.name}</span>}<p>{detail(notice)}</p>
              <small>{votingDeadlineLabel(notice.createdAt)}</small></div>
            {item && <button className="ghost sm" type="button" onClick={() => {
              if (notice.kind === 'brief_revised') openBrief(item.id, notice.briefVersion);
              else openCase(item.id);
              if (!notice.readAt) void read(notice);
            }}>{notice.kind === 'brief_revised' ? 'Open brief version' : 'Open review'}</button>}
          </li>;
        })}
      </ul>}
    </details>
  </section>;
}
