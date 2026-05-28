const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const backendRoot = path.resolve(__dirname, '..');

function clearBackendModules() {
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(backendRoot) && !key.includes(`${path.sep}tests${path.sep}`)) {
      delete require.cache[key];
    }
  }
}

function installMock(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  require.cache[resolved] = {
    id: resolved,
    filename: resolved,
    loaded: true,
    exports,
  };
}

test('cloud Telegram message from unknown chat does not run AI or mutate data', async () => {
  clearBackendModules();
  let ranAgent = false;
  let mutated = false;

  installMock('../lib/cloud-secrets', {
    deleteSecret: async () => {},
    getAIConfig: async () => {
      ranAgent = true;
      return null;
    },
    getAIStatus: async () => ({}),
    getTelegramBindingOwnerByChatId: async () => null,
    getTelegramSecret: async () => null,
    getTelegramStatus: async () => ({}),
    saveAISecret: async () => ({}),
    saveTelegramSecret: async () => ({}),
  });
  installMock('../lib/ai/agent', {
    runAgent: async () => {
      ranAgent = true;
      throw new Error('runAgent should not be called for unknown chat');
    },
  });
  installMock('../lib/cloud-workspace', {
    appendMessage: async () => { mutated = true; },
    applyIngestion: async () => { mutated = true; },
    assertOwnedFinanceCategory: async () => {},
    assertOwnedFinanceImportBatch: async () => {},
    assertOwnedMealRecipe: async () => {},
    createConversation: async () => ({}),
    createNote: async () => { mutated = true; },
    createProfileIfMissing: async () => {},
    createTask: async () => { mutated = true; },
    deleteConversation: async () => {},
    deleteNote: async () => {},
    deleteNoteTag: async () => {},
    deleteTask: async () => {},
    getConversation: async () => null,
    getIngestion: async () => null,
    getOrCreateConversation: async () => {
      mutated = true;
      return {};
    },
    getOrCreateTodayJournal: async () => ({}),
    getSettings: async () => ({ values: {} }),
    getTelegramCallbackIngestion: async () => null,
    isExpiredIngestion: () => false,
    listConversations: async () => [],
    listIngestions: async () => [],
    listMessages: async () => [],
    listNoteTags: async () => [],
    listNotes: async () => [],
    listTasks: async () => [],
    makeAgentWorkspace: () => ({}),
    makeAIObserver: () => ({}),
    markIngestionStatus: async () => null,
    ownerIdFromRequest: () => 'owner-a',
    renameConversation: async () => ({}),
    renameNoteTag: async () => ({}),
    reorderTasks: async () => {},
    replaceDraftActions: async () => ({}),
    saveSettings: async () => ({}),
    searchNotes: async () => [],
    selectNote: async () => null,
    selectTask: async () => null,
    setPreviewMessageId: async () => {},
    setTaskComplete: async () => null,
    toggleTask: async () => null,
    updateNote: async () => null,
    updateTask: async () => null,
  });

  const router = require('../routes/cloud');
  try {
    const result = await router._test.handleTelegramMessage({
      message_id: 123,
      text: 'save this',
      from: { id: 456 },
      chat: { id: 789 },
    });

    assert.deepEqual(result, { ignored: true, reason: 'unbound' });
    assert.equal(ranAgent, false);
    assert.equal(mutated, false);
  } finally {
    clearBackendModules();
  }
});
