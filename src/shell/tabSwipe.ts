// Lets a screen switch off the phone's swipe-between-tabs (e.g. while editing the layout).
let blocked = false;
export const setTabSwipeBlocked = (b: boolean) => {
  blocked = b;
};
export const isTabSwipeBlocked = () => blocked;
