const { Module } = require('@nestjs/common');
const { AuthModule } = require('../auth/auth.module');
const { RealtimeGateway } = require('./realtime.gateway');
const { RealtimeService } = require('./realtime.service');

@Module({
  imports: [AuthModule],
  providers: [RealtimeService, RealtimeGateway],
  exports: [RealtimeService],
})
class RealtimeModule {}

module.exports = { RealtimeModule };
