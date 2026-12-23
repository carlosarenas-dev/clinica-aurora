import type { Role } from '../generated/prisma/enums.js';

/** Catálogo de permisos del panel. El orden es el de la pantalla de accesos. */
export const PERMISSIONS = [
  { key: 'agenda', group: 'Agenda', label: 'Ver la agenda y las citas' },
  { key: 'agenda.book', group: 'Agenda', label: 'Agendar, reprogramar, cancelar y cobrar citas' },
  { key: 'patients', group: 'Pacientes', label: 'Ver pacientes y sus datos' },
  { key: 'patients.edit', group: 'Pacientes', label: 'Registrar y editar pacientes (datos y foto)' },
  { key: 'files', group: 'Pacientes', label: 'Carpeta del paciente: radiografías y archivos' },
  { key: 'clinical', group: 'Pacientes', label: 'Historia clínica y odontograma' },
  { key: 'billing', group: 'Caja', label: 'Caja y comprobantes electrónicos' },
  { key: 'messages', group: 'Comunicación', label: 'Mensajes del formulario web' },
  { key: 'chat', group: 'Comunicación', label: 'WhatsApp' },
  { key: 'reports', group: 'Gestión', label: 'Reportes e indicadores' },
  { key: 'staff', group: 'Gestión', label: 'Personal y horarios' },
  { key: 'catalog', group: 'Gestión', label: 'Servicios y precios' },
  { key: 'settings', group: 'Gestión', label: 'Datos de la clínica' },
] as const;

export type Perm = (typeof PERMISSIONS)[number]['key'];
export const PERM_KEYS = PERMISSIONS.map((p) => p.key) as Perm[];

/** Lo que tiene cada rol mientras la administración no lo cambie. */
export const DEFAULT_ACCESS: Record<Exclude<Role, 'ADMIN'>, Perm[]> = {
  DENTIST: ['agenda', 'patients', 'patients.edit', 'files', 'clinical'],
  RECEPTION: ['agenda', 'agenda.book', 'patients', 'patients.edit', 'files', 'billing', 'messages', 'chat'],
  ASSISTANT: ['agenda', 'patients', 'files'],
};
