import { BODIES, PAINTS, SPOILERS, WHEELS, type CarLook } from '../config/garage';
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
    };
    group('Body', 'choices', BODIES.map(({ id, name }) => ({ name, change: { body: id } })));
    group('Colour', 'paints', [
      { name: 'Auto', change: { color: null } },
      ...PAINTS.map((color, i) => ({ name: PAINT_NAMES[i], change: { color }, css: toCss(color) })),
    ]);
    group('Wheels', 'choices', WHEELS.map(({ id, name }) => ({ name, change: { wheels: id } })));
    group('Spoiler', 'choices', SPOILERS.map(({ id, name }) => ({ name, change: { spoiler: id } })));
    holder.querySelector('[data-id=garageDone]')!.addEventListener('click', () => this.actions.close());
    root.append(...holder.children);
  }

  show(look: CarLook): void {
    this.look = look;
    for (const { button, matches } of this.buttons) button.setAttribute('aria-pressed', String(matches(look)));
  }
}

const PAINT_NAMES = ['Orange', 'Blue', 'Yellow', 'Green', 'Purple', 'White', 'Pink', 'Graphite', 'Turquoise', 'Lime', 'Red', 'Navy'];
