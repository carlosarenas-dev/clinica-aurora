import { Global, Module } from '@nestjs/common';
import { AccessController } from './access.controller.js';
import { AccessService } from './access.service.js';
import { AuthController } from './auth.controller.js';
import { CredentialsService } from './credentials.service.js';
import { JwtAuth } from './jwt-auth.provider.js';
import { RolesPolicy } from './roles.policy.js';

@Global()
@Module({
  controllers: [AuthController, AccessController],
  providers: [JwtAuth, CredentialsService, RolesPolicy, AccessService],
  exports: [CredentialsService, AccessService],
})
export class AuthModule {}
