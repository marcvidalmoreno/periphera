import { describe, expect, it } from 'vitest';
import { initials, truncate } from '../src/utils/strings';

describe('string utils', () => {
  it('takes initials', () => expect(initials('Ada Example')).toBe('AE'));
  it('truncates with an ellipsis', () => expect(truncate('Periphera', 5)).toBe('Peri…'));
});
