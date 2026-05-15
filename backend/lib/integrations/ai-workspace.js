const { chatComplete } = require('../ai/client');
const { getToolDefinitions } = require('../ai/tools/registry');
const parsePrompt = require('../ai/prompts/parse');
const answerPrompt = require('../ai/prompts/answer');
const { getLocalDateString } = require('../dates');
const {
  buildFallbackTitle,
  normalizeDueDate,
  normalizeParsedItems,
  normalizeToolPayload,
  getToolCalls,
  parseToolResponse,
  looksLikePromptLeak,
  extractAnswerQueryReply,
  workoutPayloadSchema,
  notePayloadSchema,
  expensePayloadSchema,
  budgetPayloadSchema,
  mealPayloadSchema,
  taskPayloadSchema,
  queryPayloadSchema,
} = require('../ai/tool-payloads');

const ALL_TOOLS = getToolDefinitions({ purpose: 'parse' });
const ANSWER_QUERY_TOOL = getToolDefinitions({ purpose: 'answer' })[0];

function buildSystemPrompt() {
  const today = getLocalDateString();
  return `${parsePrompt.systemPrefix}\n\n${parsePrompt.todaySuffix(today)}`;
}

async function answerWorkspaceQuery({
  question,
  query,
  data,
  history = null,
}, options = {}) {
  const today = getLocalDateString();
  const message = await chatComplete({
    system: answerPrompt.systemPrefix,
    messages: [
      {
        role: 'user',
        content: `${answerPrompt.todaySuffix(today)}\n\n${JSON.stringify({ question, query, data, history })}`,
      },
    ],
    tools: [ANSWER_QUERY_TOOL],
    toolChoice: { type: 'function', function: { name: 'answer_query' } },
    temperature: 0.1,
    maxTokens: 220,
  }, options);

  const toolReply = extractAnswerQueryReply(message);
  if (toolReply) return toolReply;

  const content = message.content?.trim();
  if (!content) throw new Error('AI answer request returned empty content');
  if (looksLikePromptLeak(content)) throw new Error('AI answer request returned unsafe prompt text');

  return content;
}

async function parseMessage(text, options = {}) {
  const today = getLocalDateString();
  const message = await chatComplete({
    system: parsePrompt.systemPrefix,
    messages: [{ role: 'user', content: `${parsePrompt.todaySuffix(today)}\n\n${text}` }],
    tools: ALL_TOOLS,
    toolChoice: 'auto',
    temperature: 0.1,
    maxTokens: 700,
  }, options);
  return parseToolResponse(message);
}

const answerWorkspaceQueryWithFireworks = answerWorkspaceQuery;
const parseMessageWithFireworks = parseMessage;

module.exports = {
  ALL_TOOLS,
  buildFallbackTitle,
  buildSystemPrompt,
  normalizeDueDate,
  normalizeParsedItems,
  normalizeToolPayload,
  getToolCalls,
  parseMessage,
  parseMessageWithFireworks,
  parseToolResponse,
  workoutPayloadSchema,
  notePayloadSchema,
  expensePayloadSchema,
  budgetPayloadSchema,
  mealPayloadSchema,
  taskPayloadSchema,
  queryPayloadSchema,
  answerWorkspaceQuery,
  answerWorkspaceQueryWithFireworks,
  looksLikePromptLeak,
};
