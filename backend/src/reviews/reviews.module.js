const { Module } = require('@nestjs/common');
const { AuthModule } = require('../auth/auth.module');
const { ReviewsController } = require('./reviews.controller');
const { ReviewsService } = require('./reviews.service');

@Module({
  imports: [AuthModule],
  controllers: [ReviewsController],
  providers: [ReviewsService],
})
class ReviewsModule {}

module.exports = { ReviewsModule };
