import { Body, Controller, Get, Post, Put } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import { AccessService } from './access.service.js';
import { RolesPolicy } from './roles.policy.js';

const list = z.array(z.string()).max(50);
const saveSchema = z.object({ DENTIST: list, RECEPTION: list, ASSISTANT: list }).partial();

/** Matriz de accesos por rol. Solo la administración la ve y la cambia. */
@Controller('access')
@Can(RolesPolicy, 'admin')
export class AccessController {
  constructor(private readonly access: AccessService) {}

  @Get()
  get() {
    return this.access.matrix();
  }

  @Put()
  save(@Body({ schema: saveSchema }) body: z.infer<typeof saveSchema>) {
    return this.access.save(body);
  }

  @Post('reset')
  reset() {
    return this.access.reset();
  }
}
