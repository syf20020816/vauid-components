/**
 * 菜单类组件（dropdown / select / trigger）键盘导航共享工具。
 * 仅做纯下标计算，不耦合 React，供三处菜单复用。
 */

/** 收集可导航（非 disabled）选项的下标 */
export function collectEnabledIndexes(
  count: number,
  isDisabled: (index: number) => boolean,
): number[] {
  const indexes: number[] = [];
  for (let i = 0; i < count; i += 1) {
    if (!isDisabled(i)) indexes.push(i);
  }
  return indexes;
}

/**
 * 在可导航选项间移动高亮（首尾循环）。
 * @param indexes 可导航下标集合
 * @param current 当前高亮下标（null 表示尚未高亮）
 * @param offset 移动方向：1 向下 / -1 向上
 * @returns 下一个高亮下标；无可用选项时返回 -1
 */
export function moveHighlight(
  indexes: number[],
  current: number | null,
  offset: 1 | -1,
): number {
  if (indexes.length === 0) return -1;
  // 尚未高亮（或高亮项已不可导航）时：向下取第一个，向上取最后一个
  if (current === null || indexes.indexOf(current) === -1) {
    return offset === 1 ? indexes[0] : indexes[indexes.length - 1];
  }
  const pos = indexes.indexOf(current);
  const nextPos = (pos + offset + indexes.length) % indexes.length;
  return indexes[nextPos];
}
