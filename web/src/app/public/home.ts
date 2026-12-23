import { afterNextRender, Component, computed, ElementRef, inject, Injector, OnDestroy, OnInit, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { Api, type ClinicPublic, type Dentist, type Service } from '../core/api';
import { money, todayLima, toLima } from '../core/format';
import { Contact } from './contact';
import { Motion } from './motion';
import { FACTS, FAQ, FIRST_VISIT, HOURS, MAP, SERVICE_GROUPS, SUPPORT_STAFF, TIMELINE } from './content';

@Component({
  selector: 'app-home',
  imports: [Contact, RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home implements OnInit, OnDestroy {
  private readonly api = inject(Api);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private motion?: Motion;

  protected readonly facts = FACTS;
  protected readonly timeline = TIMELINE;
  protected readonly firstVisit = FIRST_VISIT;
  protected readonly faq = FAQ;
  protected readonly hours = HOURS;
  protected readonly support = SUPPORT_STAFF;
  readonly contactTopic = signal<'cita' | 'reclamo' | null>(null);
  readonly year = new Date().getFullYear();

  readonly mapUrl = this.sanitizer.bypassSecurityTrustResourceUrl(
    `https://www.openstreetmap.org/export/embed.html?bbox=${MAP.lon - 0.004}%2C${MAP.lat - 0.0025}%2C${MAP.lon + 0.004}%2C${MAP.lat + 0.0025}&layer=mapnik&marker=${MAP.lat}%2C${MAP.lon}`,
  );
  readonly mapLink = `https://www.openstreetmap.org/?mlat=${MAP.lat}&mlon=${MAP.lon}#map=18/${MAP.lat}/${MAP.lon}`;

  /** Estado del consultorio según la hora de Lima: "Abierto hasta las 19:00", etc. */
  readonly openNow = computed(() => {
    const now = toLima(new Date());
    const wd = new Date(`${now.date}T12:00:00Z`).getUTCDay();
    const today = HOURS.find((h) => (h.weekdays as readonly number[]).includes(wd));
    if (today?.from && now.time >= today.from && now.time < today.to!) return { open: true, text: `Abierto ahora, hasta las ${today.to}` };
    if (today?.from && now.time < today.from) return { open: false, text: `Hoy abrimos a las ${today.from}` };
    for (let i = 1; i <= 7; i++) {
      const next = HOURS.find((h) => (h.weekdays as readonly number[]).includes((wd + i) % 7));
      if (next?.from) return { open: false, text: `Cerrado. ${i === 1 ? 'Mañana' : next.days.split(' ')[0]} desde las ${next.from}` };
    }
    return { open: false, text: '' };
  });
  readonly todayWeekday = new Date(`${todayLima()}T12:00:00Z`).getUTCDay();

  /** El catálogo agrupado como una carta; lo que no cae en un grupo va al final. */
  readonly groups = computed(() => {
    const all = this.services();
    const used = new Set<number>();
    const groups = SERVICE_GROUPS.map((g) => {
      const items = all.filter((s) => s.code && g.codes.includes(s.code));
      items.forEach((s) => used.add(s.id));
      return { title: g.title, items };
    });
    const rest = all.filter((s) => !used.has(s.id));
    if (rest.length) groups.push({ title: 'Otros tratamientos', items: rest });
    return groups.filter((g) => g.items.length);
  });

  readonly clinic = signal<ClinicPublic | null>(null);
  readonly services = signal<Service[]>([]);
  readonly dentists = signal<Dentist[]>([]);
  readonly menuOpen = signal(false);

  /** Servicio de referencia para el precio de la evaluación. */
  readonly consult = computed(() => this.services().find((s) => /consulta/i.test(s.name)) ?? null);

  /** Arcada decorativa: 14 piezas en arco (sin interacción). */
  readonly arch = Array.from({ length: 14 }, (_, i) => {
    const theta = Math.PI * (1 - (i + 0.5) / 14);
    return { x: 50 + 44 * Math.cos(theta), y: 92 - 80 * Math.sin(theta), rot: 90 - (theta * 180) / Math.PI, big: Math.abs(i - 6.5) < 2, i };
  });

  protected readonly money = money;

  async ngOnInit() {
    try {
      const [clinic, services, dentists] = await Promise.all([
        this.api.get<ClinicPublic>('public/clinic'),
        this.api.get<Service[]>('public/services'),
        this.api.get<Dentist[]>('public/dentists'),
      ]);
      this.clinic.set(clinic);
      this.services.set(services);
      this.dentists.set(dentists);
    } finally {
      // Las animaciones se montan cuando ya se pintaron los datos (tratamientos, equipo…); también si la API falla.
      afterNextRender(() => {
        this.motion = new Motion(this.host.nativeElement);
        this.motion.init();
      }, { injector: this.injector });
    }
  }

  ngOnDestroy() {
    this.motion?.destroy();
  }

  refreshScroll() {
    this.motion?.refresh();
  }

  isToday(h: (typeof HOURS)[number]) {
    return (h.weekdays as readonly number[]).includes(this.todayWeekday);
  }

  openContact(topic: 'cita' | 'reclamo') {
    this.menuOpen.set(false);
    this.contactTopic.set(null);
    queueMicrotask(() => this.contactTopic.set(topic));
    const el = document.getElementById('contacto');
    if (el) this.motion ? this.motion.scrollTo(el) : el.scrollIntoView({ behavior: 'smooth' });
  }

  telHref() {
    return 'tel:+' + (this.clinic()?.phone ?? '').replace(/\D/g, '');
  }

  waLink(about?: string) {
    const phone = (this.clinic()?.phone ?? '').replace(/\D/g, '');
    const text = about ? `Hola, quisiera información sobre ${about.toLowerCase()}.` : 'Hola, quisiera agendar una cita.';
    return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  }
}
