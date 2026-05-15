const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createWorkoutSchema, updateWorkoutSchema } = require('../validators/fitness');

describe('createWorkoutSchema', () => {
  it('accepts a valid workout with all fields', () => {
    const result = createWorkoutSchema.parse({
      body: {
        date: '2025-03-15',
        type: 'Running',
        duration_minutes: 45,
        calories_burned: 300,
        steps: 5000,
        note: 'Morning run',
      },
    });
    assert.equal(result.body.date, '2025-03-15');
    assert.equal(result.body.type, 'Running');
    assert.equal(result.body.duration_minutes, 45);
  });

  it('applies defaults for optional fields', () => {
    const result = createWorkoutSchema.parse({
      body: { date: '2025-03-15' },
    });
    assert.equal(result.body.type, 'General');
    assert.equal(result.body.duration_minutes, 0);
    assert.equal(result.body.calories_burned, 0);
    assert.equal(result.body.steps, 0);
    assert.equal(result.body.note, '');
  });

  it('rejects invalid date format', () => {
    assert.throws(() => {
      createWorkoutSchema.parse({
        body: { date: '2025/03/15' },
      });
    });
  });

  it('rejects negative duration', () => {
    assert.throws(() => {
      createWorkoutSchema.parse({
        body: { date: '2025-03-15', duration_minutes: -10 },
      });
    });
  });

  it('rejects non-integer steps', () => {
    assert.throws(() => {
      createWorkoutSchema.parse({
        body: { date: '2025-03-15', steps: 1.5 },
      });
    });
  });
});

describe('updateWorkoutSchema', () => {
  it('accepts partial updates', () => {
    const result = updateWorkoutSchema.parse({
      params: { id: '1' },
      body: { type: 'Cycling' },
    });
    assert.equal(result.body.type, 'Cycling');
  });

  it('rejects empty body', () => {
    assert.throws(() => {
      updateWorkoutSchema.parse({
        params: { id: '1' },
        body: {},
      });
    });
  });

  it('rejects non-numeric ID', () => {
    assert.throws(() => {
      updateWorkoutSchema.parse({
        params: { id: 'abc' },
        body: { note: 'test' },
      });
    });
  });
});
