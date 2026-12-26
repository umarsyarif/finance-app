import { Request, Response, NextFunction } from 'express';
import {
  CreateTransactionInput,
  UpdateTransactionInput,
  GetTransactionInput,
  DeleteTransactionInput,
  GetTransactionsInput,
} from '../schemas/transaction.schema';
import {
  createTransaction,
  findUniqueTransaction,
  findTransactions,
  updateTransaction,
  deleteTransaction,
  countTransactions,
} from '../services/transaction.service';
import { findWalletById } from '../services/wallet.service';
import { findCategory } from '../services/category.service';
import AppError from '../utils/appError';

// A category is usable if it is global (userId null) or owned by the user
const findAccessibleCategory = (categoryId: string, userId: string) =>
  findCategory({ id: categoryId, OR: [{ userId: null }, { userId }] });

export const createTransactionHandler = async (
  req: Request<{}, {}, CreateTransactionInput>,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id, walletId, categoryId, amount, description, note, date } = req.body;
    const userId = res.locals.user.id;

    // Verify the wallet belongs to the authenticated user
    const wallet = await findWalletById(walletId);
    if (!wallet) {
      return next(new AppError(404, 'Wallet not found'));
    }
    if (wallet.userId !== userId) {
      return next(new AppError(403, 'Access denied'));
    }

    if (!(await findAccessibleCategory(categoryId, userId))) {
      return next(new AppError(404, 'Category not found'));
    }

    // Smart date processing that preserves time
    const processedDate = processTransactionDate(date);

    const transaction = await createTransaction({
      id,
      wallet: { connect: { id: walletId } },
      category: { connect: { id: categoryId } },
      amount,
      description,
      note,
      date: processedDate,
    });

    res.status(201).json({
      status: 'success',
      data: { transaction },
    });
  } catch (err: any) {
    if (err.code === 'P2025') {
      return next(new AppError(404, 'Wallet or Category not found'));
    }
    // The id is the only unique column: this change was saved before and its answer got lost
    if (err.code === 'P2002') {
      try {
        const saved = await findUniqueTransaction({ id: req.body.id, wallet: { userId: res.locals.user.id } });
        if (!saved) return next(new AppError(409, 'This id is already in use'));
        return res.status(201).json({ status: 'success', data: { transaction: saved } });
      } catch (lookupErr) {
        return next(lookupErr);
      }
    }
    next(err);
  }
};

// Helper function for date processing
function processTransactionDate(dateInput: string): Date {
  const inputDate = new Date(dateInput);
  
  // Check if the input is a valid date
  if (isNaN(inputDate.getTime())) {
    throw new Error('Invalid date format');
  }
  
  // If the date string doesn't include timezone info (no 'Z' or offset)
  // treat it as local time and convert to UTC properly
  if (!dateInput.includes('Z') && !dateInput.match(/[+-]\d{2}:\d{2}$/)) {
    // Parse as local time and preserve the exact time
    const localDate = new Date(dateInput + 'Z'); // Force UTC interpretation
    return localDate;
  }
  
  // If it already has timezone info, use it as-is
  return inputDate;
}

export const getTransactionHandler = async (
  req: Request<GetTransactionInput>,
  res: Response,
  next: NextFunction
) => {
  try {
    const { transactionId } = req.params;
    const userId = res.locals.user.id;

    const transaction = await findUniqueTransaction({ 
      id: transactionId,
      wallet: {
        userId: userId
      }
    });

    if (!transaction) {
      return next(new AppError(404, 'Transaction not found'));
    }

    res.status(200).json({
      status: 'success',
      data: {
        transaction,
      },
    });
  } catch (err: any) {
    next(err);
  }
};

