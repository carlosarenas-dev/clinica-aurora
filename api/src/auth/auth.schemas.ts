import { z } from 'zod';

const email = z.email().trim().toLowerCase();
/** Demo pública (DEMO=1): además del correo se acepta el usuario corto «admin». */
const demoLogin = z.string().trim().toLowerCase().transform((v) => (v === 'admin' ? 'admin@clinica.test' : v)).pipe(z.email());

export const signInSchema = z.object({
  email: process.env.DEMO === '1' ? demoLogin : email,
  password: z.string().min(1).max(200),
});
export type SignIn = z.infer<typeof signInSchema>;

export const changePasswordSchema = z.object({
  current: z.string().min(1),
  next: z.string().min(8, 'Mínimo 8 caracteres').max(200),
});
export type ChangePassword = z.infer<typeof changePasswordSchema>;
