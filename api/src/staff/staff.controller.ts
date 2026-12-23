import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import { RolesPolicy } from '../auth/roles.policy.js';
import type { SessionUser } from '../auth/auth.types.js';
import { idParam } from '../common/schemas.js';
import { createStaffSchema, updateStaffSchema, type CreateStaff, type UpdateStaff } from './staff.schemas.js';
import { StaffService } from './staff.service.js';

@Controller('staff')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get()
  @Can(RolesPolicy, 'staff')
  list(@Query('all', { schema: z.stringbool().optional() }) all?: boolean) {
    return this.staff.list(all);
  }

  @Get('dentists')
  @Can(RolesPolicy, 'staff')
  dentists() {
    return this.staff.dentists();
  }

  @Get(':id')
  @Can(RolesPolicy, 'staff')
  get(@Param('id', { schema: idParam }) id: number) {
    return this.staff.get(id);
  }

  @Post()
  @Can(RolesPolicy, 'manageStaff')
  create(@Body({ schema: createStaffSchema }) body: CreateStaff) {
    return this.staff.create(body);
  }

  @Patch(':id')
  @Can(RolesPolicy, 'manageStaff')
  update(
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: updateStaffSchema }) body: UpdateStaff,
    @CurrentUser() user: SessionUser,
  ) {
    return this.staff.update(id, user.id, body);
  }
}
