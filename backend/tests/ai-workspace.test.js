const test = require('node:test');
const assert = require('node:assert/strict');

const {
  answerWorkspaceQueryWithFireworks,
  normalizeParsedItems,
  normalizeToolPayload,
  parseToolResponse,
  parseMessageWithFireworks,
  workoutPayloadSchema,
  expensePayloadSchema,
  mealPayloadSchema,
  taskPayloadSchema,
  queryPayloadSchema,
  buildSystemPrompt,
} = require('../lib/integrations/ai-workspace');
const { getToolDefinitions } = require('../lib/ai/tools/registry');
const parsePrompt = require('../lib/ai/prompts/parse');
const answerPrompt = require('../lib/ai/prompts/answer');

test('tool registry parse purpose includes parse tools and excludes answer_query', () => {
  const names = getToolDefinitions({ purpose: 'parse' })
    .map((tool) => tool.function.name)
    .sort();

  assert.equal(names.length, 15);
  assert.deepEqual(names, [
    'capture_items',
    'create_note',
    'create_task',
    'delete_finance_transaction',
    'delete_meal',
    'delete_task',
    'edit_finance_transaction',
    'edit_task',
    'edit_workout',
    'log_expense',
    'log_meal',
    'log_workout',
    'query_data',
    'search_notes_semantic',
    'set_budget',
  ]);
  assert.equal(names.includes('answer_query'), false);
});

test('capture_items JSON schema allows fields normalized by capture payload handling', () => {
  const captureTool = getToolDefinitions({ purpose: 'parse' })
    .find((tool) => tool.function.name === 'capture_items');
  const variants = captureTool.function.parameters.properties.items.items.oneOf;
  const note = variants.find((variant) => variant.properties.kind.enum.includes('note'));
  const journal = variants.find((variant) => variant.properties.kind.enum.includes('journal'));
  const reminder = variants.find((variant) => variant.properties.kind.enum.includes('reminder'));

  assert.ok(note.properties.tags);
  assert.ok(journal.properties.tags);
  assert.ok(reminder.properties.recurrence_rule);
  assert.ok(reminder.properties.subtasks);
});

// ---------------------------------------------------------------------------
// Existing tests: normalizeParsedItems
// ---------------------------------------------------------------------------

test('normalizes a note payload', () => {
  const items = normalizeParsedItems({
    items: [
      {
        kind: 'note',
        title: 'Trip plan',
        content: 'Book the hotel and compare train times.',
      },
    ],
  });

  assert.deepEqual(items, [
    {
      kind: 'note',
      title: 'Trip plan',
      content: 'Book the hotel and compare train times.',
    },
  ]);
});

test('normalizes a journal payload', () => {
  const items = normalizeParsedItems({
    items: [
      {
        kind: 'journal',
        title: 'Morning reflection',
        content: 'I felt calmer after the walk and want to protect that routine.',
      },
    ],
  });

  assert.equal(items[0].kind, 'journal');
  assert.equal(items[0].title, 'Morning reflection');
});

test('normalizes mixed note, journal, and reminder payloads', () => {
  const items = normalizeParsedItems({
    items: [
      {
        kind: 'note',
        title: 'Meeting notes',
        content: 'Need a cleaner export format for invoices.',
      },
      {
        kind: 'journal',
        title: 'End of day',
        content: 'I am proud that I finished the dashboard cleanup.',
      },
      {
        kind: 'reminder',
        content: 'Send the client recap',
        due_date: '2026-04-01T09:30:00.000Z',
      },
    ],
  });

  assert.equal(items.length, 3);
  assert.equal(items[2].kind, 'reminder');
  assert.equal(items[2].due_date, '2026-04-01T09:30:00.000Z');
});

test('normalizes reminders without a date to null', () => {
  const items = normalizeParsedItems({
    items: [
      {
        kind: 'reminder',
        content: 'Follow up on the quote',
        due_date: null,
      },
    ],
  });

  assert.deepEqual(items, [
    {
      kind: 'reminder',
      content: 'Follow up on the quote',
      due_date: null,
    },
  ]);
});

