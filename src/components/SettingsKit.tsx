import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { View } from 'react-native';

import { T, Toggle } from './controls';
import { Enter } from './Enter';
import { Glass } from './Glass';
import { Divider } from './rows';

/* Building blocks shared by the Settings sections. */

export function Card({ title, children, index = 1 }: { title?: string; children: ReactNode; index?: number }) {
  return (
    <Enter index={index} style={{ marginBottom: 16 }}>
      <Glass radius={26} style={{ padding: 20 }}>
        {title && <T v="heading" style={{ marginBottom: 12 }}>{title}</T>}
        {children}
      </Glass>
    </Enter>
  );
}

export function Row({ title, hint, right: rawRight, first, stack }: { title: string; hint?: string; right: ReactNode; first?: boolean; stack?: boolean }) {
  // a switch in a row is named by the row's title for screen readers
  const right =
    isValidElement(rawRight) && rawRight.type === Toggle && !(rawRight.props as { label?: string }).label
      ? cloneElement(rawRight as ReactElement<{ label?: string }>, { label: title })
      : rawRight;
  const text = (
    <View style={{ flex: stack ? undefined : 1 }}>
      <T v="body">{title}</T>
      {hint && <T v="caption" style={{ marginTop: 2 }}>{hint}</T>}
    </View>
  );
  return (
    <>
      {!first && <Divider />}
      {stack ? (
        <View style={{ gap: 10, paddingVertical: 12 }}>
          {text}
          {right}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 10 }}>
          {text}
          {right}
        </View>
      )}
    </>
  );
}
