import type { KeyboardEvent, MouseEvent } from 'react';

// Keyboard and assistive clicks must also stop an in-flight pointer transition.
export function setD1TabMotion(event: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>) {
  event.currentTarget.dataset.motion = event.type === 'click' && event.detail > 0 ? 'pointer' : 'instant';
}
