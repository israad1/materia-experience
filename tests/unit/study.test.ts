import { describe, expect, it } from 'vitest';
import { QUIZ, STUDY } from '../../src/study/content';
import { parseProgress } from '../../src/study/panel';

describe('study progress parsing', () => {
  it('starts empty for missing or broken data', () => {
    expect(parseProgress(null)).toEqual({ open: false, predictions: {}, quizBest: null });
    expect(parseProgress('{not json')).toEqual({ open: false, predictions: {}, quizBest: null });
  });
  it('keeps only valid predictions and scores', () => {
    const p = parseProgress(JSON.stringify({ open: true, predictions: { genesis: 1, liquid: 99, nowhere: 0, crystallization: '2' }, quizBest: 5 }));
    expect(p).toEqual({ open: true, predictions: { genesis: 1 }, quizBest: 5 });
    expect(parseProgress(JSON.stringify({ quizBest: QUIZ.length + 1 })).quizBest).toBeNull();
  });
});

describe('study content', () => {
  it('every prediction and quiz answer points at a real option', () => {
    for (const c of Object.values(STUDY)) expect(c.predict.options[c.predict.answer]).toBeTruthy();
    for (const q of QUIZ) expect(q.options[q.answer]).toBeTruthy();
  });
  it('covers all six chapters, each with at least one tool', () => {
    expect(Object.keys(STUDY)).toHaveLength(6);
    for (const c of Object.values(STUDY)) expect(c.tools.length).toBeGreaterThan(0);
  });
});
