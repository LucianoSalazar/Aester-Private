import { z } from 'zod';

const telegramId = z.union([
  z.number().int().safe(),
  z.string().regex(/^-?\d{1,20}$/),
]);

const telegramUser = z.object({
  id: telegramId,
  is_bot: z.boolean().optional(),
  first_name: z.string().max(128).optional(),
  last_name: z.string().max(128).optional(),
  username: z.string().max(64).optional(),
  language_code: z.string().max(16).optional(),
}).passthrough();

const telegramChat = z.object({
  id: telegramId,
  type: z.enum(['private', 'group', 'supergroup', 'channel']).optional(),
  title: z.string().max(255).optional(),
  username: z.string().max(64).optional(),
  first_name: z.string().max(128).optional(),
  last_name: z.string().max(128).optional(),
}).passthrough();

const telegramMessage = z.object({
  message_id: z.number().int().nonnegative(),
  date: z.number().int().nonnegative().optional(),
  chat: telegramChat,
  from: telegramUser,
  text: z.string().min(1).max(4096),
}).passthrough();

export const telegramUpdateSchema = z.object({
  update_id: z.number().int().nonnegative().safe(),
  message: telegramMessage,
}).strict();

export const canonicalActionSchema = z.object({
  request_id: z.string().min(1).max(128).optional(),
  turn_id: z.string().min(1).max(128).optional(),
  action: z.string().max(80).regex(/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)?$/),
  parameters: z.record(z.string(), z.unknown()).default({}),
  source: z.string().max(32).default('aester'),
  timestamp: z.string().datetime().optional(),
  confirmed: z.boolean().default(false),
  requires_confirmation: z.boolean().optional(),
  dry_run: z.boolean().optional(),
}).strict().refine((value) => Boolean(value.request_id || value.turn_id), {
  message: 'request_id or turn_id is required',
});

const shortId = z.string().min(1).max(256);
const boundedText = z.string().max(200_000);
const isoDate = z.string().max(64).refine((value) => Number.isFinite(Date.parse(value)), 'invalid date');

export const googleBridgeSchema = z.discriminatedUnion('operation', [
  z.object({ operation: z.literal('drive_search_folder'), name: z.string().min(1).max(255), parentId: shortId.optional() }).strict(),
  z.object({ operation: z.literal('drive_create_folder'), name: z.string().min(1).max(255), parentId: shortId.optional() }).strict(),
  z.object({ operation: z.literal('drive_upload_text'), parentId: shortId, fileName: z.string().min(1).max(255), content: boundedText }).strict(),
  z.object({ operation: z.literal('drive_update_text'), fileId: shortId, fileName: z.string().min(1).max(255), content: boundedText }).strict(),
  z.object({ operation: z.literal('drive_list'), query: z.string().max(500).default(''), limit: z.number().int().min(1).max(50).default(20) }).strict(),
  z.object({ operation: z.literal('drive_trash'), fileId: shortId }).strict(),
  z.object({ operation: z.literal('docs_create_live'), folderId: shortId.optional(), title: z.string().min(1).max(255), content: boundedText }).strict(),
  z.object({ operation: z.literal('docs_trash'), fileId: shortId }).strict(),
  z.object({ operation: z.literal('calendar_list'), timeMin: isoDate, timeMax: isoDate }).strict(),
  z.object({ operation: z.literal('calendar_create'), summary: z.string().min(1).max(500), start: isoDate, end: isoDate, description: z.string().max(5000).default('') }).strict(),
  z.object({ operation: z.literal('calendar_delete'), eventId: shortId }).strict(),
  z.object({ operation: z.literal('gmail_create_draft'), to: z.string().min(3).max(500), subject: z.string().min(1).max(500), message: z.string().max(100_000) }).strict(),
  z.object({ operation: z.literal('gmail_send_message'), to: z.string().min(3).max(500), subject: z.string().min(1).max(500), message: z.string().max(100_000) }).strict(),
  z.object({ operation: z.literal('gmail_list'), query: z.string().max(500).default(''), limit: z.number().int().min(1).max(20).default(10) }).strict(),
]);

export function zodIssues(error) {
  return (error?.issues || []).slice(0, 8).map((issue) => ({
    path: issue.path.join('.'),
    code: issue.code,
    message: String(issue.message || 'invalid').slice(0, 120),
  }));
}
