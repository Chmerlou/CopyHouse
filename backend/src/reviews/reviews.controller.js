const { Body, Controller, Get, Inject, Param, Post, Query, Req, UseGuards } = require('@nestjs/common');
const { JwtAuthGuard } = require('../auth/jwt-auth.guard');
const { OptionalJwtAuthGuard } = require('../auth/optional-jwt-auth.guard');
const { Roles } = require('../auth/roles.decorator');
const { RolesGuard } = require('../auth/roles.guard');
const { ReviewsService } = require('./reviews.service');

@Controller()
class ReviewsController {
  constructor(reviews) {
    this.reviews = reviews;
  }

  @Post('orders/:orderId/reviews')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('CLIENT')
  create(request, orderId, body) {
    return this.reviews.create(request.user, orderId, body || {});
  }

  @Get('print-points/:printPointId/reviews')
  @UseGuards(OptionalJwtAuthGuard)
  list(request, printPointId, query) {
    return this.reviews.list(request.user, printPointId, query || {});
  }
}

Inject(ReviewsService)(ReviewsController, undefined, 0);
Req()(ReviewsController.prototype, 'create', 0);
Param('orderId')(ReviewsController.prototype, 'create', 1);
Body()(ReviewsController.prototype, 'create', 2);
Req()(ReviewsController.prototype, 'list', 0);
Param('printPointId')(ReviewsController.prototype, 'list', 1);
Query()(ReviewsController.prototype, 'list', 2);

module.exports = { ReviewsController };
