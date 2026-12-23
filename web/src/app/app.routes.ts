import { Routes } from '@angular/router';
import { allow, signedIn } from './core/auth';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./public/home').then((m) => m.Home), title: 'Clínica Dental Aurora, Miraflores' },
  { path: 'panel/ingresar', loadComponent: () => import('./panel/login').then((m) => m.Login), title: 'Ingresar | Aurora' },
  {
    path: 'panel',
    canActivate: [signedIn],
    loadComponent: () => import('./panel/shell').then((m) => m.Shell),
    children: [
      { path: '', loadComponent: () => import('./panel/dashboard').then((m) => m.DashboardPage), title: 'Inicio | Aurora' },
      { path: 'agenda', canActivate: [allow('agenda')], loadComponent: () => import('./panel/agenda').then((m) => m.AgendaPage), title: 'Agenda | Aurora' },
      { path: 'pacientes', canActivate: [allow('patients')], loadComponent: () => import('./panel/patients').then((m) => m.PatientsPage), title: 'Pacientes | Aurora' },
      { path: 'pacientes/:id', canActivate: [allow('patients')], loadComponent: () => import('./panel/patient').then((m) => m.PatientPage), title: 'Paciente | Aurora' },
      { path: 'caja', canActivate: [allow('billing')], loadComponent: () => import('./panel/invoices').then((m) => m.InvoicesPage), title: 'Caja | Aurora' },
      { path: 'caja/nuevo', canActivate: [allow('billing')], loadComponent: () => import('./panel/invoice-new').then((m) => m.InvoiceNewPage), title: 'Emitir comprobante | Aurora' },
      { path: 'caja/:id', canActivate: [allow('billing')], loadComponent: () => import('./panel/invoice-view').then((m) => m.InvoiceViewPage), title: 'Comprobante | Aurora' },
      { path: 'mensajes', canActivate: [allow('messages')], loadComponent: () => import('./panel/messages').then((m) => m.MessagesScreen), title: 'Mensajes web | Aurora' },
      { path: 'whatsapp', canActivate: [allow('chat')], loadComponent: () => import('./panel/chat').then((m) => m.ChatPage), title: 'WhatsApp | Aurora' },
      { path: 'reportes', canActivate: [allow('reports')], loadComponent: () => import('./panel/reports').then((m) => m.ReportsPage), title: 'Reportes | Aurora' },
      { path: 'personal', canActivate: [allow('staff')], loadComponent: () => import('./panel/staff').then((m) => m.StaffPage), title: 'Personal | Aurora' },
      { path: 'servicios', canActivate: [allow('catalog')], loadComponent: () => import('./panel/catalog').then((m) => m.CatalogPage), title: 'Servicios | Aurora' },
      { path: 'accesos', canActivate: [allow('admin')], loadComponent: () => import('./panel/access').then((m) => m.AccessPage), title: 'Accesos y roles | Aurora' },
      { path: 'configuracion', canActivate: [allow('settings')], loadComponent: () => import('./panel/settings').then((m) => m.SettingsPage), title: 'Clínica | Aurora' },
    ],
  },
  { path: '**', redirectTo: '' },
];
