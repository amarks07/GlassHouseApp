/**
 * Haus Marks on the car screen (Android Auto). The car library starts the app's JavaScript when
 * the car opens Haus Marks, even with the phone locked, and calls `didConnect`; the screens are
 * Google's templates, filled in from ./model.
 */
import { HybridAutoPlay, ListTemplate, MessageTemplate, type DefaultRow, type SingleSection, type TextRow } from '@iternio/react-native-auto-play';

import { CarLink } from './link';
import { homeRows, menuRows, menuTitle, problemRow, type CarAction, type CarCall, type CarIcon, type CarMenu, type CarRow } from './model';

const ICONS: Record<CarIcon, number> = {
  garage: require('@/assets/images/car/garage.png'),
  lock: require('@/assets/images/car/lock.png'),
  unlock: require('@/assets/images/car/unlock.png'),
  shield: require('@/assets/images/car/shield.png'),
  home: require('@/assets/images/car/home.png'),
  moon: require('@/assets/images/car/moon.png'),
  power: require('@/assets/images/car/power.png'),
  offline: require('@/assets/images/car/offline.png'),
};
/** reads on both the dark and the light car templates; "default" lets the car pick black or white */
const ATTENTION = '#e07800';

const quiet = (p: Promise<unknown> | undefined) => void p?.catch(() => {});
const back = () => quiet(HybridAutoPlay.popTemplate());

class CarSession {
  private link = new CarLink(() => this.refresh());
  private root: ListTemplate;
  private menu: { kind: CarMenu; list: ListTemplate } | null = null;
  /** what each list last showed, so unrelated Home Assistant updates don't redraw the car */
  private shown = new Map<ListTemplate, string>();

  constructor() {
    // no sections yet = the car's own loading spinner
    this.root = new ListTemplate({ title: { text: 'Haus Marks' }, headerActions: { android: { startHeaderAction: { type: 'appIcon' } } } });
    quiet(this.root.setRootTemplate());
    void this.link.start();
  }

  stop() {
    this.link.stop();
    this.shown.clear();
  }

  private refresh() {
    const { store, problem, busy } = this.link;
    if (problem === 'rejected' || (!store.isLoaded() && problem)) this.show(this.root, [problemRow(problem, busy)]);
    else if (store.isLoaded()) this.show(this.root, homeRows(this.link.home()));
    if (this.menu) this.show(this.menu.list, menuRows(this.link.home(), this.menu.kind));
  }

  private show(list: ListTemplate, rows: CarRow[]) {
    const key = JSON.stringify(rows);
    if (this.shown.get(list) === key) return;
    this.shown.set(list, key);
    quiet(list.updateSections(this.section(rows)));
  }

  private section(rows: CarRow[]): SingleSection<ListTemplate> {
    return {
      type: 'default',
      items: rows.map((r): DefaultRow<ListTemplate> | TextRow => {
        const base = {
          title: { text: r.title },
          detailedText: { text: r.detail },
          image: { type: 'asset' as const, image: ICONS[r.icon], color: r.attention ? ATTENTION : 'default' },
        };
        const { action } = r;
        if (!action) return { type: 'text', ...base };
        return { type: 'default', ...base, browsable: action.kind === 'menu', onPress: () => this.run(action) };
      }),
    };
  }

  private run(a: CarAction) {
    switch (a.kind) {
      case 'call':
        return void this.call(a.call);
      case 'menu':
        return this.openMenu(a.menu);
      case 'retry':
        return void this.link.start();
      case 'ask': {
        const button = (i: 0 | 1) => ({
          type: 'text' as const,
          title: a.choices[i].label,
          onPress: () => {
            back();
            const { call } = a.choices[i];
            if (call) void this.call(call);
          },
        });
        const ask = new MessageTemplate({
          title: { text: a.title },
          message: { text: a.message },
          headerActions: { android: { startHeaderAction: { type: 'back', onPress: back } } },
          actions: { android: [button(0), button(1)] },
        });
        return quiet(ask.push());
      }
    }
  }

  private openMenu(kind: CarMenu) {
    const home = this.link.home();
    const rows = menuRows(home, kind);
    const list: ListTemplate = new ListTemplate({
      title: { text: menuTitle(home, kind) },
      headerActions: { android: { startHeaderAction: { type: 'back', onPress: back } } },
      sections: this.section(rows),
      onPopped: () => {
        this.shown.delete(list);
        if (this.menu?.list === list) this.menu = null;
      },
    });
    this.shown.set(list, JSON.stringify(rows));
    this.menu = { kind, list };
    quiet(list.push());
  }

  private async call(c: CarCall) {
    try {
      await this.link.call(c);
    } catch {
      const alarm = c.domain === 'alarm_control_panel' && !c.data.code;
      const failed = new MessageTemplate({
        title: { text: "That didn't work" },
        message: { text: alarm ? 'Home Assistant refused. If your alarm needs a code, save it in Haus Marks on your phone: Security, Camera alerts.' : "Home Assistant didn't accept that. Check your signal and try again." },
        headerActions: { android: { startHeaderAction: { type: 'back', onPress: back } } },
        actions: { android: [{ type: 'text', title: 'OK', onPress: back }] },
      });
      quiet(failed.push());
    }
  }
}

let session: CarSession | null = null;

/** Call once at startup, outside React. Runs right away if a car is already connected. */
export function registerCar(): void {
  HybridAutoPlay.addListener('didConnect', () => {
    session?.stop();
    session = new CarSession();
  });
  HybridAutoPlay.addListener('didDisconnect', () => {
    session?.stop();
    session = null;
  });
}
