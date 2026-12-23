import { BODIES, isLegacy, LEGACY_BODIES, PAINTS, SPOILERS, WHEELS, type CarLook } from '../config/garage';
import { toCss } from '../config/players';

const template = `
  <section class="menu garage-menu" aria-labelledby="garage-title">
    <h2 id="garage-title">Garage</h2>
    <p>All cars drive the same, so pick what you like.</p>
    <div data-id="choices"></div>
    <p class="hint">In Car Soccer, cars are painted in the colour of their team.</p>
    <button data-id="garageDone">Done <kbd>Esc</kbd></button>
  </section>`;

/** Screen for choosing how the car looks. */
export class GarageMenu {
  private readonly buttons: { button: HTMLButtonElement; matches(look: CarLook): boolean }[] = [];
  private look!: CarLook;
  private showTab: (legacy: boolean) => void = () => {};

  constructor(root: HTMLElement, private readonly actions: { change(look: CarLook): void; close(): void }) {
    const holder = document.createElement('div');
    holder.innerHTML = template;
    const choices = holder.querySelector('[data-id=choices]')!;
    const group = (title: string, className: string, options: { name: string; change: Partial<CarLook>; css?: string }[]) => {
      const set = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = title;
      const row = document.createElement('div');
      row.className = className;
      for (const { name, change, css } of options) {
        const button = document.createElement('button');
        button.type = 'button';
        if (css) {
          button.style.background = css;
          button.title = name;
          button.setAttribute('aria-label', name);
        } else button.textContent = name;
        button.addEventListener('click', () => this.actions.change({ ...this.look, ...change }));
        this.buttons.push({ button, matches: (look) => Object.entries(change).every(([key, value]) => look[key as keyof CarLook] === value) });
        row.append(button);
      }
      set.append(legend, row);
      choices.append(set);
      return { set, legend, row };
    };
    const bodies = (list: readonly { id: CarLook['body']; name: string }[]) => list.map(({ id, name }) => ({ name, change: { body: id } }));
    const modern = group('Body', 'choices', bodies(BODIES));
    const legacy = group('Legacy body', 'choices', bodies(LEGACY_BODIES));
    this.addTabs(modern, legacy);
    group('Colour', 'paints', [
      { name: 'Auto', change: { color: null } },
      ...PAINTS.map((color, i) => ({ name: PAINT_NAMES[i], change: { color }, css: toCss(color) })),
    ]);
    group('Wheels', 'choices', WHEELS.map(({ id, name }) => ({ name, change: { wheels: id } })));
    group('Spoiler', 'choices', SPOILERS.map(({ id, name }) => ({ name, change: { spoiler: id } })));
    holder.querySelector('[data-id=garageDone]')!.addEventListener('click', () => this.actions.close());
    root.append(...holder.children);
  }

  /** Two tabs above the bodies. Switching tabs does not change the car. */
  private addTabs(modern: { set: HTMLElement; row: HTMLElement }, legacy: { set: HTMLElement; row: HTMLElement }): void {
    const tabs = document.createElement('div');
    tabs.className = 'tabs';
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', 'Which cars to show');
    const [first, second] = ['New', 'Legacy'].map((name, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = name;
      button.addEventListener('click', () => this.showTab(i === 1));
      tabs.append(button);
      return button;
    });
    modern.set.insertBefore(tabs, modern.row);
    // Both rows go in one place, and only one of them is visible
    modern.set.append(legacy.row);
    legacy.set.remove();
    this.showTab = (old) => {
      modern.row.hidden = old;
      legacy.row.hidden = !old;
      first.setAttribute('aria-pressed', String(!old));
      second.setAttribute('aria-pressed', String(old));
    };
  }

  show(look: CarLook): void {
    if (look.body !== this.look?.body) this.showTab(isLegacy(look.body));
    this.look = look;
    for (const { button, matches } of this.buttons) button.setAttribute('aria-pressed', String(matches(look)));
  }
}

const PAINT_NAMES = ['Orange', 'Blue', 'Yellow', 'Green', 'Purple', 'White', 'Pink', 'Graphite', 'Turquoise', 'Lime', 'Red', 'Navy'];
