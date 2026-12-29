/**
 * The household shopping list, shared by the full page and the dashboard tile.
 * The list itself is Home Assistant's to-do list todo.shopping_list, so every phone and wall display,
 * voice assistants, and HausMarks recipes all add to the same one.
 */
(function () {
  'use strict';
  var LIST = 'todo.shopping_list';
  var listeners = [];
  var items = null; // null until Home Assistant has sent the list
  var wanted = {}; // uid → status shown while Home Assistant catches up
  var demo = false;

  function emit() {
    var shown = items && items.map(function (i) { return Object.assign({}, i, { status: wanted[i.uid] || i.status }); });
    listeners.forEach(function (l) { l(shown); });
  }
  /** Calls back as soon as the list is known. */
  function emitted(cb) {
    if (items) return cb();
    var l = function () { listeners = listeners.filter(function (x) { return x !== l; }); cb(); };
    listeners.push(l);
  }
  function call(service, data) {
    return GlassHouse.callService('todo', service, Object.assign({ entity_id: LIST }, data));
  }

  /** What people paste or type: one item per line, without bullets, numbering or empty lines. */
  function parse(text) {
    return String(text).split(/\r?\n/).map(function (l) { return l.replace(/^\s*(?:[-*•▢☐]\s+|\d+[.)]\s+)/, '').trim().slice(0, 255); }).filter(Boolean);
  }

  window.ShoppingList = {
    parse: parse,
    onChange: function (cb) { listeners.push(cb); },
    /** Resolves with the Haus Marks context; rejects with a sentence to show. */
    start: function () {
      return GlassHouse.ready().then(function (ctx) {
        demo = ctx.demo;
        if (demo) {
          items = ['Milk', 'Eggs', 'Sourdough bread', '2 lemons', 'Coffee beans'].map(function (s, i) { return { uid: 'demo' + i, summary: s, status: i === 4 ? 'completed' : 'needs_action' }; });
          emit();
          return ctx;
        }
        // Haus Marks may still be connecting to Home Assistant: ask again until the list has come.
        var got = function (next) { items = next; wanted = {}; emit(); };
        var open = function () {
          var off = GlassHouse.subscribeTodo(LIST, got);
          return off.ready.then(function () { return new Promise(function (r) { setTimeout(r, 4000); emitted(r); }); }).then(function () {
            if (items) return;
            return off().then(open);
          });
        };
        return open().then(
          function () { return ctx; },
          function (e) {
            if (/unknown request/.test(e.message)) throw new Error('This list needs a newer version of Haus Marks. Update the app, then open it again.');
            if (/not found/i.test(e.message)) throw new Error('There is no shopping list in Home Assistant yet.\nIn Home Assistant, open Settings, then Devices & services, choose Add integration and pick Shopping list. Then open this again.');
            throw new Error('The shopping list could not be opened: ' + e.message);
          }
        );
      });
    },
    /** Adds in order. Rejects with { message, left } where left are the items that weren't added. */
    add: function (names) {
      if (demo) {
        items = items.concat(names.map(function (s, i) { return { uid: 'demo' + Date.now() + i, summary: s, status: 'needs_action' }; }));
        emit();
        return Promise.resolve();
      }
      return names.reduce(function (p, name, i) {
        return p.then(function () {
          return call('add_item', { item: name }).catch(function (e) { throw { message: e.message, left: names.slice(i) }; });
        });
      }, Promise.resolve());
    },
    toggle: function (item) {
      var status = item.status === 'completed' ? 'needs_action' : 'completed';
      wanted[item.uid] = status;
      emit();
      if (demo) return Promise.resolve();
      return call('update_item', { item: item.uid, status: status }).catch(function (e) { delete wanted[item.uid]; emit(); throw e; });
    },
    remove: function (item) {
      if (demo) { items = items.filter(function (i) { return i.uid !== item.uid; }); emit(); return Promise.resolve(); }
      return call('remove_item', { item: item.uid });
    },
    clearBought: function () {
      if (demo) { items = items.filter(function (i) { return (wanted[i.uid] || i.status) !== 'completed'; }); emit(); return Promise.resolve(); }
      return call('remove_completed_items', {});
    },
    /** One list row. Reused by uid so a tap or keyboard focus survives updates. */
    row: function (item, onError, withRemove) {
      var li = document.createElement('li');
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'item';
      b.setAttribute('role', 'checkbox');
      var tick = document.createElement('span');
      tick.className = 'tick';
      tick.setAttribute('aria-hidden', 'true');
      var name = document.createElement('span');
      name.className = 'name';
      b.append(tick, name);
      li.append(b);
      var x;
      if (withRemove) {
        x = document.createElement('button');
        x.type = 'button';
        x.className = 'x';
        x.textContent = '×';
        x.onclick = function () { ShoppingList.remove(li.item).catch(onError); };
        li.append(x);
      }
      b.onclick = function () { ShoppingList.toggle(li.item).catch(onError); };
      li.update = function (it) {
        li.item = it;
        name.textContent = it.summary;
        b.setAttribute('aria-checked', String(it.status === 'completed'));
        if (x) x.setAttribute('aria-label', 'Remove ' + it.summary);
      };
      li.update(item);
      return li;
    },
    /** Puts rows for `list` in `ul`, keeping the ones already there. */
    fill: function (ul, list, onError, withRemove) {
      var have = {};
      Array.prototype.forEach.call(ul.children, function (li) { have[li.item.uid] = li; });
      list.forEach(function (it, i) {
        var li = have[it.uid];
        if (li) { li.update(it); delete have[it.uid]; } else li = ShoppingList.row(it, onError, withRemove);
        if (ul.children[i] !== li) ul.insertBefore(li, ul.children[i] || null);
      });
      Object.keys(have).forEach(function (k) { have[k].remove(); });
    },
  };
})();