test('returns an empty list for non-actionable payloads', () => {
  const items = normalizeParsedItems({
    items: [],
  });

  assert.deepEqual(items, []);
});

test('normalizes finance income capture_items without turning them into expenses', () => {
  const items = normalizeParsedItems({
    items: [
      {
        kind: 'finance',
        amount: 500,
        transactionType: 'income',
        category: 'Salary',
        note: 'monthly salary received',
        occurredAt: '2026-05-18T00:30:00+03:00',
      },
    ],
  });

  assert.equal(items.length, 1);
  assert.equal(items[0].kind, 'expense');
  assert.equal(items[0].category_kind, 'income');
  assert.equal(items[0].date, '2026-05-18');
});

test('normalizes finance datetime dates without UTC day shifts', () => {
  const items = normalizeParsedItems({
    items: [
      {
        kind: 'finance',
        amount: 12,
        category: 'Food',
        occurredAt: '2026-05-18T00:30:00+03:00',
      },
    ],
  });

  assert.equal(items[0].date, '2026-05-18');
});

// ---------------------------------------------------------------------------
// Zod schema validation tests
// ---------------------------------------------------------------------------

test('workoutPayloadSchema validates a full workout', () => {
  const result = workoutPayloadSchema.safeParse({
    date: '2026-03-30',
    type: 'Running',
    duration_minutes: 30,
    calories_burned: 350,
    steps: 5000,
    note: 'Morning run',
  });

  assert.equal(result.success, true);
  assert.equal(result.data.type, 'Running');
  assert.equal(result.data.duration_minutes, 30);
});

test('workoutPayloadSchema applies defaults', () => {
  const result = workoutPayloadSchema.safeParse({
    date: '2026-03-30',
    type: 'Gym',
  });

  assert.equal(result.success, true);
  assert.equal(result.data.duration_minutes, 0);
  assert.equal(result.data.calories_burned, 0);
  assert.equal(result.data.steps, 0);
  assert.equal(result.data.note, '');
});

test('workoutPayloadSchema rejects invalid type', () => {
  const result = workoutPayloadSchema.safeParse({
    date: '2026-03-30',
    type: 'Swimming',
  });

  assert.equal(result.success, false);
});

test('expensePayloadSchema validates an expense', () => {
  const result = expensePayloadSchema.safeParse({
    amount: 45.50,
    date: '2026-03-30',
    category_name: 'Food',
    category_kind: 'expense',
    note: 'Groceries',
  });

  assert.equal(result.success, true);
  assert.equal(result.data.amount, 45.50);
  assert.equal(result.data.category_kind, 'expense');
});

test('expensePayloadSchema rejects zero amount', () => {
  const result = expensePayloadSchema.safeParse({
    amount: 0,
    date: '2026-03-30',
    category_name: 'Food',
    category_kind: 'expense',
  });

  assert.equal(result.success, false);
});

test('expensePayloadSchema defaults to expense kind', () => {
  const result = expensePayloadSchema.safeParse({
    amount: 100,
    date: '2026-03-30',
    category_name: 'Salary',
  });

  assert.equal(result.success, true);
  assert.equal(result.data.category_kind, 'expense');
});

test('mealPayloadSchema validates a meal', () => {
  const result = mealPayloadSchema.safeParse({
    date: '2026-03-30',
    type: 'lunch',
    note: 'Chicken salad',
  });

  assert.equal(result.success, true);
  assert.equal(result.data.type, 'lunch');
});

test('mealPayloadSchema defaults type to dinner', () => {
  const result = mealPayloadSchema.safeParse({
    date: '2026-03-30',
  });

  assert.equal(result.success, true);
  assert.equal(result.data.type, 'dinner');
});

test('taskPayloadSchema validates a task', () => {
  const result = taskPayloadSchema.safeParse({
    content: 'Deploy the new feature',
    type: 'focus',
    due_date: '2026-04-01',
  });

  assert.equal(result.success, true);
  assert.equal(result.data.type, 'focus');
});

