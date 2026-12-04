// The starting state of the GCC investment review. Kept apart from the review screen so the app shell can
// create it without loading the Portfolio Lab code.
import { exampleInvestment } from '../engine/index.js';

export const newMinute = { decision: 'hold', rationale: '', conditions: '', followUp: '', challenger: '' };
export const initialInvestmentReview = () => ({ input: exampleInvestment(), ballots: [], revealed: false, revisions: {}, minute: newMinute });
