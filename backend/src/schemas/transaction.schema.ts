import { object, string, number, date, TypeOf, z } from 'zod';

// Money columns are DECIMAL(19,4): 15 integer digits. Cap single amounts well below that
// so wallet balances (sums) cannot overflow either.
export const MAX_AMOUNT = 999_999_999_999;
export const MAX_PAGE_SIZE = 1000;

// Omitted stays undefined (update leaves it alone); blank or null clears it
const note = string().trim().max(1000, 'Note is too long').nullish().transform((v) => (v === undefined ? undefined : v || null));

export const createTransactionSchema = object({
  body: object({
    // Made by the client for a change queued offline, so that sending it twice saves it once
    id: string().uuid('Invalid id').optional(),
    walletId: string({
      required_error: 'Wallet ID is required',
    }),
    categoryId: string({
      required_error: 'Category ID is required',
    }),
    amount: number({
      required_error: 'Amount is required',
    }).positive('Amount must be greater than 0').max(MAX_AMOUNT, 'Amount is too large'),
    description: string().optional(),
    note,
    date: string({
      required_error: 'Date is required',
    }).refine((val) => !isNaN(Date.parse(val)), {
      message: 'Invalid date format',
    }),
  }),
});

export const updateTransactionSchema = object({
  params: object({
    transactionId: string(),
  }),
  body: object({
    walletId: string().optional(),
    categoryId: string().optional(),
    amount: number().positive('Amount must be greater than 0').max(MAX_AMOUNT, 'Amount is too large').optional(),
    description: string().optional(),
    note,
    date: string().optional().refine((val) => !val || !isNaN(Date.parse(val)), {
      message: 'Invalid date format',
    }),
  }),
});

export const getTransactionSchema = object({
  params: object({
    transactionId: string(),
  }),
});

export const deleteTransactionSchema = object({
  params: object({
    transactionId: string(),
  }),
});

export const getTransactionsSchema = object({
  query: object({
    walletId: string().optional(),
    // Comma-separated; Home's "Latest" spans every wallet of one currency
    walletIds: string().optional().refine((val) => !val || val.split(',').every((id) => id.trim().length > 0), {
      message: 'Invalid wallet IDs format',
    }),
    categoryId: string().optional(),
    // Exact instants from the client's own timezone; preferred over month/year
    startDate: string().datetime({ offset: true }).optional(),
    endDate: string().datetime({ offset: true }).optional(),
    month: z.preprocess(
      (val) => val ? parseInt(val as string, 10) : undefined,
      z.number().int().min(1).max(12).optional()
    ),
    year: z.preprocess(
      (val) => val ? parseInt(val as string, 10) : undefined,
      z.number().int().min(2000).max(2100).optional()
    ),
    page: z.preprocess(
      (val) => val ? parseInt(val as string, 10) : undefined,
      z.number().int().positive().optional()
    ),
    limit: z.preprocess(
      (val) => val ? parseInt(val as string, 10) : undefined,
      z.number().int().positive().max(MAX_PAGE_SIZE).optional()
    ),
  }),
});

export type CreateTransactionInput = TypeOf<typeof createTransactionSchema>['body'];
export type UpdateTransactionInput = TypeOf<typeof updateTransactionSchema>;
export type GetTransactionInput = TypeOf<typeof getTransactionSchema>['params'];
export type DeleteTransactionInput = TypeOf<typeof deleteTransactionSchema>['params'];
export type GetTransactionsInput = TypeOf<typeof getTransactionsSchema>['query'];