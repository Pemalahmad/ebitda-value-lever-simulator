import React, { useEffect, useRef, useState } from 'react';
import { REVIEW_PHASES, REVIEW_POSITIONS, VOTING_REMINDERS, dubaiDeadlineInput, votingDeadlineIso, votingDeadlineLabel } from '../caseReview.js';
import { caseReviewRequest } from '../sharedCaseClient.js';
import { Pill } from './Dots.jsx';

const date = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });
const timestamp = (value) => date.format(new Date(value));

function Position({ label, value, setValue }) {
  return <label>{label}<select aria-label={label} required value={value} onChange={(event) => setValue(event.target.value)}>
    <option value="">Choose a position</option>
    {Object.entries(REVIEW_POSITIONS).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
  </select></label>;
}

function VotingSchedule({ review, busy, starting, submit, close }) {
  const suggestion = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const [date, setDate] = useState(() => dubaiDeadlineInput(review.deadlineAt ?? suggestion));
  const [minutes, setMinutes] = useState(review.reminderMinutes ?? 1440);
  const deadlineAt = votingDeadlineIso(date);
  return <form className="review-form" onSubmit={async (event) => {
    event.preventDefault();
    if (await submit(starting ? 'start' : 'set_deadline', { deadlineAt, reminderMinutes: Number(minutes) },
      starting ? 'Private voting started.' : 'Voting deadline updated.')) close();
  }}>
    <label>Voting deadline (Dubai time)<input type="datetime-local" required value={date} onChange={(event) => setDate(event.target.value)} /></label>
    <label>Reminder for members without a vote<select aria-label="Reminder for members without a vote" value={minutes}
      onChange={(event) => setMinutes(event.target.value)}>
      {VOTING_REMINDERS.map(([lead, title]) => <option key={lead} value={lead}>{title}</option>)}
    </select></label>
    <p className="review-wide">Voting closes at the deadline. Submissions stay sealed until the chair opens discussion.</p>
    <div className="review-actions review-wide">
      <button className="btn primary" type="submit" disabled={busy || !deadlineAt}>{starting ? 'Start private voting' : 'Save deadline'}</button>
      {!starting && <button className="ghost" type="button" onClick={close}>Cancel</button>}
    </div>
  </form>;
}

function MemberVote({ ownVote, busy, submit }) {
  const [position, setPosition] = useState(ownVote?.position ?? '');
  const [comment, setComment] = useState(ownVote?.comment ?? '');
  return <form className="review-form" onSubmit={(event) => {
    event.preventDefault();
    void submit('vote', { position, comment }, 'Private vote saved.');
  }}>
    <Position label="Your vote" value={position} setValue={setPosition} />
    <label className="review-wide">Private vote comment<textarea aria-label="Private vote comment" required value={comment} maxLength={1600}
      onChange={(event) => setComment(event.target.value)} /></label>
    <div className="review-actions"><button type="submit" className="btn primary" disabled={busy || !position || !comment.trim()}>
      {ownVote ? 'Update private vote' : 'Submit private vote'}</button></div>
  </form>;
}

function DiscussionComment({ busy, submit }) {
  const [comment, setComment] = useState('');
  const attempt = useRef(null);
  return <form className="review-form" onSubmit={async (event) => {
    event.preventDefault();
    attempt.current ??= crypto.randomUUID();
    if (await submit('comment', { comment, commentId: attempt.current }, 'Discussion comment posted.')) {
      setComment('');
      attempt.current = null;
    }
  }}>
    <label className="review-wide">Discussion comment<textarea aria-label="Discussion comment" value={comment} maxLength={1600} required
      onChange={(event) => { attempt.current = null; setComment(event.target.value); }} /></label>
    <div className="review-actions"><button className="ghost" type="submit" disabled={busy || !comment.trim()}>Post comment</button></div>
  </form>;
}

function DecisionForm({ busy, submit }) {
  const [draft, setDraft] = useState({ position: '', chairName: '', rationale: '', conditions: '', followUpDate: '' });
  const [confirm, setConfirm] = useState(false);
  const update = (key, value) => { setDraft((current) => ({ ...current, [key]: value })); setConfirm(false); };
  const valid = draft.position && draft.chairName.trim() && draft.rationale.trim()
    && (draft.position !== 'conditional' || draft.conditions.trim());

  return <form className="review-form review-decision-form" onSubmit={(event) => {
    event.preventDefault();
    if (confirm) void submit('decide', draft, 'Final decision recorded.');
    else setConfirm(true);
  }}>
    <h4 className="review-wide">Record the final decision</h4>
    <Position label="Final outcome" value={draft.position} setValue={(value) => update('position', value)} />
    <label>Chair name<input required value={draft.chairName} maxLength={80} onChange={(event) => update('chairName', event.target.value)} /></label>
    <label className="review-wide">Decision rationale<textarea aria-label="Decision rationale" required value={draft.rationale} maxLength={1600}
      onChange={(event) => update('rationale', event.target.value)} /></label>
    <label className="review-wide">Decision conditions<textarea aria-label="Decision conditions" required={draft.position === 'conditional'} value={draft.conditions}
      maxLength={1600} onChange={(event) => update('conditions', event.target.value)} /></label>
    <label>Follow-up date (optional)<input type="date" value={draft.followUpDate} onChange={(event) => update('followUpDate', event.target.value)} /></label>
    <div className="review-actions review-wide">
      {confirm && <p>Confirming closes discussion and locks this decision.</p>}
      <button type="submit" className="btn primary" disabled={busy || !valid}>{confirm ? 'Confirm final decision' : 'Record final decision'}</button>
      {confirm && <button type="button" className="ghost" onClick={() => setConfirm(false)}>Cancel</button>}
    </div>
  </form>;
}

function Decision({ decision }) {
  return <div className="review-decision">
    <h4>Final decision · {REVIEW_POSITIONS[decision.position]}</h4>
    <p>{decision.chairName} · {timestamp(decision.recordedAt)}</p>
    <dl>
      <dt>Rationale</dt><dd>{decision.rationale}</dd>
      {decision.conditions && <><dt>Conditions</dt><dd>{decision.conditions}</dd></>}
      {decision.followUpDate && <><dt>Follow-up date</dt><dd>{decision.followUpDate}</dd></>}
    </dl>
  </div>;
}

export function CaseReview({ item, workspace, close }) {
  const { session } = workspace;
  const role = workspace.data.role;
  const chair = role === 'editor';
  const participant = role === 'member' || chair;
  const phaseHint = workspace.data.reviews?.[item.id]?.phase;
  const [review, setReview] = useState(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [changeSchedule, setChangeSchedule] = useState(false);
  const refresh = () => setRevision((current) => current + 1);

  useEffect(() => {
    const controller = new AbortController();
    let running = false;
    const read = async () => {
      if (running) return;
      running = true;
      try {
        const result = await caseReviewRequest(session, 'read', { caseId: item.id }, controller.signal);
        if (!controller.signal.aborted) { setReview(result); setError(''); }
      } catch (problem) {
        if (!controller.signal.aborted) {
          if (problem.accessDenied) setReview(null);
          setError(problem.message);
        }
      } finally { running = false; }
    };
    const visible = () => { if (document.visibilityState === 'visible') void read(); };
    void read();
    const timer = setInterval(visible, 15_000);
    document.addEventListener('visibilitychange', visible);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener('visibilitychange', visible); };
  }, [session, item.id, phaseHint, revision]);

  const submit = async (action, fields, success) => {
    setBusy(true);
    setMessage(null);
    try {
      await workspace.mutateReview(action, { caseId: item.id, ...fields });
      setMessage({ text: success });
      return true;
    } catch (problem) {
      setMessage({ text: problem.message, error: true });
      return false;
    } finally { setBusy(false); refresh(); }
  };
  const phase = review?.phase;
  const collecting = phase === 'collecting';
  const discussion = phase === 'discussion';
  const expired = collecting && review.votingExpired;

  return <section id="pl-case-review" className="case-review" aria-label="Case committee review">
    <header className="committee-heading">
      <div><h3>Committee review · {item.name}</h3>{phase && <Pill>{expired ? 'Voting deadline passed' : REVIEW_PHASES[phase]}</Pill>}</div>
      <div className="case-library-actions">
        <button type="button" className="ghost sm" onClick={refresh}>Refresh review</button>
        <button type="button" className="ghost sm" onClick={close}>Close review</button>
      </div>
    </header>
    {error && <p className="neg" role="alert">{error}</p>}
    {!review && !error && <p>Loading review…</p>}
    {phase === 'not_started' && (chair
      ? <VotingSchedule review={review} busy={busy} starting submit={submit} close={() => setChangeSchedule(false)} />
      : <p>The chair has not started the review for this case.</p>)}
    {review?.deadlineAt && <p className="review-deadline"><strong>Voting deadline</strong> · {votingDeadlineLabel(review.deadlineAt)}</p>}
    {collecting && <>
      <p>{review.submitted} {review.submitted === 1 ? 'vote' : 'votes'} submitted
        {review.eligible > 0 && ` · ${review.eligibleSubmitted} of ${review.eligible} active members`}. Votes stay sealed until discussion opens.</p>
      {expired && <p>Voting is closed. The chair can open discussion or set a new deadline.</p>}
      {role === 'member' && !expired && <MemberVote ownVote={review.ownVote} busy={busy} submit={submit} />}
      {chair && (changeSchedule
        ? <VotingSchedule review={review} busy={busy} submit={submit} close={() => setChangeSchedule(false)} />
        : <button className="ghost sm review-schedule-button" type="button" onClick={() => setChangeSchedule(true)}>
          {review.deadlineAt ? 'Change voting deadline' : 'Set voting deadline'}</button>)}
      {chair && <div className="review-actions">
        {confirmOpen ? <>
          <p>Opening discussion reveals named votes and comments to the committee and closes voting.</p>
          <button className="btn primary" type="button" disabled={busy} onClick={() => submit('open', {}, 'Discussion opened.')}>Confirm open discussion</button>
          <button className="ghost" type="button" onClick={() => setConfirmOpen(false)}>Cancel</button>
        </> : <button className="btn primary" type="button" disabled={busy} onClick={() => setConfirmOpen(true)}>Open discussion</button>}
      </div>}
    </>}
    {discussion && !participant && <p>The committee is discussing this case. The final decision will appear here when recorded.</p>}
    {review?.decision && <Decision decision={review.decision} />}
    {(discussion || phase === 'decided') && participant && <>
      <div className="review-discussion">
        <div><h4>Revealed votes</h4>{review.votes?.length > 0
          ? <ul aria-label="Revealed committee votes">{review.votes.map((vote) => <li key={vote.name}>
            <strong>{vote.name}</strong><Pill>{REVIEW_POSITIONS[vote.position]}</Pill><p>{vote.comment}</p>
          </li>)}</ul> : <p>No votes were submitted.</p>}</div>
        <div><h4>Discussion comments</h4>{review.comments?.length > 0
          ? <ul aria-label="Committee discussion comments">{review.comments.map((note) => <li key={note.id}>
            <strong>{note.author}</strong><small>{timestamp(note.postedAt)}</small><p>{note.comment}</p>
          </li>)}</ul> : <p>No discussion comments yet.</p>}</div>
      </div>
      {discussion && <DiscussionComment busy={busy} submit={submit} />}
      {discussion && chair && <DecisionForm busy={busy} submit={submit} />}
    </>}
    {message && <p className={message.error ? 'neg' : ''} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
  </section>;
}
