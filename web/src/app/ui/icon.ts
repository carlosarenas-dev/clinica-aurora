import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import {
  AlertTriangle, ArrowRight, BarChart3, Bell, CalendarCheck, CalendarDays, CalendarRange, Check, CheckCircle2, ChevronLeft, ChevronRight,
  CircleDollarSign, Clock, CreditCard, Download, Eye, FileImage, FileText, Folder, Heart, Home, Inbox, Info, LayoutGrid, List, LogOut,
  Mail, Menu, MessageCircle, Pencil, Phone, Plus, Receipt, RotateCcw, Save, Search, Settings, ShieldAlert, Stethoscope, Trash2, Upload,
  User, UserPlus, UserCheck, Repeat, Users, Wallet, X, XCircle, KeyRound, Lock, ShieldCheck, Building2, Tag, type IconNode,
} from 'lucide';

/** Iconos usados en el panel (Lucide, licencia ISC). Solo los importados aquí entran al bundle. */
const ICONS: Record<string, IconNode> = {
  alert: AlertTriangle, arrow: ArrowRight, chart: BarChart3, bell: Bell, 'cal-check': CalendarCheck, calendar: CalendarDays,
  'cal-range': CalendarRange, check: Check, ok: CheckCircle2, prev: ChevronLeft, next: ChevronRight, money: CircleDollarSign,
  clock: Clock, card: CreditCard, download: Download, eye: Eye, image: FileImage, file: FileText, folder: Folder, heart: Heart,
  home: Home, inbox: Inbox, info: Info, grid: LayoutGrid, list: List, logout: LogOut, mail: Mail, menu: Menu, chat: MessageCircle,
  edit: Pencil, phone: Phone, plus: Plus, receipt: Receipt, undo: RotateCcw, save: Save, search: Search, settings: Settings,
  shield: ShieldAlert, tooth: Stethoscope, trash: Trash2, upload: Upload, user: User, 'user-plus': UserPlus, users: Users, 'user-check': UserCheck, repeat: Repeat,
  wallet: Wallet, x: X, 'x-circle': XCircle, key: KeyRound, lock: Lock, 'shield-ok': ShieldCheck, building: Building2, tag: Tag,
};

@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" fill="none" stroke="currentColor" [attr.stroke-width]="stroke()" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      @for (n of nodes(); track $index) {
        @switch (n[0]) {
          @case ('path') { <path [attr.d]="n[1]['d']" /> }
          @case ('rect') { <rect [attr.x]="n[1]['x']" [attr.y]="n[1]['y']" [attr.width]="n[1]['width']" [attr.height]="n[1]['height']" [attr.rx]="n[1]['rx']" [attr.ry]="n[1]['ry']" /> }
          @case ('circle') { <circle [attr.cx]="n[1]['cx']" [attr.cy]="n[1]['cy']" [attr.r]="n[1]['r']" /> }
          @case ('line') { <line [attr.x1]="n[1]['x1']" [attr.y1]="n[1]['y1']" [attr.x2]="n[1]['x2']" [attr.y2]="n[1]['y2']" /> }
          @case ('polyline') { <polyline [attr.points]="n[1]['points']" /> }
          @case ('polygon') { <polygon [attr.points]="n[1]['points']" /> }
          @case ('ellipse') { <ellipse [attr.cx]="n[1]['cx']" [attr.cy]="n[1]['cy']" [attr.rx]="n[1]['rx']" [attr.ry]="n[1]['ry']" /> }
        }
      }
    </svg>
  `,
  styles: `:host { display: inline-flex; flex-shrink: 0; line-height: 0; } svg { display: block; }`,
})
export class Icon {
  readonly name = input.required<string>();
  readonly size = input(18);
  readonly stroke = input(2);
  protected readonly nodes = computed(() => (ICONS[this.name()] ?? []) as unknown as [string, Record<string, string>][]);
}
