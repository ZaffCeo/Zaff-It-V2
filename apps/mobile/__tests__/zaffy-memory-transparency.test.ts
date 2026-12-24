/**
 * Zaffy memory transparency — the approve/delete prompt sits where the preference is made.
 *
 * A new preference is still saved unapproved (it never reaches a prompt until the
 * customer approves it), but hiding it in Settings meant the customer learned about
 * it only if they went looking. The chat reply now carries the new rows, and the
 * screen shows Approve / Delete right under the reply that created them.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const code = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const fn = code(read('supabase/functions/zaffy-ai-assistant/index.ts'));
const chat = code(read('apps/mobile/src/screens/customer/support/ZaffyChatScreen.tsx'));
const client = code(read('apps/mobile/src/integrations/ai/zaffy.ts'));

test('the server returns newly saved preferences from the chat reply', () => {
  assert.match(
    fn,
    /async function extractMemories\([\s\S]*?Promise<PendingMemory\[\]>/,
    'extractMemories must return the inserted rows, not void',
  );
  assert.match(
    fn,
    /\.insert\(\{[\s\S]*?user_approved:\s*false[\s\S]*?\}\)\s*\.select\('id, memory_type, memory_content'\)/,
    'the unapproved row must be selected back so the client gets its id and text',
  );
  assert.match(fn, /pendingMemories\?\s*:\s*PendingMemory\[\]/, 'ChatOutcome carries the rows');
  assert.match(
    fn,
    /pendingMemories\s*=\s*await extractMemories\(/,
    'runChat must keep what extraction saved',
  );
  assert.match(
    fn,
    /outcome\.pendingMemories[\s\S]{0,120}pending_memories:\s*outcome\.pendingMemories/,
    'the /chat response must send pending_memories',
  );
});

test('the app shows the prompt in chat with approve and delete wired to the memory API', () => {
  assert.match(client, /pending_memories\?\s*:\s*ZaffyPendingMemory\[\]/, 'typed client field');
  assert.match(
    chat,
    /res\.pending_memories[\s\S]{0,200}kind:\s*'memory'/,
    'each new memory must become a prompt bubble',
  );
  assert.match(
    chat,
    /resolvePendingMemory[\s\S]{0,400}patchMemory\(memory\.id,\s*\{\s*user_approved:\s*true\s*\}\)[\s\S]{0,200}deleteMemory\(memory\.id\)/,
    'approve marks the row approved and delete removes it',
  );
  assert.match(chat, /tr\.zaffyMemoryPromptTitle/, 'the prompt has a clear asking line');
  assert.match(chat, /tr\.zaffyMemoryApprove/, 'approve button is rendered');
  assert.match(chat, /tr\.zaffyMemoryDelete/, 'delete button is rendered');
});
