import { useStorageSlot } from '@docusaurus/theme-common';

function useTabGroupSelection(groupId: string) {
  // Mirrors the storage key Docusaurus `<Tabs groupId>` uses internally.
  const [selectedValue] = useStorageSlot(`docusaurus.tab.${groupId}`);
  return selectedValue;
}

export default useTabGroupSelection;
