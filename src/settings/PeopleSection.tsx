import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { Button, Chip, IconButton, Segmented, T, Toggle } from '@/components/controls';
import { useConfirm } from '@/components/Confirm';
import { PresetGradient } from '@/components/Background';
import { Card, Row } from '@/components/SettingsKit';
import { nameOf, relativeTime } from '@/ha/format';
import { useAllEntities } from '@/ha/HomeAssistantProvider';
import { recognizedNames, type PersonProfile } from '@/people/match';
import { useInputStyle } from '@/sheets/EntityPicker';
import { requestSleep } from '@/shell/Screensaver';
import { setActivePerson, useActivePersonId } from '@/state/look';
import { useDashboards } from '@/state/dashboards';
import { useSettings } from '@/state/settings';
import { usePalette } from '@/state/theme';
import { backgroundPresets, colors, type GlassStyle, type ThemeMode } from '@/theme';

const newId = () => `p${Math.random().toString(36).slice(2, 9)}`;

/** sensors that look like a face recognizer's output */
function looksLikeRecognizer(id: string, friendly: string) {
  return /face|recogni|double_take|compreface|person_detect|who/i.test(`${id} ${friendly}`) && /^(sensor|image_processing|event|input_text)\./.test(id);
}

/**
 * Per-person looks: when Home Assistant's face recognition sees someone at the hub, switch to
 * their theme, background and glass until the screen sleeps again.
 */
