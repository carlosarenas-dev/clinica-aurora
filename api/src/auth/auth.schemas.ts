import { z } from 'zod';

export const signInSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(1).max(200),
});
export type SignIn = z.infer<typeof signInSchema>;

export const changePasswordSchema = z.object({
  current: z.string().min(1),
  next: z.string().min(8, 'Mínimo 8 caracteres').max(200),
});
export type ChangePassword = z.infer<typeof changePasswordSchema>;
