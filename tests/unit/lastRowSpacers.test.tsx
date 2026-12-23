import { render } from '@testing-library/react-native';
import { View } from 'react-native';

import { LastRowSpacers } from '@/components/LastRowSpacers';

test.each([
  [6, 2, 0],
  [7, 2, 1],
  [5, 4, 3],
  [3, 1, 0],
  [0, 2, 0],
])('%i tiles in rows of %i get %i empty cells', async (count, columns, expected) => {
  const { toJSON } = await render(
    <View>
      <LastRowSpacers count={count} columns={columns} style={{ flexGrow: 1 }} />
    </View>,
  );
  const root = toJSON() as unknown as { children: unknown[] | null };
  expect(root.children?.length ?? 0).toBe(expected);
});
