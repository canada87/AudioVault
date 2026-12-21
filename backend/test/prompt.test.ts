import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt } from '../src/services/llm';

test('participants go into the summary prompt', () => {
  process.env['LLM_PROMPT'] = 'Riassumi:\n{transcription}';
  delete process.env['OWNER_NAME'];
  delete process.env['OWNER_ROLE'];

  // Nobody known: the prompt is untouched.
  assert.equal(buildPrompt('ciao', []), 'Riassumi:\nciao');

  // The owner is there even with no participants.
  process.env['OWNER_NAME'] = 'Ada Neri';
  assert.match(buildPrompt('ciao', []), /^Meeting participants[^]*- Ada Neri — recorded this meeting/);

  // Contacts are listed with their role; the owner is not repeated if also linked as a contact.
  const prompt = buildPrompt('ciao', [
    { name: 'ada neri', role: null },
    { name: 'Marco Rossi', role: 'PM' },
  ]);
  assert.match(prompt, /- Marco Rossi \(PM\)\n/);
  assert.equal(prompt.match(/ada neri/gi)?.length, 1);
  assert.ok(prompt.endsWith('Riassumi:\nciao'));
});
