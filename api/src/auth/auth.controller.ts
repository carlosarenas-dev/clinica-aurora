import { Body, Controller, Get, HttpCode, Post, UnauthorizedException } from '@nestjs/common';
import { CurrentUser, PasswordHasher, Public, TokenService } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { PrismaService } from '../prisma/prisma.service.js';
import { changePasswordSchema, signInSchema, type ChangePassword, type SignIn } from './auth.schemas.js';
import { CredentialsService } from './credentials.service.js';
import { AccessService } from './access.service.js';
import type { SessionUser } from './auth.types.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly credentials: CredentialsService,
    private readonly tokens: TokenService,
    private readonly prisma: PrismaService,
    private readonly hasher: PasswordHasher,
    private readonly access: AccessService,
  ) {}

  @Public()
  @Post('sign-in')
  @HttpCode(200)
  async signIn(@Body({ schema: signInSchema }) body: SignIn) {
    const user = await this.credentials.verify(body.email, body.password);
    if (!user) throw new UnauthorizedException('Correo o contraseña incorrectos');
    const token = await this.tokens.issue(String(user.id), { method: 'password' });
    return { ...token, user: { ...user, perms: await this.access.perms(user.role) } };
  }

  @Get('me')
  @Can.Anyone()
  me(@CurrentUser() user: SessionUser) {
    return user;
  }

  @Post('password')
  @Can.Anyone()
  @HttpCode(204)
  async changePassword(@CurrentUser() user: SessionUser, @Body({ schema: changePasswordSchema }) body: ChangePassword) {
    const ok = await this.credentials.verify(user.email, body.current);
    if (!ok) throw new UnauthorizedException('La contraseña actual no es correcta');
    await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash: await this.hasher.hash(body.next) } });
  }
}
