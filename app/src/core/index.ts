import type { CoreApi } from '../contracts';
import { budgetOf, legalDuration } from './budget';
import {
  canRecord, chronological, daySummary, isSealTime, shouldAutoSeal, timelineOf, transition,
} from './day';
import { nudgeAfterClip, nudgeIdle } from './nudges';
import { dayBounds, dayKeyOf, tintOf } from './time';

export {
  budgetOf, canRecord, chronological, dayBounds, dayKeyOf, daySummary, isSealTime, legalDuration,
  nudgeAfterClip, nudgeIdle, shouldAutoSeal, timelineOf, tintOf, transition,
};

// Compile-time check that the exports match the contract.
({
  budgetOf, canRecord, chronological, dayBounds, dayKeyOf, daySummary, isSealTime, legalDuration,
  nudgeAfterClip, nudgeIdle, shouldAutoSeal, timelineOf, tintOf, transition,
}) satisfies CoreApi;
