import { Children, isValidElement, type ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import PassReplay from './PassReplay';
import { ReplayControls } from './ReplayControls';
import { drawPassAtTime, passFrameAt, type PassTrack, type Point } from './pass-scene';

const hooks = vi.hoisted(() => ({ index: 0, slots: [] as unknown[], effects: [] as (() => void)[] }));
vi.mock('react', async original => ({
  ...await original<typeof import('react')>(),
  useMemo: (read: () => unknown) => read(),
  useEffectEvent: (callback: unknown) => callback,
  useEffect: () => {},
  useLayoutEffect: (run: () => void) => hooks.effects.push(run),
  useRef: (current: unknown) => hooks.slots[hooks.index++] ??= { current },
  useState: (initial: unknown) => {
    const index = hooks.index++;
    if (!(index in hooks.slots)) hooks.slots[index] = typeof initial === 'function' ? initial() : initial;
    return [hooks.slots[index], (next: unknown) => { hooks.slots[index] = next; }];
  },
}));
vi.mock('./pass-scene', async original => ({ ...await original<typeof import('./pass-scene')>(), drawPassAtTime: vi.fn() }));

afterEach(() => { vi.unstubAllGlobals(); });

it('pauses and resumes on the scrubber sample even when the display clock is in a pose gap', () => {
  const track: PassTrack = {
    times: [1, 1.05], audit: 0, trial: true, gate: null, ball: [],
    pose: [1, 1.05].map((t, segment) => ({
      t, segment, planted: [], joints: Array.from({ length: 17 }, (): Point => [0, 0, 1]),
    })),
  };
  let tick: FrameRequestCallback;
  vi.stubGlobal('performance', { now: () => 0 });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { tick = callback; });
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
  vi.stubGlobal('document', { hidden: false, addEventListener: vi.fn() });
  function render() {
    hooks.index = 0;
    const tree = PassReplay({ track, rep: { title: '', side: '', time: '', metrics: {}, track }, metrics: () => null });
    let controls!: React.ComponentProps<typeof ReplayControls>;
    function mount(node: ReactNode) {
      if (!isValidElement<{ children?: ReactNode }>(node)) return;
      if (node.type === 'canvas') (node.props as { ref: { current: unknown } }).ref.current = {};
      if (node.type === ReplayControls) controls = node.props as typeof controls;
      Children.forEach(node.props.children, mount);
    }
    mount(tree);
    hooks.effects.splice(0).forEach(run => run());
    return controls;
  }
  const lastPaint = () => vi.mocked(drawPassAtTime).mock.calls.at(-1)![2];
  const playing = render();
  tick!(50); // Half speed, 25 ms between disconnected segments.
  expect(passFrameAt(track, lastPaint()).joints).toBeNull();
  playing.onToggle();
  const paused = render();
  expect(lastPaint()).toBe(track.times[paused.frame!]);
  expect(passFrameAt(track, lastPaint()).joints).not.toBeNull();
  paused.onToggle();
  render();
  tick!(10);
  expect(lastPaint()).toBeCloseTo(1.005);
});
