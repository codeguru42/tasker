import { describe, expect, it } from 'vitest';
import { promptFileProblems } from '../../helpers/prompt-templates.js';

describe('review', () => {
  it('is a valid prompt file that fills with no problem', () => {
    expect(
      promptFileProblems('review', {
  EARLIER_REVIEWS: "sample",
  BASE_REVISION: "a".repeat(40),
  TIP_REVISION: "b".repeat(40),
      }),
    ).toEqual([]);
  });
});
