/**
 * Haus Marks' own push notifications, without the Home Assistant app: each phone or tablet
 * gets an Expo push token and keeps it in a Home Assistant text helper
 * (input_text.haus_marks_push_<device>); Home Assistant automations send to every such
 * helper through a `rest_command` that posts to Expo's push service, which delivers through
 * Firebase Cloud Messaging. Pure; tested in tests/push.test.mjs.
 */

/** the detection-alert target meaning "every Haus Marks device" */
export const HAUS_MARKS_TARGET = 'haus_marks';
export const PUSH_PREFIX = 'haus_marks_push_';
export const PUSH_COMMAND = 'haus_marks_push';
/** Android notification channel for camera alerts */
export const ALERT_CHANNEL = 'camera-alerts';

/** Creation name; Home Assistant makes input_text.haus_marks_push_<device> from it. */
export const pushHelperName = (device: string) => `Haus Marks push ${device.replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim() || 'device'}`;

export const isPushToken = (s: string | undefined | null) => !!s && /^Expo(nent)?PushToken\[.+\]$/.test(s);

export const pushDevices = (entityIds: string[]) => entityIds.filter((id) => id.startsWith(`input_text.${PUSH_PREFIX}`)).sort();

/** Turns the helper's entity id into a readable device name: "Pixel 9". */
export const pushDeviceName = (entityId: string) =>
  entityId
    .slice(`input_text.${PUSH_PREFIX}`.length)
    .split('_')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');

/** configuration.yaml lines for the push command (Home Assistant only creates rest_command from YAML). */
export const PUSH_YAML = `rest_command:
  ${PUSH_COMMAND}:
    url: https://exp.host/--/api/v2/push/send
    method: post
    content_type: application/json
    payload: "{{ messages | to_json }}"
`;

/** Templates (Jinja expressions, no braces) for one alert. */
export interface PushText {
  title: string;
  body: string;
  /** opened when the notification is tapped, e.g. glasshouse://cameras?open=… */
  link?: string;
  /** a key that replaces an earlier alert from the same camera */
  tag?: string;
}

/**
 * The rest_command call that sends to every Haus Marks device registered in Home Assistant.
 * The device list is read when the automation runs, so adding a device never needs the
 * automations rewritten.
 */
export function pushAction(text: PushText): Record<string, unknown> {
  const msg = [
    `'to': s.state`,
    `'title': ${text.title}`,
    `'body': ${text.body}`,
    `'channelId': '${ALERT_CHANNEL}'`,
    `'priority': 'high'`,
    `'sound': 'default'`,
    `'ttl': 600`,
    `'data': {'url': ${JSON.stringify(text.link ?? '')}${text.tag ? `, 'tag': ${JSON.stringify(text.tag)}` : ''}}`,
  ].join(', ');
  return {
    action: `rest_command.${PUSH_COMMAND}`,
    continue_on_error: true,
    data: {
      messages:
        `{% set ns = namespace(m=[]) %}` +
        `{% for s in states.input_text if s.object_id.startswith('${PUSH_PREFIX}') and s.state.startswith('Expo') %}` +
        `{% set ns.m = ns.m + [{${msg}}] %}` +
        `{% endfor %}{{ ns.m }}`,
    },
  };
}

/** A plain-text value as a Jinja string literal. */
export const jinjaString = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** "glasshouse://cameras?open=camera.x" or "hausmarks://…" → "/cameras?open=camera.x" */
export function routeFor(url: unknown): string | null {
  if (typeof url !== 'string' || !url) return null;
  const m = /^[a-z][a-z0-9+.-]*:\/\/(.*)$/i.exec(url);
  const path = m ? m[1] : url;
  return path.startsWith('/') ? path : `/${path}`;
}
