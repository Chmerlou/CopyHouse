const { Module } = require('@nestjs/common');
const { AuthModule } = require('../auth/auth.module');
const { RealtimeModule } = require('../realtime/realtime.module');
const { OrdersController } = require('./orders.controller');
const { OrdersService } = require('./orders.service');

@Module({
  imports: [AuthModule, RealtimeModule],
  controllers: [OrdersController],
  providers: [OrdersService],
})
class OrdersModule {}

module.exports = { OrdersModule };
