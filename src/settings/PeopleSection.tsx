import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { TextInput } from '@/components/TextInput';

import { Button, Chip, IconButton, Segmented, T, Toggle } from '@/components/controls';
import { useConfirm } from '@/components/Confirm';
import { PresetGradient } from '@/components/Background';
import { Card, Row } from '@/components/SettingsKit';
import { nameOf, relativeTime } from '@/ha/format';
import { useAllEntities } from '@/ha/HomeAssistantProvider';
import { setChosenPerson } from '@/people/active';
import { Avatar } from '@/people/Avatar';
import { legacyLook, type HouseholdPerson, type PersonalSettings } from '@/people/household';
import { recognizedNames } from '@/people/match';
import { useHousehold } from '@/people/PersonThemeEngine';
import { useInputStyle } from '@/sheets/EntityPicker';
import { requestSleep } from '@/shell/Screensaver';
import { useDashboards } from '@/state/dashboards';
import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { backgroundPresets, colors, type GlassStyle, type ThemeMode } from '@/theme';

/** sensors that look like a face recognizer's output */
function looksLikeRecognizer(id: string, friendly: string) {
  return /face|recogni|double_take|compreface|person_detect|who/i.test(`${id} ${friendly}`) && /^(sensor|image_processing|event|input_text)\./.test(id);
}

const themeName = (t: ThemeMode | undefined) => (t === 'light' ? 'Light' : t === 'dark' ? 'Dark' : 'System');

/**
 * People & home hub: everyone in the home signs in with their own Home Assistant account and
 * keeps their own look and Home dashboard; the rest of the app is the home's. A home hub shows
 * everyone, with a person switcher and face recognition.
 */
export function PeopleSection() {
  const { settings, raw, update, updateRaw, activePersonId } = useSettings();
  const people = useHousehold();
  const [editing, setEditing] = useState<string | null>(null);
  const patchPerson = (id: string, change: PersonalSettings) => updateRaw({ people: { ...raw.people, [id]: { ...raw.people[id], ...change } } });

  return (
    <>
      <Card title="Home hub">
        <Row
          first
          title="This device is the home hub"
          hint="For a shared tablet on the wall. Everyone in the home appears in a person switcher at the top right of Home, and face recognition can switch to whoever walks up. Phones are personal and always show the signed-in person."
          right={<Toggle value={raw.homeHub} onChange={(v) => updateRaw({ homeHub: v })} label="This device is the home hub" />}
        />
      </Card>

      <Card title="People">
        <T v="caption" style={{ fontSize: 13.5, marginBottom: 10 }}>
          Everyone signs in with their own Home Assistant account. Dashboards, schedules and settings are shared by the whole home; each person keeps their own theme, background, glass, touch settings and Home dashboard. Your own changes in Display & app are saved to you.
        </T>
        {people.length === 0 && (
          <T v="caption" style={{ marginBottom: 10 }}>
            Nobody yet. People appear here once they sign in, or when they&apos;re set up as people with a user in Home Assistant (Settings → People).
          </T>
        )}
        {people.map((x) => (
          <PersonCard
            key={x.id}
            person={x}
            mine={raw.people[x.id] ?? {}}
            you={x.id === raw.accountPersonId}
            showing={x.id === activePersonId}
            hub={raw.homeHub}
            open={editing === x.id}
            onToggle={() => setEditing(editing === x.id ? null : x.id)}
            onChange={(c) => patchPerson(x.id, c)}
            customBackgrounds={settings.customBackgrounds}
          />
        ))}
        {raw.homeHub && activePersonId !== raw.accountPersonId && (
          <Button label="Sleep now (back to the hub's own look)" icon="moon" onPress={requestSleep} />
        )}
      </Card>

      {raw.personThemes.length > 0 && <LegacyPeople people={people} />}

      {raw.homeHub && <FaceRecognition />}
      {!raw.homeHub && settings.personThemesEnabled && (
        <Card title="Faces">
          <T v="caption">Face recognition switches people on the home hub only. Turn on &quot;This device is the home hub&quot; to use it here.</T>
          <Row first title="Switch by who walks up" right={<Toggle value={false} onChange={() => update({ homeHub: true })} />} />
        </Card>
      )}
    </>
  );
}