test('taskPayloadSchema defaults type to general', () => {
  const result = taskPayloadSchema.safeParse({
    content: 'Buy groceries',
  });

  assert.equal(result.success, true);
  assert.equal(result.data.type, 'general');
});

test('queryPayloadSchema validates a query', () => {
  const result = queryPayloadSchema.safeParse({
    module: 'finance',
    period: 'this_month',
    filter: 'Food',
  });

  assert.equal(result.success, true);
  assert.equal(result.data.module, 'finance');
  assert.equal(result.data.period, 'this_month');
});

test('queryPayloadSchema defaults period to this_week', () => {
  const result = queryPayloadSchema.safeParse({
    module: 'fitness',
  });

  assert.equal(result.success, true);
  assert.equal(result.data.period, 'this_week');
});

test('queryPayloadSchema rejects unknown module', () => {
  const result = queryPayloadSchema.safeParse({
    module: 'unknown_module',
  });

  assert.equal(result.success, false);
});

// ---------------------------------------------------------------------------
// normalizeToolPayload tests
// ---------------------------------------------------------------------------

test('normalizeToolPayload handles capture_items', () => {
  const result = normalizeToolPayload('capture_items', {
    items: [
      { kind: 'note', title: 'Test', content: 'Note content' },
    ],
  });

  assert.equal(result.tool, 'capture_items');
  assert.equal(result.isQuery, false);
  assert.equal(result.payload.length, 1);
  assert.equal(result.payload[0].kind, 'note');
});

test('normalizeToolPayload handles log_workout', () => {
  const result = normalizeToolPayload('log_workout', {
    date: '2026-03-30',
    type: 'Running',
    duration_minutes: 25,
    calories_burned: 300,
    steps: 4000,
    note: '',
  });

  assert.equal(result.tool, 'log_workout');
  assert.equal(result.isQuery, false);
  assert.equal(result.payload.date, '2026-03-30');
  assert.equal(result.payload.type, 'Running');
});

test('normalizeToolPayload handles log_expense', () => {
  const result = normalizeToolPayload('log_expense', {
    amount: 50,
    date: '2026-03-30',
    category_name: 'Transport',
    category_kind: 'expense',
  });

  assert.equal(result.tool, 'log_expense');
  assert.equal(result.isQuery, false);
  assert.equal(result.payload.amount, 50);
});

test('normalizeToolPayload handles log_meal', () => {
  const result = normalizeToolPayload('log_meal', {
    date: '2026-03-30',
    type: 'breakfast',
    note: 'Oatmeal with fruit',
  });

  assert.equal(result.tool, 'log_meal');
  assert.equal(result.payload.note, 'Oatmeal with fruit');
});

test('normalizeToolPayload handles create_task', () => {
  const result = normalizeToolPayload('create_task', {
    content: 'Ship the update',
    type: 'focus',
  });

  assert.equal(result.tool, 'create_task');
  assert.equal(result.payload.type, 'focus');
});

test('normalizeToolPayload handles edit and delete tools', () => {
  const editResult = normalizeToolPayload('edit_task', {
    match: { content_contains: 'report', recent_within_days: 14 },
    content: 'Send the final report',
  });
  const deleteResult = normalizeToolPayload('delete_finance_transaction', {
    match: { date: '2026-05-14', content_contains: 'lunch' },
  });

  assert.equal(editResult.tool, 'edit_task');
  assert.equal(editResult.payload.match.content_contains, 'report');
  assert.equal(editResult.payload.content, 'Send the final report');
  assert.equal(deleteResult.tool, 'delete_finance_transaction');
  assert.equal(deleteResult.payload.match.date, '2026-05-14');
});

test('normalizeToolPayload handles query_data and sets isQuery true', () => {
  const result = normalizeToolPayload('query_data', {
    module: 'finance',
    period: 'tomorrow',
  });

  assert.equal(result.tool, 'query_data');
  assert.equal(result.isQuery, true);
  assert.equal(result.payload.module, 'finance');
  assert.equal(result.payload.period, 'tomorrow');
});

