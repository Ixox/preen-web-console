/**
 * Step-list state shared by the flash dialogs.
 */

export type StepStatus = 'pending' | 'active' | 'done' | 'error';

/** `errorIndex` wins over the phase when a step failed, as both dialogs did. */
export function stepStatus(index: number, phaseIndex: number, errorIndex: number): StepStatus {
  if (errorIndex >= 0) {
    if (index === errorIndex) return 'error';
    if (index < errorIndex) return 'done';
    return 'pending';
  }
  if (index < phaseIndex) return 'done';
  if (index === phaseIndex) return 'active';
  return 'pending';
}

export function stepIcon(status: StepStatus, index: number): string {
  if (status === 'done') return '✓';
  if (status === 'error') return '✕';
  if (status === 'active') return '…';
  return String(index + 1);
}

export function formatSpeed(bytesPerSec: number): string {
  return `${(bytesPerSec / 1024).toFixed(1)} KB/s`;
}