export const getTransactionsHandler = async (
  req: Request<{}, {}, {}, GetTransactionsInput>,
  res: Response,
  next: NextFunction
) => {
  try {
    const { walletId, walletIds, categoryId, startDate, endDate, month, year, page = 1, limit = 10 } = req.query;
    const userId = res.locals.user.id;
    
    const pageNum = Number(page);
    const limitNum = Number(limit);
    const skip = (pageNum - 1) * limitNum;

    const where: any = {
      wallet: {
        userId: userId // Filter by current user's wallets
      }
    };
    if (walletId) where.walletId = walletId;
    if (walletIds) where.walletId = { in: walletIds.split(',').map((id) => id.trim()) };
    if (categoryId) where.categoryId = categoryId;
    
    if (startDate && endDate) {
      where.date = { gte: new Date(startDate), lte: new Date(endDate) };
    } else if (month || year) {
      // Legacy month/year filter, bucketed in server-local time
      const currentYear = year || new Date().getFullYear();
      const currentMonth = month || new Date().getMonth() + 1;
      
      const startDate = new Date(currentYear, currentMonth - 1, 1);
      const endDate = new Date(currentYear, currentMonth, 0, 23, 59, 59, 999);
      
      where.date = {
        gte: startDate,
        lte: endDate,
      };
    }

    const [transactions, total] = await Promise.all([
      findTransactions(where, { date: 'desc' }, skip, limitNum),
      countTransactions(where),
    ]);

    res.status(200).json({
      status: 'success',
      data: {
        transactions,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          pages: Math.ceil(total / limitNum),
        },
      },
    });
  } catch (err: any) {
    next(err);
  }
};

export const updateTransactionHandler = async (
  req: Request<UpdateTransactionInput['params'], {}, UpdateTransactionInput['body']>,
  res: Response,
  next: NextFunction
) => {
  try {
    const { transactionId } = req.params;
    const { walletId, categoryId, amount, description, note, date } = req.body;
    const userId = res.locals.user.id;

    const existingTransaction = await findUniqueTransaction({ 
      id: transactionId,
      wallet: {
        userId: userId
      }
    });
    if (!existingTransaction) {
      return next(new AppError(404, 'Transaction not found'));
    }
    if (existingTransaction.transferId) {
      return next(new AppError(409, 'Edit this in the transfer'));
    }

    if (walletId && walletId !== existingTransaction.walletId) {
      const wallet = await findWalletById(walletId);
      if (!wallet || wallet.userId !== userId) {
        return next(new AppError(404, 'Wallet not found'));
      }
      if (wallet.currency !== existingTransaction.wallet.currency) {
        return next(new AppError(400, 'Cannot move a transaction to a wallet with a different currency'));
      }
    }
    if (categoryId && categoryId !== existingTransaction.categoryId) {
      if (!(await findAccessibleCategory(categoryId, userId))) {
        return next(new AppError(404, 'Category not found'));
      }
    }

    const updateData: any = {};
    if (walletId) updateData.wallet = { connect: { id: walletId } };
    if (categoryId) updateData.category = { connect: { id: categoryId } };
    if (amount !== undefined) updateData.amount = amount;
    if (description !== undefined) updateData.description = description;
    if (note !== undefined) updateData.note = note;
    if (date) updateData.date = processTransactionDate(date);

    const transaction = await updateTransaction({ id: transactionId }, updateData);

    res.status(200).json({
      status: 'success',
      data: {
        transaction,
      },
    });
  } catch (err: any) {
    if (err.code === 'P2025') {
      return next(new AppError(404, 'Transaction, Wallet or Category not found'));
    }
    next(err);
  }
};

export const deleteTransactionHandler = async (
  req: Request<DeleteTransactionInput>,
  res: Response,
  next: NextFunction
) => {
  try {
    const { transactionId } = req.params;
    const userId = res.locals.user.id;

    const existingTransaction = await findUniqueTransaction({ 
      id: transactionId,
      wallet: {
        userId: userId
      }
    });
    if (!existingTransaction) {
      return next(new AppError(404, 'Transaction not found'));
    }
    if (existingTransaction.transferId) {
      return next(new AppError(409, 'Edit this in the transfer'));
    }

    await deleteTransaction({ id: transactionId });

    res.status(204).json({
      status: 'success',
      data: null,
    });
  } catch (err: any) {
    next(err);
  }
};