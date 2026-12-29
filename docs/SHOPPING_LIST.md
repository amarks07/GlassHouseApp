# The household shopping list

A Haus Marks app (`public/apps/shopping-list/`) for one list everyone in the home shares. The list is
Home Assistant's own to-do list `todo.shopping_list`, so phones, wall displays and voice assistants all see
the same items, live. HausMarks recipes can add a recipe's
ingredients to it.

It needs a Haus Marks version with `subscribeTodo` in the app SDK (after 2.3.3).

## Set up the list

1. **Home Assistant:** Settings → Devices & services → Add integration → **Shopping list**. This makes
   `todo.shopping_list`.
2. Copy `public/apps/shopping-list/` to `/config/www/glass-apps/shopping-list/`. If `www` is new, restart
   Home Assistant once.
3. **Haus Marks:** Settings → Apps → Add an app → From a link:
   `http://<your Home Assistant>:8123/local/glass-apps/shopping-list/glasshouse-app.json`
4. It can be a tab, or a dashboard tile (edit a dashboard → Add widget → App widget).

Paste several lines into the box to add several items at once.

## Let recipes add to it

HausMarks recipes runs on claude.ai, so it reaches Home Assistant through a Claude connector.

1. Expose the list: Settings → Voice assistants → Expose → **Shopping list**.
2. Add the **Model Context Protocol Server** integration. Home Assistant must be reachable from the internet over https.
3. In Claude: Settings → Connectors → Add custom connector. Name it exactly **Home Assistant**. For the URL, use
   `https://<your public address>/api/mcp/assist`. That address offers only the entities exposed to voice
   assistants. The main `/api/mcp` address can also offer full control of Home Assistant.
4. In a recipe, choose **Add to shopping list**. Claude may ask you to allow it.

See [Home Assistant's guide](https://www.home-assistant.io/integrations/mcp_server/) for steps 2 and 3.
