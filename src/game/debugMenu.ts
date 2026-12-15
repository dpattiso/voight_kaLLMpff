import GUI from 'lil-gui';

// The developer's console, as a bar of menus along the top of the window.
//
// It was a column of folders down the right-hand side, a third of the window wide when anything in
// it was open: which was where the window of the room is, and the smoke, and most of what the
// console is there to look at. Now it is one line at the top. Each word on it drops a menu when it
// is clicked, the menu is no wider than its controls, and it goes away again when anything else is
// clicked: so the whole picture is there to be looked at while a thing is tried, and the control
// for it is one click off.
//
// A menu is a panel of the usual controls (sliders, ticks, buttons, lists), in groups where there
// are many. One stays open while it is being used; clicking another word swaps to that one;
// clicking the word again, or the picture, or Escape, shuts it. A menu can be pinned (the pin at its
// top right), and then it stays where it is until it is unpinned: for a slider that has to be
// worked while the picture is clicked on.

const STYLE = /* css */ `
.vk-menubar {
  position: fixed; left: 0; top: 0; right: 0; height: 26px; z-index: 1000;
  display: flex; align-items: stretch; gap: 0;
  background: rgba(8, 13, 15, 0.92); border-bottom: 1px solid #24343a;
  font: 12px/26px ui-monospace, "SF Mono", Menlo, Consolas, monospace; color: #b9c8c4;
  user-select: none;
}
.vk-menubar[hidden] { display: none; }
body.vk-console #hud { top: 27px; }
.vk-menubar .vk-name { padding: 0 12px 0 10px; color: #ffb347; letter-spacing: 0.08em; }
.vk-menubar .vk-word { padding: 0 11px; cursor: default; position: relative; }
.vk-menubar .vk-word:hover, .vk-menubar .vk-word.open { background: #17262b; color: #fff; }
.vk-menubar .vk-says { margin-left: auto; padding: 0 10px; color: #6f8a86; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.vk-menu {
  position: fixed; top: 27px; z-index: 1000; max-height: calc(100vh - 40px); overflow: auto;
  background: #0b1215; border: 1px solid #24343a; border-top: none; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.6);
}
.vk-menu[hidden] { display: none; }
.vk-menu .vk-pin {
  position: sticky; top: 0; z-index: 2; display: flex; justify-content: flex-end;
  background: #0b1215; font: 11px/18px ui-monospace, Menlo, Consolas, monospace; color: #6f8a86;
}
.vk-menu .vk-pin span { padding: 0 8px; cursor: default; }
.vk-menu .vk-pin span:hover, .vk-menu.pinned .vk-pin span { color: #ffb347; }
.vk-menu .lil-gui.root { position: static; --width: 300px; --background-color: #0b1215; --title-background-color: #121d21; }
.vk-menu .lil-gui.root > .title { display: none; }
`;

export class DebugMenu {
  private readonly bar = document.createElement('div');
  private readonly says = document.createElement('div');
  private readonly menus: Array<{ word: HTMLElement; panel: HTMLElement; gui: GUI }> = [];
  private open: number | undefined;

  constructor(name: string) {
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.appendChild(style);
    this.bar.className = 'vk-menubar';
    this.bar.hidden = true;
    const title = document.createElement('div');
    title.className = 'vk-name';
    title.textContent = name;
    this.says.className = 'vk-says';
    this.bar.append(title, this.says);
    document.body.appendChild(this.bar);
    // clicking anywhere else shuts whatever is open (unless it has been pinned)
    window.addEventListener('pointerdown', (e) => {
      if (this.open === undefined) return;
      const at = e.target as Node | null;
      const menu = this.menus[this.open];
      if (at && (menu.panel.contains(at) || this.bar.contains(at))) return;
      if (!menu.panel.classList.contains('pinned')) this.shut();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.open !== undefined) this.shut();
    });
  }

  /** How tall the bar is, in pixels: what it takes off the top of the window. */
  static readonly height = 27;

  /** Another word on the bar, and the menu under it: a panel to add controls to. */
  menu(title: string): GUI {
    const index = this.menus.length;
    const word = document.createElement('div');
    word.className = 'vk-word';
    word.textContent = title;
    const panel = document.createElement('div');
    panel.className = 'vk-menu';
    panel.hidden = true;
    const pin = document.createElement('div');
    pin.className = 'vk-pin';
    const pinned = document.createElement('span');
    pinned.textContent = 'pin';
    pinned.title = 'Keep this menu open while the picture is clicked on';
    pinned.addEventListener('click', () => {
      panel.classList.toggle('pinned');
      pinned.textContent = panel.classList.contains('pinned') ? 'pinned' : 'pin';
    });
    pin.appendChild(pinned);
    panel.appendChild(pin);
    const gui = new GUI({ container: panel, title, width: 300 });
    this.bar.insertBefore(word, this.says);
    document.body.appendChild(panel);
    this.menus.push({ word, panel, gui });
    word.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.open === index) this.shut();
      else this.show(index);
    });
    // (with one menu open, running along the bar opens each in turn, as menus do)
    word.addEventListener('pointerenter', () => {
      if (this.open !== undefined && this.open !== index && !this.menus[this.open].panel.classList.contains('pinned'))
        this.show(index);
    });
    return gui;
  }

  private show(index: number): void {
    this.shut();
    const { word, panel } = this.menus[index];
    panel.hidden = false;
    word.classList.add('open');
    // under its word, and never off the right-hand edge of the window
    const left = word.getBoundingClientRect().left;
    panel.style.left = `${Math.max(0, Math.min(left, window.innerWidth - panel.offsetWidth - 4))}px`;
    this.open = index;
  }

  /** Shut whichever menu is open (pinned or not). */
  shut(): void {
    if (this.open === undefined) return;
    const { word, panel } = this.menus[this.open];
    panel.hidden = true;
    panel.classList.remove('pinned');
    const pin = panel.querySelector('.vk-pin span');
    if (pin) pin.textContent = 'pin';
    word.classList.remove('open');
    this.open = undefined;
  }

  /** Put the bar up, or take it (and any menu) away. */
  setShown(shown: boolean): void {
    if (!shown) this.shut();
    this.bar.hidden = !shown;
    // (the game's own panels move down out from under it)
    document.body.classList.toggle('vk-console', shown);
  }

  /** A line of plain words at the right-hand end of the bar: what the camera is doing, say. */
  status(text: string): void {
    if (this.says.textContent !== text) this.says.textContent = text;
  }

  /** Bring every control up to date with what it controls. */
  refresh(): void {
    for (const { gui } of this.menus) gui.controllersRecursive().forEach((c) => c.updateDisplay());
  }

  /** Whether the pointer is over the bar or an open menu (and so not over the picture). */
  holds(target: EventTarget | null): boolean {
    const at = target as Node | null;
    return !!at && (this.bar.contains(at) || this.menus.some((m) => m.panel.contains(at)));
  }
}