test('normalizeToolPayload defaults task and note queries to all when period is omitted', () => {
  const taskResult = normalizeToolPayload('query_data', {
    module: 'tasks',
  });
  const noteResult = normalizeToolPayload('query_data', {
    module: 'notes',
  });

  assert.equal(taskResult.payload.period, 'all');
  assert.equal(noteResult.payload.period, 'all');
});

test('normalizeToolPayload returns null for unknown tools', () => {
  const result = normalizeToolPayload('unknown_tool', { foo: 'bar' });
  assert.equal(result, null);
});

test('normalizeToolPayload returns null for invalid payload', () => {
  const result = normalizeToolPayload('log_expense', { amount: -5, date: '' });
  assert.equal(result, null);
});

// ---------------------------------------------------------------------------
// parseToolResponse tests
// ---------------------------------------------------------------------------

test('parseToolResponse extracts a tool call', () => {
  const [result] = parseToolResponse({
    tool_calls: [
      {
        function: {
          name: 'log_workout',
          arguments: JSON.stringify({
            date: '2026-03-30',
            type: 'Gym',
            duration_minutes: 60,
          }),
        },
      },
    ],
  });

  assert.equal(result.tool, 'log_workout');
  assert.equal(result.isQuery, false);
  assert.equal(result.payload.duration_minutes, 60);
});

test('parseToolResponse returns conversational text when no tool call', () => {
  const [result] = parseToolResponse({
    content: 'Hello! How can I help you today?',
  });

  assert.equal(result.tool, null);
  assert.equal(result.payload, null);
  assert.equal(result.isQuery, false);
  assert.equal(result.textContent, 'Hello! How can I help you today?');
});

test('parseToolResponse handles query_data tool', () => {
  const [result] = parseToolResponse({
    tool_calls: [
      {
        function: {
          name: 'query_data',
          arguments: JSON.stringify({
            module: 'tasks',
            period: 'today',
          }),
        },
      },
    ],
  });

  assert.equal(result.tool, 'query_data');
  assert.equal(result.isQuery, true);
  assert.equal(result.payload.module, 'tasks');
});

test('parseToolResponse preserves multiple tool calls in order', () => {
  const results = parseToolResponse({
    toolCalls: [
      {
        name: 'create_task',
        arguments: JSON.stringify({
          content: 'Submit report',
          type: 'focus',
        }),
      },
      {
        name: 'log_expense',
        arguments: JSON.stringify({
          amount: 12.5,
          date: '2026-03-30',
          category_name: 'Food',
          category_kind: 'expense',
          note: 'Lunch',
        }),
      },
    ],
  });

  assert.equal(results.length, 2);
  assert.equal(results[0].tool, 'create_task');
  assert.equal(results[0].payload.content, 'Submit report');
  assert.equal(results[1].tool, 'log_expense');
  assert.equal(results[1].payload.amount, 12.5);
});

// ---------------------------------------------------------------------------
// buildSystemPrompt tests
// ---------------------------------------------------------------------------

test('prompt system prefixes are deterministic and date-free', () => {
  assert.equal(parsePrompt.systemPrefix.includes('Today'), false);
  assert.equal(answerPrompt.systemPrefix.includes('Today'), false);
  assert.equal(parsePrompt.todaySuffix('2026-03-30'), 'Today is 2026-03-30. Resolve relative dates against this.');
  assert.equal(answerPrompt.todaySuffix('2026-03-30'), 'Today is 2026-03-30. Resolve relative dates against this.');
});

test('buildSystemPrompt keeps the back-compat combined prompt', () => {
  const prompt = buildSystemPrompt();
  assert.ok(prompt.includes('Today is'));
  // Should contain a date-like pattern
  assert.ok(/\d{4}-\d{2}-\d{2}/.test(prompt));
});

// ---------------------------------------------------------------------------
// parseMessageWithFireworks integration test (updated for new return shape)
// ---------------------------------------------------------------------------

