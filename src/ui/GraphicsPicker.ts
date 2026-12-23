import { GRAPHICS, type GraphicsPreset } from '../config/graphics';

/** A row of buttons for the graphics presets. */
export class GraphicsPicker {
  readonly element = document.createElement('fieldset');
  private readonly buttons: HTMLButtonElement[];
  private readonly about = document.createElement('p');

  constructor(pick: (preset: GraphicsPreset) => void) {
    this.element.className = 'graphics';
    const legend = document.createElement('legend');
    legend.textContent = 'Graphics';
    const row = document.createElement('div');
    row.className = 'choices';
    this.buttons = GRAPHICS.map((preset) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = preset.name;
      button.title = preset.about;
      button.addEventListener('click', () => {
        // So Space and Enter do not press it again while driving
        button.blur();
        pick(preset);
      });
      return button;
    });
    row.append(...this.buttons);
    this.about.className = 'hint';
    this.element.append(legend, row, this.about);
  }

  show(preset: GraphicsPreset): void {
    GRAPHICS.forEach((g, i) => this.buttons[i].setAttribute('aria-pressed', String(g.id === preset.id)));
    this.about.textContent = preset.about;
  }
}
