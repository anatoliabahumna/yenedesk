const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { handleDbError } = require('../lib/sqlite-errors');

function mockRes() {
  let statusCode;
  let body;
  const res = {
    status: (code) => {
      statusCode = code;
      return res;
    },
    json: (data) => {
      body = data;
    },
  };
  return { res, getStatus: () => statusCode, getBody: () => body };
}

describe('handleDbError', () => {
  it('returns 409 for UNIQUE constraint errors', () => {
    const { res, getStatus } = mockRes();
    handleDbError(res, { message: 'UNIQUE constraint failed: message_ingestions.provider, message_ingestions.provider_chat_id, message_ingestions.provider_message_id' });
    assert.equal(getStatus(), 409);
  });

  it('returns 409 for SQLITE_CONSTRAINT_UNIQUE code', () => {
    const { res, getStatus } = mockRes();
    handleDbError(res, { code: 'SQLITE_CONSTRAINT_UNIQUE', message: 'error' });
    assert.equal(getStatus(), 409);
  });

  it('returns 422 for FOREIGN KEY constraint errors', () => {
    const { res, getStatus } = mockRes();
    handleDbError(res, { message: 'FOREIGN KEY constraint failed' });
    assert.equal(getStatus(), 422);
  });

  it('returns 422 for CHECK constraint errors', () => {
    const { res, getStatus } = mockRes();
    handleDbError(res, { code: 'SQLITE_CONSTRAINT_CHECK', message: 'error' });
    assert.equal(getStatus(), 422);
  });

  it('returns 500 for unknown errors', () => {
    const { res, getStatus } = mockRes();
    handleDbError(res, { message: 'Something went wrong' });
    assert.equal(getStatus(), 500);
  });
});