test('parseMessageWithFireworks returns new shape for capture_items', async () => {
  let capturedBody = null;
  const [result] = await parseMessageWithFireworks('remember to review my notes later', {
    config: {
      apiKey: 'test-key',
      model: 'test-model',
    },
    fetchImpl: async (_url, init) => {
      capturedBody = JSON.parse(init.body);
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                tool_calls: [
                  {
                    function: {
                      name: 'capture_items',
                      arguments: JSON.stringify({
                        items: [
                          {
                            kind: 'reminder',
                            content: 'Review my notes later',
                            due_date: null,
                          },
                        ],
                      }),
                    },
                  },
                ],
              },
            },
          ],
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    },
  });

  assert.equal(capturedBody.messages[0].role, 'system');
  assert.equal(capturedBody.messages[0].content, parsePrompt.systemPrefix);
  assert.equal(capturedBody.messages[0].content.includes('Today is'), false);
  assert.equal(capturedBody.messages[1].role, 'user');
  assert.ok(capturedBody.messages[1].content.includes('Today is'));
  assert.ok(capturedBody.messages[1].content.endsWith('\n\nremember to review my notes later'));
  assert.equal(result.tool, 'capture_items');
  assert.equal(result.isQuery, false);
  assert.equal(result.payload.length, 1);
  assert.equal(result.payload[0].kind, 'reminder');
  assert.equal(result.payload[0].content, 'Review my notes later');
});

test('parseMessageWithFireworks returns new shape for log_workout', async () => {
  const [result] = await parseMessageWithFireworks('I did a 30 minute run today', {
    config: {
      apiKey: 'test-key',
      model: 'test-model',
    },
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                tool_calls: [
                  {
                    function: {
                      name: 'log_workout',
                      arguments: JSON.stringify({
                        date: '2026-03-30',
                        type: 'Running',
                        duration_minutes: 30,
                        calories_burned: 0,
                        steps: 0,
                        note: '',
                      }),
                    },
                  },
                ],
              },
            },
          ],
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
  });

  assert.equal(result.tool, 'log_workout');
  assert.equal(result.isQuery, false);
  assert.equal(result.payload.type, 'Running');
  assert.equal(result.payload.duration_minutes, 30);
});

test('parseMessageWithFireworks returns conversational for no tool call', async () => {
  const [result] = await parseMessageWithFireworks('hello there', {
    config: {
      apiKey: 'test-key',
      model: 'test-model',
    },
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: 'Hi! How can I help you today?',
              },
            },
          ],
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
  });

  assert.equal(result.tool, null);
  assert.equal(result.isQuery, false);
  assert.equal(result.textContent, 'Hi! How can I help you today?');
});

test('answerWorkspaceQueryWithFireworks returns a natural answer from workspace context', async () => {
  const result = await answerWorkspaceQueryWithFireworks(
    {
      question: 'When do I go to the doctor?',
      query: {
        module: 'tasks',
        period: 'all',
        filter: 'doctor',
      },
      data: {
        total: 1,
        completed: 0,
        pending: 1,
        items: [
          {
            content: 'Doctor appointment',
            type: 'reminder',
            due_date: '2026-03-31T08:00:00.000Z',
          },
        ],
      },
    },
    {
      config: {
        apiKey: 'test-key',
        model: 'test-model',
      },
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  tool_calls: [
                    {
                      function: {
                        name: 'answer_query',
                        arguments: JSON.stringify({ reply: 'Tomorrow at 8.' }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
    },
  );

  assert.equal(result, 'Tomorrow at 8.');
});

test('answerWorkspaceQueryWithFireworks rejects prompt-like leaked content', async () => {
  await assert.rejects(
    answerWorkspaceQueryWithFireworks(
      {
        question: 'What are my reminders?',
        query: {
          module: 'tasks',
          period: 'all',
          filter: 'reminder',
        },
        data: {
          total: 0,
          completed: 0,
          pending: 0,
          items: [],
        },
      },
      {
        config: {
          apiKey: 'test-key',
          model: 'test-model',
        },
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content:
                      'The user is asking "What are my reminders" and the provided JSON context shows there are none.',
                  },
                },
              ],
            }),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            },
          ),
      },
    ),
    /unsafe prompt text/,
  );
});
