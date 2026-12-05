import RcTrigger from "@rc-component/trigger";
import "@rc-component/trigger/assets/index.css";
import { Button } from "../button";
import { Icon } from "../svg";
import { useCls } from "../std/hooks/cls";
import "./index.scss";
import type { Option } from "./types";
import {
  useState,
  useMemo,
  useEffect,
  useRef,
  type ReactNode,
  type MouseEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import type { FnReturn } from "../std";
import { getPopupContainer, builtinPlacements } from "./config";
import { collectEnabledIndexes, moveHighlight } from "./menuKeyboard";

export interface TriggerProps {
  prefix?: ReactNode;
  options?: Option[];
  /** 当前选中的值（受控模式），不传则使用内部状态（非受控模式） */
  value?: string | number;
  /** 触发器方向：横向（默认）/ 纵向 */
  direction?: "horizontal" | "vertical";
  showLabel?: boolean;
  ellipsis?: boolean;
  placeholder?: string;
  maxLength?: number;
  /** 按下态（aria-pressed 透传给触发按钮，表达工具按钮的选中语义） */
  pressed?: boolean;
  styles?: {
    icon?: React.CSSProperties;
    trigger?: React.CSSProperties;
    button?: React.CSSProperties;
    dropdown?: React.CSSProperties;
  };
  classNames?: {
    trigger?: string;
    icon?: string;
    button?: string;
    dropdown?: string;
  };
  onChange?: (value: string | number) => FnReturn<void>;
  onClick?: (e: MouseEvent<HTMLElement>) => FnReturn<void>;
}

/** 下拉项内部 props：Trigger 注入内部点击处理（必填），其余沿用 Option */
type DropdownItemProps = Option & {
  /** Trigger 内部处理：关闭下拉 + 状态更新 + onChange；仅在切换时更新状态 */
  onInternalClick: (
    value: string | number,
    e: MouseEvent<HTMLElement>,
    isSwitch: boolean,
  ) => void;
  /** 键盘导航高亮态 */
  keyboardActive?: boolean;
  /** React 19：函数组件 ref 可作为普通 prop 接收，用于键盘导航时聚焦下拉项 */
  ref?: React.Ref<HTMLDivElement>;
};

/** 下拉项：选中态加 `active` 类以区分背景色；danger 红色强调；disabled 不可点击；suffix 推到尾部 */
const DropdownItem = ({
  icon,
  label,
  value,
  active,
  disabled,
  danger,
  suffix,
  onClick,
  onSelect,
  onInternalClick,
  keyboardActive,
  ref,
}: DropdownItemProps) => {
  const { cls, vcls } = useCls([
    "dropdown-item",
    active && "active",
    disabled && "disabled",
    danger && "danger",
    keyboardActive && "keyboard",
  ]);
  return (
    // 键盘导航采用"焦点落在下拉项"的漫游模式，tabIndex=-1 仅允许脚本聚焦
    <div
      ref={ref}
      className={cls}
      role="menuitem"
      tabIndex={-1}
      aria-disabled={disabled || undefined}
      onClick={(e) => {
        if (disabled) return;
        // 内部处理：关闭下拉、状态更新、onChange
        onInternalClick(value, e, !active);
        // 用户回调：每次点击都触发
        onClick?.(value, e);
        // 用户回调：仅切换时触发（已选中不触发）
        if (!active) {
          onSelect?.(value, e);
        }
      }}
    >
      {icon}
      {label}
      {suffix && <span className={vcls("suffix")}>{suffix}</span>}
    </div>
  );
};

export const Trigger = ({
  prefix,
  options,
  value: controlledValue,
  direction = "horizontal",
  showLabel = true,
  placeholder = "Select",
  pressed,
  styles,
  classNames,
  maxLength = 6,
  ellipsis = true,
  onChange,
  onClick,
}: TriggerProps) => {
  const [open, setOpen] = useState(false);
  const [internalValue, setInternalValue] = useState<string | number | undefined>();
  /** 键盘导航高亮的选项下标（仅键盘操作时维护，鼠标路径不受影响） */
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLDivElement | null>>([]);
  /** 标记"打开/移动高亮后需要把 DOM 焦点移到当前高亮项"（键盘打开/移动时置位） */
  const pendingItemFocusRef = useRef(false);

  // 非受控模式下，options 异步加载后自动选中第一个（渲染时派生，避免 effect 级联渲染）
  const currentValue = controlledValue ?? internalValue ?? options?.[0]?.value;

  const { cls, vcls } = useCls(
    ["toggle-trigger", `toggle-trigger--${direction}`],
    classNames?.trigger,
  );

  const label = useMemo(() => {
    const matched =
      options?.find(({ value }) => value === currentValue)?.label ||
      options?.[0]?.label ||
      placeholder;
    // ellipsis 仅对纯字符串生效，其他 ReactNode 原样返回
    if (typeof matched !== "string") return matched;
    if (!ellipsis || matched.length <= maxLength) return matched;
    return `${matched.slice(0, maxLength)}...`;
  }, [options, currentValue, ellipsis, maxLength, placeholder]);

  const enabledIndexes = () =>
    collectEnabledIndexes(options?.length ?? 0, (i) => !!options?.[i]?.disabled);

  const handleItemClick = (
    selectedValue: string | number,
    e: MouseEvent,
    isSwitch: boolean,
  ) => {
    e.stopPropagation();
    setOpen(false);
    setActiveIndex(null);
    // 仅切换时更新状态与触发 onChange
    if (isSwitch) {
      if (controlledValue === undefined) {
        setInternalValue(selectedValue);
      }
      onChange?.(selectedValue);
    }
  };

  /** 键盘打开菜单：设置初始高亮并等待渲染后把焦点移入下拉项 */
  const openWithKeyboard = (initialIndex: number) => {
    if (initialIndex < 0) return;
    pendingItemFocusRef.current = true;
    setActiveIndex(initialIndex);
    setOpen(true);
  };

  /** 关闭菜单并把焦点还给触发按钮 */
  const closeAndRefocus = () => {
    if (!open) return;
    setOpen(false);
    setActiveIndex(null);
    buttonRef.current?.focus();
  };

  /** 在非 disabled 选项间移动键盘高亮 */
  const moveActive = (offset: 1 | -1) => {
    const next = moveHighlight(enabledIndexes(), activeIndex, offset);
    if (next >= 0) {
      pendingItemFocusRef.current = true;
      setActiveIndex(next);
    }
  };

  /** 键盘选中当前高亮项：与下拉项点击语义完全一致 */
  const selectActive = (e: ReactKeyboardEvent) => {
    const option = activeIndex != null ? options?.[activeIndex] : undefined;
    if (!option || option.disabled) return;
    const event = e as unknown as MouseEvent<HTMLElement>;
    handleItemClick(option.value, event, option.value !== currentValue);
    // 用户回调：每次点击都触发
    option.onClick?.(option.value, event);
    // 用户回调：仅切换时触发（已选中不触发）
    if (option.value !== currentValue) {
      option.onSelect?.(option.value, event);
    }
  };

  // 触发器键盘处理：焦点通常在内层 Button 上，事件冒泡到外层容器统一处理
  const handleTriggerKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const enabled = enabledIndexes();
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (!open) openWithKeyboard(enabled[0] ?? -1);
        else moveActive(1);
        break;
      case "ArrowUp":
        e.preventDefault();
        if (!open) openWithKeyboard(enabled[enabled.length - 1] ?? -1);
        else moveActive(-1);
        break;
      case "Enter":
      case " ":
        if (!open) {
          e.preventDefault();
          // 初始高亮：当前选中项（不可导航时回退到第一个可导航项）
          const selectedIndex = options?.findIndex(
            (o) => o.value === currentValue && !o.disabled,
          );
          openWithKeyboard(
            selectedIndex != null && selectedIndex >= 0
              ? selectedIndex
              : enabled[0] ?? -1,
          );
        } else if (activeIndex != null) {
          e.preventDefault();
          selectActive(e);
        }
        break;
      case "Escape":
        // Esc 关闭已由 RcTrigger 全局处理，这里只负责把焦点还给触发按钮
        closeAndRefocus();
        break;
      default:
        break;
    }
  };

  // 菜单打开期间焦点在下拉项内，事件冒泡到容器统一处理
  const handleMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        moveActive(1);
        break;
      case "ArrowUp":
        e.preventDefault();
        moveActive(-1);
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        selectActive(e);
        break;
      case "Escape":
        closeAndRefocus();
        break;
      default:
        break;
    }
  };

  // 键盘打开/移动高亮后，把 DOM 焦点同步到当前高亮项（原生聚焦自动滚入可视区）
  useEffect(() => {
    if (!open || !pendingItemFocusRef.current || activeIndex == null) return;
    const el = itemRefs.current[activeIndex];
    if (el) {
      el.focus();
      pendingItemFocusRef.current = false;
    }
  }, [open, activeIndex]);

  const popup = (
    <div
      className={vcls("dropdown")}
      style={styles?.dropdown}
      role="menu"
      tabIndex={-1}
      onKeyDown={handleMenuKeyDown}
    >
      {options?.map(({ icon, label, value, disabled, danger, suffix, onClick, onSelect }, index) => (
        <DropdownItem
          key={value}
          icon={icon}
          label={label}
          value={value}
          active={value === currentValue}
          disabled={disabled}
          danger={danger}
          suffix={suffix}
          keyboardActive={activeIndex === index}
          ref={(el: HTMLDivElement | null) => {
            itemRefs.current[index] = el;
          }}
          onClick={onClick}
          onSelect={onSelect}
          onInternalClick={handleItemClick}
        />
      ))}
    </div>
  );

  return (
    <RcTrigger
      popup={options && options.length > 0 ? popup : null}
      action={["click"]}
      popupPlacement="bottomLeft"
      builtinPlacements={builtinPlacements}
      getPopupContainer={getPopupContainer}
      popupVisible={open}
      onOpenChange={setOpen}
    >
      <div className={cls} style={styles?.trigger} onKeyDown={handleTriggerKeyDown}>
        <Button
          ref={buttonRef}
          icon={prefix}
          className={vcls("button")}
          style={styles?.button}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-pressed={pressed}
          onClick={(e) => {
            // 阻断冒泡避免外层业务误响应；RcTrigger 的 click action 被阻断，
            // 由这里手动切换开关（popupVisible 受控，外部点击关闭仍走 onOpenChange）
            e.stopPropagation();
            e.preventDefault();
            setOpen((v) => !v);
            onClick?.(e);
          }}
        >
          {(showLabel && label) ?? placeholder}
        </Button>
        <div className={vcls("icon")} style={styles?.icon}>
          <Icon.Arrow
            height={16}
            width={16}
            strokeWidth={2}
            style={{
              transform: direction === "vertical" ? "none" : "rotate(90deg)",
            }}
          />
        </div>
      </div>
    </RcTrigger>
  );
};
