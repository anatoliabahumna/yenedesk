const capture = require('./capture');
const finance = require('./finance');
const fitness = require('./fitness');
const meals = require('./meals');
const notes = require('./notes');
const tasks = require('./tasks');
const query = require('./query');
const answer = require('./answer');
const edits = require('./edits');

const TOOL_ENTRIES = [
  { ...capture, purposes: ['parse'] },
  { ...notes.createNote, purposes: ['parse'] },
  { ...notes.searchSemantic, purposes: ['parse'] },
  { ...fitness, purposes: ['parse'] },
  { ...finance.logExpense, purposes: ['parse'] },
  { ...meals, purposes: ['parse'] },
  { ...tasks, purposes: ['parse'] },
  { ...finance.setBudget, purposes: ['parse'] },
  ...edits.tools.map((tool) => ({ ...tool, purposes: ['parse'] })),
  { ...query, purposes: ['parse', 'query'] },
  { ...answer, purposes: ['answer'] },
];

function getToolDefinitions({ purpose } = {}) {
  return TOOL_ENTRIES
    .filter((entry) => !purpose || entry.purposes.includes(purpose))
    .map((entry) => entry.schema);
}

module.exports = {
  getToolDefinitions,
};