function PersonCard({
  person: x,
  mine,
  you,
  showing,
  hub,
  open,
  onToggle,
  onChange,
  customBackgrounds,
}: {
  person: HouseholdPerson;
  mine: PersonalSettings;
  you: boolean;
  showing: boolean;
  hub: boolean;
  open: boolean;
  onToggle: () => void;
  onChange: (c: PersonalSettings) => void;
  customBackgrounds: string[];
}) {
  const p = usePalette();
  const input = useInputStyle();
  const { raw } = useSettings();
  const { dashboards, active, duplicateDashboard } = useDashboards();
  const theme = mine.theme ?? raw.theme;
  const backgroundId = mine.backgroundId ?? raw.backgroundId;
  const glass = mine.glassStyle ?? raw.glassStyle;
  const preset = backgroundPresets.find((b) => b.id === backgroundId) ?? backgroundPresets[0];
  const home = mine.dashboardId ? dashboards.find((d) => d.id === mine.dashboardId)?.name : undefined;
  const tags = [you ? 'You' : null, showing && hub ? 'showing now' : null].filter(Boolean).join(' · ');
  return (
    <View style={{ borderRadius: 20, backgroundColor: open ? p.surfaceStrong : p.surfaceSoft, padding: 12, marginBottom: 10, gap: 12 }}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${x.name}${tags ? `, ${tags}` : ''}, ${themeName(theme)} theme, ${preset.name} background, Home dashboard ${home ?? "the household's"}`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
        <Avatar name={x.name} picture={x.picture} />
        <View style={{ flex: 1 }}>
          <T v="body" numberOfLines={1}>
            {x.name}
            {tags ? <T v="caption">{`  ${tags}`}</T> : null}
          </T>
          <T v="caption" numberOfLines={1}>
            {themeName(theme)} · {preset.name} · {glass} · Home: {home ?? "household's"}
          </T>
        </View>
        <View style={{ width: 56, height: 40, borderRadius: 10, overflow: 'hidden' }}>
          <PresetGradient preset={preset} width={56} height={40} />
        </View>
        <IconButton icon={open ? 'chevronUp' : 'chevronDown'} size={44} onPress={onToggle} accessibilityLabel={open ? `Close ${x.name}` : `Edit ${x.name}`} />
      </Pressable>
      {open && (
        <View style={{ gap: 12 }}>
          <T v="section">Theme</T>
          <Segmented<ThemeMode>
            value={theme}
            onChange={(t) => onChange({ theme: t })}
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
          />
          <T v="section">Background</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {backgroundPresets.map((b) => {
              const on = b.id === backgroundId && !mine.customBackgroundUri;
              return (
                <Pressable
                  key={b.id}
                  onPress={() => onChange({ backgroundId: b.id, customBackgroundUri: null })}
                  accessibilityRole="radio"
                  accessibilityLabel={b.name}
                  accessibilityState={{ checked: on }}
                  aria-checked={on}
                  style={{ borderRadius: 14, overflow: 'hidden', borderWidth: 3, borderColor: on ? colors.blue : 'transparent' }}>
                  <PresetGradient preset={b} width={72} height={52} />
                </Pressable>
              );
            })}
            {customBackgrounds.map((u) => {
              const on = mine.customBackgroundUri === u;
              return (
                <Pressable
                  key={u.slice(-40)}
                  onPress={() => onChange({ customBackgroundUri: u })}
                  accessibilityRole="radio"
                  accessibilityLabel="Photo on this device"
                  accessibilityState={{ checked: on }}
                  aria-checked={on}
                  style={{ borderRadius: 14, overflow: 'hidden', borderWidth: 3, borderColor: on ? colors.blue : 'transparent', backgroundColor: p.track }}>
                  <Image source={{ uri: u }} style={{ width: 72, height: 52 }} contentFit="cover" />
                </Pressable>
              );
            })}
          </View>
          {customBackgrounds.length > 0 && <T v="caption">Photos stay on the device they were added on; other devices show the gradient instead.</T>}
          <T v="section">Glass</T>
          <Segmented<GlassStyle>
            value={glass}
            onChange={(g) => onChange({ glassStyle: g })}
            options={[
              { value: 'clear', label: 'Clear' },
              { value: 'regular', label: 'Regular' },
              { value: 'frosted', label: 'Frosted' },
              { value: 'tinted', label: 'Tinted' },
            ]}
          />
          <T v="section">Home dashboard</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="Household's" active={!mine.dashboardId} onPress={() => onChange({ dashboardId: undefined })} />
            {dashboards.map((d) => (
              <Chip key={d.id} label={d.name} active={mine.dashboardId === d.id} onPress={() => onChange({ dashboardId: d.id })} />
            ))}
            <Chip label={`+ ${x.name}'s own (copy of ${active.name})`} onPress={() => onChange({ dashboardId: duplicateDashboard(active.id, `${x.name}'s Home`) })} />
          </View>
          <T v="caption">Their Home dashboard opens on Home for them, on their phone and at the hub. Edit it like any dashboard (pencil on Home).</T>
          {hub && (
            <>
              <T v="section">Face recognition names</T>
              <TextInput
                value={(mine.aliases ?? []).join(', ')}
                onChangeText={(v) => onChange({ aliases: v.split(',').map((a) => a.trim()).filter(Boolean) })}
                placeholder={`Other names the recognizer uses for ${x.name} (comma separated)`}
                accessibilityLabel={`Other names the recognizer uses for ${x.name}`}
                autoCapitalize="none"
                style={input}
              />
              <Button label={showing ? `Showing ${x.name}` : `Show as ${x.name}`} icon="account" onPress={() => setChosenPerson(x.id === raw.accountPersonId ? null : x.id)} />
            </>
          )}
        </View>
      )}
    </View>
  );
}

/** Looks saved before accounts that didn't match anyone's name: link each to an account. */
function LegacyPeople({ people }: { people: HouseholdPerson[] }) {
  const confirm = useConfirm();
  const { raw, updateRaw } = useSettings();
  return (
    <Card title="Saved before accounts">
      <T v="caption" style={{ marginBottom: 10 }}>
        These looks were set up before everyone had their own account. Pick whose each one is, and it becomes theirs.
      </T>
      {raw.personThemes.map((old) => (
        <View key={old.id} style={{ gap: 8, marginBottom: 12 }}>
          <T v="body">{old.name || 'Unnamed look'}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {people.map((a) => (
              <Chip
                key={a.id}
                label={`It's ${a.name}'s`}
                onPress={() =>
                  updateRaw({
                    people: { ...raw.people, [a.id]: { ...raw.people[a.id], ...legacyLook(old) } },
                    personThemes: raw.personThemes.filter((y) => y.id !== old.id),
                  })
                }
              />
            ))}
            <Chip
              label="Delete"
              icon="trash"
              onPress={async () => {
                if (!(await confirm({ title: `Delete ${old.name || 'this look'}?`, message: 'Nobody uses it until it is linked to an account.', confirmLabel: 'Delete' }))) return;
                updateRaw({ personThemes: raw.personThemes.filter((y) => y.id !== old.id) });
              }}
            />
          </View>
        </View>
      ))}
    </Card>
  );
}

/** On the hub: switch to whoever Home Assistant's face recognition sees walk up. */
function FaceRecognition() {
  const { settings, update } = useSettings();
  const all = useAllEntities();
  const [showAll, setShowAll] = useState(false);
  const candidates = Object.values(all).filter((e) => looksLikeRecognizer(e.entity_id, String(e.attributes.friendly_name ?? '')));
  const others = Object.values(all).filter((e) => /^(sensor|image_processing|event)\./.test(e.entity_id) && !candidates.includes(e));
  const source = settings.faceEntity ? all[settings.faceEntity] : undefined;
  const lastSeen = source ? recognizedNames(source.state, source.attributes) : [];
  return (
    <Card title="Faces">
      <T v="caption" style={{ fontSize: 13.5 }}>
        When the hub recognizes someone, it wakes and switches to their look and Home dashboard until the screen sleeps. Anyone it doesn&apos;t recognize gets the hub&apos;s own.
        Recognizing faces happens in Home Assistant: set up face recognition for the camera facing the hub (Frigate 0.16+ face recognition, Double Take or CompreFace), then pick the sensor that reports who it saw. Names are matched to each person&apos;s name and the other names above.
      </T>
      <Row first title="Switch by who walks up" right={<Toggle value={settings.personThemesEnabled} onChange={(v) => update({ personThemesEnabled: v })} label="Switch by who walks up" />} />
      {settings.personThemesEnabled && (
        <View style={{ gap: 10, paddingTop: 6 }}>
          <T v="section">Recognition sensor</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[...candidates, ...(showAll ? others.slice(0, 40) : [])].map((e) => (
              <Chip key={e.entity_id} label={nameOf(e)} active={settings.faceEntity === e.entity_id} onPress={() => update({ faceEntity: e.entity_id })} />
            ))}
            {candidates.length === 0 && !showAll && <T v="caption">No face recognition sensors found.</T>}
            <Chip label={showAll ? 'Fewer' : 'Show all sensors'} onPress={() => setShowAll(!showAll)} />
          </View>
          {source && (
            <T v="caption">
              Last seen: {lastSeen.length ? lastSeen.join(', ') : 'nobody recognized'} · {relativeTime(source.last_updated)}
            </T>
          )}
        </View>
      )}
    </Card>
  );
}