export function PeopleSection() {
  const confirm = useConfirm();
  const { settings, update } = useSettings();
  const all = useAllEntities();
  const input = useInputStyle();
  const p = usePalette();
  const activeId = useActivePersonId();
  const { dashboards, active, duplicateDashboard } = useDashboards();
  const [editing, setEditing] = useState<string | null>(null);
  const profiles = settings.personThemes;
  const setProfiles = (personThemes: PersonProfile[]) => update({ personThemes });
  const patch = (id: string, change: Partial<PersonProfile>) => setProfiles(profiles.map((x) => (x.id === id ? { ...x, ...change } : x)));
  const candidates = Object.values(all).filter((e) => looksLikeRecognizer(e.entity_id, String(e.attributes.friendly_name ?? '')));
  const others = Object.values(all).filter((e) => /^(sensor|image_processing|event)\./.test(e.entity_id) && !candidates.includes(e));
  const source = settings.faceEntity ? all[settings.faceEntity] : undefined;
  const lastSeen = source ? recognizedNames(source.state, source.attributes) : [];
  const [showAll, setShowAll] = useState(false);

  return (
    <>
      <Card title="Themes by person">
        <T v="caption" style={{ fontSize: 13.5 }}>
          When the hub recognizes someone with a profile, it switches to their theme, background and Home dashboard. Anyone it doesn&apos;t recognize — or who has no profile — gets the household look and layout, which also comes back when the screen sleeps.
          Recognizing faces happens in Home Assistant: set up face recognition for the camera facing the hub (Frigate 0.16+ face recognition, Double Take or
          CompreFace), then pick the sensor that reports who it saw.
        </T>
        <Row first title="Switch themes by who walks up" right={<Toggle value={settings.personThemesEnabled} onChange={(v) => update({ personThemesEnabled: v })} />} />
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

      {settings.personThemesEnabled && (
        <Card title="People">
          {profiles.length === 0 && <T v="caption" style={{ marginBottom: 10 }}>Add a person, then give them a look.</T>}
          {profiles.map((x) => {
            const open = editing === x.id;
            const preset = backgroundPresets.find((b) => b.id === x.backgroundId) ?? backgroundPresets[0];
            return (
              <View key={x.id} style={{ borderRadius: 20, backgroundColor: open ? p.surfaceStrong : p.surfaceSoft, padding: 12, marginBottom: 10, gap: 12 }}>
                <Pressable
                  onPress={() => setEditing(open ? null : x.id)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open }}
                  accessibilityLabel={`${x.name || 'New person'}, ${x.theme} theme, ${preset.name} background`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
                  <View style={{ width: 56, height: 40, borderRadius: 10, overflow: 'hidden' }}>
                    <PresetGradient preset={preset} width={56} height={40} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <T v="body">{x.name || 'New person'}</T>
                    <T v="caption">
                      {x.theme === 'system' ? 'System' : x.theme === 'light' ? 'Light' : 'Dark'} · {preset.name} · {x.glassStyle}
                      {x.dashboardId ? ` · ${dashboards.find((d) => d.id === x.dashboardId)?.name ?? 'dashboard'}` : ''}
                      {activeId === x.id ? ' · showing now' : ''}
                    </T>
                  </View>
                  <IconButton icon={open ? 'chevronUp' : 'chevronDown'} size={40} onPress={() => setEditing(open ? null : x.id)} accessibilityLabel={open ? 'Collapse' : 'Edit'} />
                </Pressable>
                {open && (
                  <View style={{ gap: 12 }}>
                    <TextInput value={x.name} onChangeText={(name) => patch(x.id, { name })} placeholder="Name" accessibilityLabel="Name" style={input} />
                    <TextInput
                      value={x.aliases.join(', ')}
                      onChangeText={(v) => patch(x.id, { aliases: v.split(',').map((a) => a.trim()).filter(Boolean) })}
                      placeholder="Other names the recognizer uses (comma separated)"
                      accessibilityLabel="Other names the recognizer uses"
                      autoCapitalize="none"
                      style={input}
                    />
                    <T v="section">Theme</T>
                    <Segmented<ThemeMode>
                      value={x.theme}
                      onChange={(theme) => patch(x.id, { theme })}
                      options={[
                        { value: 'system', label: 'System' },
                        { value: 'light', label: 'Light' },
                        { value: 'dark', label: 'Dark' },
                      ]}
                    />
                    <T v="section">Background</T>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                      {backgroundPresets.map((b) => {
                        const on = b.id === x.backgroundId && !x.customBackgroundUri;
                        return (
                          <Pressable
                            key={b.id}
                            onPress={() => patch(x.id, { backgroundId: b.id, customBackgroundUri: null })}
                            accessibilityRole="radio"
                            accessibilityLabel={b.name}
                            accessibilityState={{ checked: on }}
                            aria-checked={on}
                            style={{ borderRadius: 14, overflow: 'hidden', borderWidth: 3, borderColor: on ? colors.blue : 'transparent' }}>
                            <PresetGradient preset={b} width={72} height={52} />
                          </Pressable>
                        );
                      })}
                      {settings.customBackgrounds.map((u) => {
                        const on = x.customBackgroundUri === u;
                        return (
                          <Pressable
                            key={u.slice(-40)}
                            onPress={() => patch(x.id, { customBackgroundUri: u })}
                            accessibilityRole="radio"
                            accessibilityLabel="Your photo"
                            accessibilityState={{ checked: on }}
                            aria-checked={on}
                            style={{ borderRadius: 14, overflow: 'hidden', borderWidth: 3, borderColor: on ? colors.blue : 'transparent', backgroundColor: p.track }}>
                            <Image source={{ uri: u }} style={{ width: 72, height: 52 }} contentFit="cover" />
                          </Pressable>
                        );
                      })}
                    </View>
                    <T v="section">Home dashboard</T>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      <Chip label="Household's" active={!x.dashboardId} onPress={() => patch(x.id, { dashboardId: undefined })} />
                      {dashboards.map((d) => (
                        <Chip key={d.id} label={d.name} active={x.dashboardId === d.id} onPress={() => patch(x.id, { dashboardId: d.id })} />
                      ))}
                      <Chip
                        label={`+ ${x.name ? `${x.name}'s` : 'Their'} own (copy of current)`}
                        onPress={() => patch(x.id, { dashboardId: duplicateDashboard(active.id, `${x.name || 'Personal'}'s Home`) })}
                      />
                    </View>
                    <T v="caption">Their layout shows on the Home tab while they&apos;re at the hub. Edit it like any dashboard (pencil on Home).</T>
                    <T v="section">Glass</T>
                    <Segmented<GlassStyle>
                      value={x.glassStyle}
                      onChange={(glassStyle) => patch(x.id, { glassStyle })}
                      options={[
                        { value: 'clear', label: 'Clear' },
                        { value: 'regular', label: 'Regular' },
                        { value: 'frosted', label: 'Frosted' },
                        { value: 'tinted', label: 'Tinted' },
                      ]}
                    />
                    <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                      <Button
                        label={activeId === x.id ? 'Back to household look' : 'Try it now'}
                        icon="sparkles"
                        onPress={() => setActivePerson(activeId === x.id ? null : x.id)}
                      />
                      <Button
                        label="Remove"
                        kind="danger"
                        icon="trash"
                        onPress={async () => {
                          if (!(await confirm({ title: `Remove ${x.name || 'this person'}?`, message: 'Their theme and dashboard choice are deleted. Faces aren\'t stored here, so nothing else changes.', confirmLabel: 'Remove' }))) return;
                          if (activeId === x.id) setActivePerson(null);
                          setProfiles(profiles.filter((y) => y.id !== x.id));
                        }}
                      />
                    </View>
                  </View>
                )}
              </View>
            );
          })}
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <Button
              label="Add person"
              icon="plus"
              kind="primary"
              onPress={() => {
                const id = newId();
                setProfiles([...profiles, { id, name: '', aliases: [], theme: settings.theme, backgroundId: settings.backgroundId, customBackgroundUri: null, glassStyle: settings.glassStyle }]);
                setEditing(id);
              }}
            />
            {activeId && <Button label="Sleep now (resets the look)" icon="moon" onPress={requestSleep} />}
          </View>
        </Card>
      )}
    </>
  );
}
