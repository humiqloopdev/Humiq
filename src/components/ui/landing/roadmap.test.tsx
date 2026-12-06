import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Roadmap, RIDER_PAD } from './roadmap';
import { CANDIDATE_STEPS, EMPLOYER_STEPS } from './flow-showcase';

// jsdom has no layout and no SVG path geometry, so give it a straight vertical road: START at y=50, step i at 250 + 300 i, FINISH below.
const stopsY = (i: number) => 250 + 300 * i;
const FINISH_Y = 250 + 300 * 7 + 100;
const realRect = Element.prototype.getBoundingClientRect;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const label = this.getAttribute('aria-label') ?? '';
    const text = this.textContent ?? '';
    const box = (y: number, w = 60, h = 60) => ({ top: y - h / 2, bottom: y + h / 2, left: 370, right: 370 + w, width: w, height: h, x: 370, y: y - h / 2, toJSON: () => ({}) }) as DOMRect;
    if (this.getAttribute('data-testid') === 'roadmap') return { top: 0, bottom: FINISH_Y + 60, left: 0, right: 800, width: 800, height: FINISH_Y + 60, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    const m = label.match(/^Step (\d+):/);
    if (m) return box(stopsY(Number(m[1]) - 1));
    if (this.tagName === 'SPAN' && text === 'START') return box(50);
    if (this.tagName === 'SPAN' && text === 'FINISH') return box(FINISH_Y);
    return realRect.call(this);
  };
  (SVGElement.prototype as any).getTotalLength = () => FINISH_Y - 50;
  (SVGElement.prototype as any).getPointAtLength = (l: number) => ({ x: 400, y: 50 + l });
});
afterEach(() => { Element.prototype.getBoundingClientRect = realRect; vi.useRealTimers(); delete (SVGElement.prototype as any).getTotalLength; delete (SVGElement.prototype as any).getPointAtLength; });

const riderY = () => Number((screen.getByTestId('roadmap-rider').getAttribute('transform') ?? '').match(/translate\(([-\d.]+) ([-\d.]+)\)/)![2]);
const passed = () => screen.getAllByRole('button', { name: /^Step \d/ }).filter((b) => b.getAttribute('data-passed') === 'true').length;
const settle = () => act(() => { vi.advanceTimersByTime(2500); });
// jsdom has no PointerEvent, so send a mouse event under the pointer event's name; the page reads only clientY and pointerType.
const pointer = (type: string, y: number, pointerType = 'mouse') => {
  const ev = new MouseEvent(type, { clientY: y, bubbles: true });
  Object.defineProperty(ev, 'pointerType', { value: pointerType });
  fireEvent(screen.getByTestId('roadmap'), ev);
};
const move = (y: number) => pointer('pointermove', y);

describe('Roadmap icon', () => {
  it('rests at START before anyone moves, then the road starts with no step passed', () => {
    Object.defineProperty(window, 'innerHeight', { value: 0, configurable: true });
    render(<Roadmap stops={EMPLOYER_STEPS} start="a" finish="b" />);
    settle();
    expect(riderY()).toBe(50 + RIDER_PAD); // just below the START flag, not on top of it
    expect(passed()).toBe(0);
  });

  it('follows the cursor down the road, passing each step on the way', () => {
    render(<Roadmap stops={EMPLOYER_STEPS} start="a" finish="b" />);
    move(1000); settle();
    expect(riderY()).toBeGreaterThan(900);
    expect(riderY()).toBeLessThan(1100);
    expect(passed()).toBe(3); // stops at 250, 550, 850
    move(FINISH_Y + 40); settle();
    expect(riderY()).toBe(FINISH_Y - RIDER_PAD); // just above the FINISH flag
    expect(passed()).toBe(EMPLOYER_STEPS.length);
  });

  it('follows the cursor back up, and ignores touch pointers', () => {
    render(<Roadmap stops={EMPLOYER_STEPS} start="a" finish="b" />);
    move(FINISH_Y); settle();
    move(60); settle();
    expect(riderY()).toBeLessThan(160);
    expect(passed()).toBe(0);
    pointer('pointermove', 1500, 'touch'); settle();
    expect(riderY()).toBeLessThan(160);
  });

  it('glides instead of jumping, so the motion is visible', () => {
    render(<Roadmap stops={EMPLOYER_STEPS} start="a" finish="b" />);
    move(1500);
    act(() => { vi.advanceTimersByTime(40); });
    const early = riderY();
    expect(early).toBeGreaterThan(50);
    expect(early).toBeLessThan(1500);
    settle();
    expect(riderY()).toBeGreaterThan(early);
  });

  it('goes back to following the scroll position when the cursor leaves', () => {
    Object.defineProperty(window, 'innerHeight', { value: 600, configurable: true }); // the middle of the screen is y = 300
    render(<Roadmap stops={EMPLOYER_STEPS} start="a" finish="b" />);
    move(1800); settle();
    expect(riderY()).toBeGreaterThan(1700);
    pointer('pointerout', 0); settle();
    expect(riderY()).toBeGreaterThan(250);
    expect(riderY()).toBeLessThan(350);
  });

  it('starts again from START when the journey changes', () => {
    const { rerender } = render(<Roadmap stops={EMPLOYER_STEPS} start="a" finish="b" />);
    move(FINISH_Y); settle();
    expect(passed()).toBeGreaterThan(0);
    rerender(<Roadmap stops={CANDIDATE_STEPS} start="c" finish="d" />);
    expect(passed()).toBe(0);
    expect(screen.getAllByRole('button', { name: /^Step \d/ })).toHaveLength(CANDIDATE_STEPS.length);
  });

  it('uses the same person icon for both journeys', () => {
    const { container, rerender } = render(<Roadmap stops={EMPLOYER_STEPS} start="a" finish="b" />);
    const glyph = () => screen.getByTestId('roadmap-rider').querySelector('path')!.getAttribute('d');
    const first = glyph();
    rerender(<Roadmap stops={CANDIDATE_STEPS} start="c" finish="d" />);
    expect(glyph()).toBe(first);
    expect(container.querySelectorAll('[data-testid="roadmap-rider"]')).toHaveLength(1);
  });
});
