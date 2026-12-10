const { Injectable, Inject } = require('@nestjs/common');
const { PrismaService } = require('../prisma/prisma.service');
const { apiError } = require('../common/api-error');
const { isUuid } = require('../common/ids');
const { pageResult, parseLimit, parsePage } = require('../common/pagination');
const { normalizeCity } = require('../common/user-input');
const { filterReviewText } = require('./rating');

@Injectable()
class ReviewsService {
  constructor(prisma) {
    this.prisma = prisma;
  }

  async create(user, orderId, body) {
    if (!isUuid(orderId)) {
      throw apiError('NOT_FOUND');
    }
    const rating = body && body.rating;
    const text = filterReviewText(body && body.text);
    const details = [];
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      details.push({ field: 'rating', message: 'Оцените точку от 1 до 5' });
    }
    if (text.error) {
      details.push(text.error);
    }
    if (details.length > 0) {
      throw apiError('VALIDATION_ERROR', { details });
    }

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { review: true },
    });
    if (!order || order.userId !== user.id) {
      throw apiError(order ? 'ORDER_NOT_OWNER' : 'NOT_FOUND');
    }
    if (order.status !== 'ISSUED') {
      throw apiError('REVIEW_TOO_EARLY');
    }
    if (order.review) {
      throw apiError('REVIEW_ALREADY_EXISTS');
    }

    try {
      const review = await this.prisma.$transaction(async (tx) => {
        const created = await tx.review.create({
          data: {
            orderId: order.id,
            printPointId: order.printPointId,
            userId: user.id,
            rating,
            text: text.text,
          },
        });
        await tx.printPoint.update({
          where: { id: order.printPointId },
          data: {
            ratingSum: { increment: rating },
            ratingCount: { increment: 1 },
          },
        });
        return created;
      });
      return {
        id: review.id,
        orderId: review.orderId,
        printPointId: review.printPointId,
        rating: review.rating,
        text: review.text,
        createdAt: review.createdAt.toISOString(),
      };
    } catch (error) {
      if (error && error.code === 'P2002') {
        throw apiError('REVIEW_ALREADY_EXISTS');
      }
      throw error;
    }
  }

  async list(user, printPointId, query) {
    if (user && user.role === 'ADMIN') {
      throw apiError('FORBIDDEN');
    }
    if (!isUuid(printPointId)) {
      throw apiError('PRINT_POINT_NOT_FOUND');
    }
    const point = await this.prisma.printPoint.findUnique({ where: { id: printPointId } });
    if (!point) {
      throw apiError('PRINT_POINT_NOT_FOUND');
    }
    if (!(user && user.role === 'PrintProvider' && user.id === point.ownerId)) {
      const city = user ? normalizeCity(user.city) : normalizeCity(query && query.city);
      if (!user && !city) {
        throw apiError('VALIDATION_ERROR', {
          details: [{ field: 'city', message: 'Укажите город' }],
        });
      }
      const sameCity = city.toLowerCase() === point.city.trim().toLowerCase();
      if (!sameCity || point.status !== 'APPROVED' || !point.isActive) {
        throw apiError('PRINT_POINT_NOT_FOUND');
      }
    }

    const page = parsePage(query && query.page);
    const limit = parseLimit(query && query.limit);
    const where = { printPointId: point.id };
    const [rows, totalItems] = await Promise.all([
      this.prisma.review.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.review.count({ where }),
    ]);
    return pageResult(rows.map(toPublicReview), totalItems, page, limit);
  }
}

function toPublicReview(review) {
  return {
    rating: review.rating,
    text: review.text,
    createdAt: review.createdAt.toISOString(),
  };
}

Inject(PrismaService)(ReviewsService, undefined, 0);

module.exports = { ReviewsService };
