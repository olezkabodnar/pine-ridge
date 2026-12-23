import { MAX_CHAT_LENGTH } from '../config/chat';

export interface ShownLine {
  /** Null for news such as somebody joining. */
  name: string | null;
  color: string;
  text: string;
}

const MAX_LINES = 60;

/** Messages of the room, with a box to write one. */
export class Chat {
  readonly element = document.createElement('section');
  private readonly list = document.createElement('ol');

  constructor(send: (text: string) => void) {
    this.element.className = 'chat';
    this.element.setAttribute('aria-label', 'Chat');
    this.list.setAttribute('role', 'log');
    this.list.tabIndex = 0;
    this.list.setAttribute('aria-label', 'Messages');
    const form = document.createElement('form');
    form.autocomplete = 'off';
    const input = document.createElement('input');
    input.maxLength = MAX_CHAT_LENGTH;
    input.placeholder = 'Message your party';
    input.setAttribute('aria-label', 'Message');
    const button = document.createElement('button');
    button.textContent = 'Send';
    form.append(input, button);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (text) send(text);
      input.value = '';
    });
    input.addEventListener('keydown', (e) => e.key === 'Escape' && input.blur());
    this.element.append(this.list, form);
  }

  add({ name, color, text }: ShownLine): void {
    const { list } = this;
    const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 30;
    const row = document.createElement('li');
    // Written by other players, so only ever set as text
    if (name === null) row.className = 'news';
    else {
      const who = document.createElement('b');
      who.textContent = name;
      who.style.setProperty('--who', color);
      row.append(who, ' ');
    }
    row.append(text);
    list.append(row);
    while (list.childElementCount > MAX_LINES) list.firstElementChild!.remove();
    if (atEnd) list.scrollTop = list.scrollHeight;
  }

  /** While it is hidden it cannot scroll, so call this when it appears. */
  toEnd(): void {
    this.list.scrollTop = this.list.scrollHeight;
  }

  clear(): void {
    this.list.replaceChildren();
  }
}
