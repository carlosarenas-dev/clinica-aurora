import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);

/**
 * Scroll de la web pública: desplazamiento suave con Lenis (sin saltos forzados entre secciones,
 * el cliente decide el ritmo) y entradas discretas con GSAP ScrollTrigger.
 * Con "reducir movimiento" activado en el sistema no se anima nada y el scroll es el nativo.
 */
export class Motion {
  private lenis?: Lenis;
  private mm = gsap.matchMedia();
  private readonly tick = (t: number) => this.lenis?.raf(t * 1000);
  private readonly onClick = (e: MouseEvent) => this.anchor(e);

  constructor(private readonly root: HTMLElement) {}

  init() {
    this.root.addEventListener('click', this.onClick);
    // Al recargar, el navegador devolvería al cliente a donde estaba; la web siempre abre en la portada.
    history.scrollRestoration = 'manual';
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    window.scrollTo(0, 0);

    this.mm.add('(prefers-reduced-motion: no-preference)', () => {
      this.lenis = new Lenis({ autoRaf: false, lerp: 0.11, wheelMultiplier: 0.9 });
      this.lenis.scrollTo(0, { immediate: true, force: true });
      this.lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add(this.tick);
      gsap.ticker.lagSmoothing(0);

      this.intro();
      this.sections();
      this.header();

      return () => {
        gsap.ticker.remove(this.tick);
        this.lenis?.destroy();
        this.lenis = undefined;
      };
    });
    // La página se mantiene oculta hasta este punto para que no parpadee antes de las entradas.
    this.root.classList.add('ready');
  }

  destroy() {
    this.root.removeEventListener('click', this.onClick);
    history.scrollRestoration = 'auto';
    this.mm.revert();
  }

  /** Recalcula posiciones cuando cambia el alto de la página (datos que llegan tarde, acordeones). */
  refresh() {
    this.lenis?.resize();
    ScrollTrigger.refresh();
  }

  private q<T extends Element = HTMLElement>(sel: string, scope: ParentNode = this.root) {
    return Array.from(scope.querySelectorAll<T & Element>(sel));
  }

  // ── Portada ──
  private intro() {
    const tl = gsap.timeline({ defaults: { ease: 'power3.out', duration: 0.9 } });
    tl.from(this.q('.hero .kicker'), { y: 14, autoAlpha: 0, duration: 0.6 })
      .from(this.q('.hero h1 .ln'), { yPercent: 110, stagger: 0.12, duration: 1 }, '-=0.3')
      .from(this.q('.hero .lede, .hero .cta'), { y: 24, autoAlpha: 0, stagger: 0.1 }, '-=0.6')
      .from(this.q('.hero .center, .hero .ticks li'), { y: 16, autoAlpha: 0, stagger: 0.07, duration: 0.7 }, '-=0.6')
      .from(this.q('.facts li'), { y: 20, autoAlpha: 0, stagger: 0.08, duration: 0.7 }, '-=0.5');

    // La arcada sube un poco más lento que el texto al hacer scroll (parallax leve).
    gsap.to(this.q('.hero .arch'), {
      yPercent: -10,
      ease: 'none',
      scrollTrigger: { trigger: this.q('.hero')[0], start: 'top top', end: 'bottom top', scrub: true },
    });

    // Cifras: cuentan hasta su valor la primera vez que se ven.
    for (const el of this.q('.facts strong[data-count]')) {
      const target = Number(el.dataset['count']);
      const suffix = el.dataset['suffix'] ?? '';
      const obj = { v: 0 };
      gsap.to(obj, {
        v: target,
        duration: 1.6,
        ease: 'power2.out',
        delay: 0.6,
        onUpdate: () => (el.textContent = Math.round(obj.v).toLocaleString('es-PE').replace(/,/g, ' ') + suffix),
      });
    }
  }

  // ── Secciones: encabezado y bloques entran al llegar al 75 % de la pantalla, una sola vez ──
  private sections() {
    for (const sec of this.q('main > section:not(.hero)')) {
      const head = this.q('.sec-head > *', sec);
      const blocks = this.q('[data-reveal] > *', sec);
      const tl = gsap.timeline({ scrollTrigger: { trigger: sec, start: 'top 75%', once: true } });
      tl.from(head, { y: 30, autoAlpha: 0, duration: 0.8, stagger: 0.08, ease: 'power3.out' });
      if (blocks.length) tl.from(blocks, { y: 36, autoAlpha: 0, duration: 0.8, stagger: 0.07, ease: 'power3.out', clearProps: 'transform' }, '-=0.5');
    }

    // Línea de tiempo: el trazo vertical se dibuja siguiendo el scroll.
    const line = this.q('.timeline .tl-line')[0];
    if (line) {
      gsap.fromTo(line, { scaleY: 0 }, {
        scaleY: 1,
        ease: 'none',
        scrollTrigger: { trigger: this.q('.timeline')[0], start: 'top 70%', end: 'bottom 60%', scrub: 0.6 },
      });
    }
  }

  // ── Cabecera: aparece una sombra al bajar ──
  private header() {
    const top = this.q('.top')[0];
    if (!top) return;
    ScrollTrigger.create({
      start: 60,
      end: 'max',
      onToggle: (self) => top.classList.toggle('scrolled', self.isActive),
    });
  }

  /** Enlaces internos (#seccion): desplazamiento suave descontando la cabecera fija. */
  private anchor(e: MouseEvent) {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!a) return;
    const target = document.querySelector(a.getAttribute('href')!);
    if (!target) return;
    e.preventDefault();
    this.scrollTo(target as HTMLElement);
  }

  scrollTo(el: HTMLElement) {
    // Las secciones tienen scroll-margin-top = alto de la cabecera; Lenis y el navegador ya lo descuentan.
    if (this.lenis) this.lenis.scrollTo(el, { duration: 1.2 });
    else el.scrollIntoView({ behavior: 'auto' });
  }
}
