import { useStorageSlot } from '@docusaurus/theme-common';

function useTabGroupSelection(groupId: string) {
  // The docs save the selected tab of each `<Tabs groupId>` under this key.
  const [selectedValue] = useStorageSlot(`docusaurus.tab.${groupId}`);
  return selectedValue;
}

export default useTabGroupSelection;
