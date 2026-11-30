import { ConversationState } from './types';

export interface StateTransitionResult {
  allowed: boolean;
  previousState: ConversationState;
  nextState: ConversationState;
  reason?: string;
}

/**
 * Predictable conversational workflow transitions preventing duplicate recordings,
 * duplicate submissions, and invalid workflow jumps.
 */
export const ALLOWED_TRANSITIONS: Record<ConversationState, ConversationState[]> = {
  [ConversationState.IDLE]: [
    ConversationState.REQUESTING_PERMISSION,
    ConversationState.LISTENING,
    ConversationState.PROCESSING,
    ConversationState.BRIEFING,
    ConversationState.VERIFICATION_IN_PROGRESS,
    ConversationState.ERROR,
  ],
  [ConversationState.REQUESTING_PERMISSION]: [
    ConversationState.LISTENING,
    ConversationState.IDLE,
    ConversationState.ERROR,
  ],
  [ConversationState.LISTENING]: [
    ConversationState.PROCESSING,
    ConversationState.IDLE,
    ConversationState.CLARIFICATION_REQUIRED,
    ConversationState.AWAITING_CONFIRMATION,
    ConversationState.VERIFICATION_IN_PROGRESS,
    ConversationState.ERROR,
  ],
  [ConversationState.PROCESSING]: [
    ConversationState.CLARIFICATION_REQUIRED,
    ConversationState.AWAITING_CONFIRMATION,
    ConversationState.CONFIRMED,
    ConversationState.SAVED,
    ConversationState.BRIEFING,
    ConversationState.VERIFICATION_IN_PROGRESS,
    ConversationState.ACKNOWLEDGED,
    ConversationState.SUPERVISOR_REVIEW_REQUIRED,
    ConversationState.IDLE,
    ConversationState.ERROR,
  ],
  [ConversationState.CLARIFICATION_REQUIRED]: [
    ConversationState.REQUESTING_PERMISSION,
    ConversationState.LISTENING,
    ConversationState.PROCESSING,
    ConversationState.AWAITING_CONFIRMATION,
    ConversationState.IDLE,
    ConversationState.ERROR,
  ],
  [ConversationState.AWAITING_CONFIRMATION]: [
    ConversationState.REQUESTING_PERMISSION,
    ConversationState.LISTENING,
    ConversationState.PROCESSING,
    ConversationState.CLARIFICATION_REQUIRED,
    ConversationState.CONFIRMED,
    ConversationState.IDLE,
    ConversationState.ERROR,
  ],
  [ConversationState.CONFIRMED]: [
    ConversationState.REQUESTING_PERMISSION,
    ConversationState.LISTENING,
    ConversationState.PROCESSING,
    ConversationState.SAVED,
    ConversationState.IDLE,
    ConversationState.ERROR,
  ],
  [ConversationState.SAVED]: [
    ConversationState.IDLE,
    ConversationState.REQUESTING_PERMISSION,
    ConversationState.LISTENING,
    ConversationState.BRIEFING,
  ],
  [ConversationState.BRIEFING]: [
    ConversationState.REQUESTING_PERMISSION,
    ConversationState.LISTENING,
    ConversationState.PROCESSING,
    ConversationState.VERIFICATION_IN_PROGRESS,
    ConversationState.IDLE,
    ConversationState.ERROR,
  ],
  [ConversationState.VERIFICATION_IN_PROGRESS]: [
    ConversationState.REQUESTING_PERMISSION,
    ConversationState.LISTENING,
    ConversationState.PROCESSING,
    ConversationState.ACKNOWLEDGED,
    ConversationState.SUPERVISOR_REVIEW_REQUIRED,
    ConversationState.BRIEFING,
    ConversationState.IDLE,
    ConversationState.ERROR,
  ],
  [ConversationState.ACKNOWLEDGED]: [
    ConversationState.IDLE,
    ConversationState.BRIEFING,
    ConversationState.VERIFICATION_IN_PROGRESS,
  ],
  [ConversationState.SUPERVISOR_REVIEW_REQUIRED]: [
    ConversationState.IDLE,
    ConversationState.BRIEFING,
    ConversationState.VERIFICATION_IN_PROGRESS,
    ConversationState.ACKNOWLEDGED,
  ],
  [ConversationState.ERROR]: [
    ConversationState.IDLE,
    ConversationState.REQUESTING_PERMISSION,
    ConversationState.LISTENING,
    ConversationState.PROCESSING,
    ConversationState.CLARIFICATION_REQUIRED,
    ConversationState.AWAITING_CONFIRMATION,
    ConversationState.BRIEFING,
    ConversationState.VERIFICATION_IN_PROGRESS,
  ],
};

export function transitionConversationState(
  current: ConversationState,
  target: ConversationState
): StateTransitionResult {
  if (current === target) {
    return {
      allowed: true,
      previousState: current,
      nextState: target,
    };
  }

  const allowedTargets = ALLOWED_TRANSITIONS[current] ?? [];
  if (allowedTargets.includes(target)) {
    return {
      allowed: true,
      previousState: current,
      nextState: target,
    };
  }

  return {
    allowed: false,
    previousState: current,
    nextState: current,
    reason: `Transition from ${current} to ${target} is not permitted in the current workflow step.`,
  };
}

export function canStartRecording(state: ConversationState, isSpeaking: boolean): { allowed: boolean; reason?: string } {
  if (isSpeaking) {
    return {
      allowed: false,
      reason: 'Speech playback is active. Stop playback before recording so the microphone does not capture system audio.',
    };
  }
  if (state === ConversationState.LISTENING || state === ConversationState.REQUESTING_PERMISSION) {
    return {
      allowed: false,
      reason: 'A recording session is already active.',
    };
  }
  if (state === ConversationState.PROCESSING) {
    return {
      allowed: false,
      reason: 'Current speech input is still being processed.',
    };
  }
  return { allowed: true };
}
