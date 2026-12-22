import { z } from 'zod';

const reference = z.string().min(1).max(4096);
const page = {
  cursor: z.string().max(256).optional(),
  limit: z.number().int().min(1).max(24).optional(),
};

export const exploreSchema = z.strictObject({ branch: reference.optional(), ...page });
export const detailSchema = z.strictObject({ id: reference, ...page });
export const actionSchema = z.strictObject({
  action: z.enum([
    'start',
    'open_project',
    'connect',
    'reload',
    'inspection',
    'view',
    'select',
    'focus',
    'click',
    'fill',
  ]),
  id: reference.optional(),
  path: reference.optional(),
  frontend: z.string().max(2048).optional(),
  backend: z.string().max(2048).optional(),
  port: z.number().int().min(1).max(65535).optional(),
  enabled: z.boolean().optional(),
  view: z.enum(['app', 'map']).optional(),
  text: z.string().max(4096).optional(),
  waitMs: z.number().int().min(0).max(2000).optional(),
});

export type Action = z.infer<typeof actionSchema>;
export type Page = { cursor?: string | undefined; limit?: number | undefined };

export const messageSchema = z.discriminatedUnion('tool', [
  z.strictObject({ tool: z.literal('explore'), input: exploreSchema }),
  z.strictObject({ tool: z.literal('detail'), input: detailSchema }),
  z.strictObject({ tool: z.literal('act'), input: actionSchema }),
]);

export interface BranchItem {
  id: string;
  name: string;
}

export type ObservationResult = Record<string, unknown>;

export function compact(value: string | null | undefined, length = 120): string | undefined {
  if (value == null || value === '') return undefined;
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
}
