import RcTrigger from "@rc-component/trigger";
import "@rc-component/trigger/assets/index.css";
import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type MouseEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { useCls } from "../std/hooks/cls";
import { getPopupContainer, builtinPlacements } from "../trigger/config";
import { collectEnabledIndexes, moveHighlight } from "../trigger/menuKeyboard";
import type { Option } from "../trigger/types";
import "./index.scss";

export interface SelectProps
  extends Omit<HTMLAttributes<HTMLDivElement>, "onChange"> {
  /** 受控选中值 */
  value?: string | number;
  /** 非受控默认值 */
  defaultValue?: string | number;
  /** 选项列表，复用 Trigger 统一的 Option 类型 */
  options: Option[];
  /** 选中变化回调（仅切换选中时触发） */
  onChange?: (value: string | number, option: Option) => void;
  placeholder?: string;
  disabled?: boolean;
  classNames?: {
    trigger?: string;
    dropdown?: string;
    option?: string;
  };
}

/** 菜单项内部 props：Select 注入选中态与点击处理（useCls 需在组件顶层调用，故抽为独立组件） */
type SelectItemProps = {
  option: Option;
  active: boolean;
  className?: string;
  onClick: (e: MouseEvent<HTMLElement>) => void;
  /** 键盘导航高亮态 */
  keyboardActive?: boolean;
  /** React 19：函数组件 ref 可作为普通 prop 接收，用于键盘导航时聚焦选项 */
  ref?: React.Ref<HTMLDivElement>;
};

/** 菜单项：样式与 Dropdown 共用 dropdown-item 体系，suffix 推到尾部 */
const SelectItem = ({
  option,
  active,
  className,
  onClick,
  keyboardActive,
  ref,
}: SelectItemProps) => {
  const { icon, label, suffix, disabled, danger } = option;
  const { cls, vcls } = useCls(
    [
      "dropdown-item",
      active && "dropdown-item--active",
      disabled && "dropdown-item--disabled",
      danger && "dropdown-item--danger",
      keyboardActive && "dropdown-item--keyboard",
    ],
    className,
  );
  return (
    // 键盘导航采用"焦点落在选项"的漫游模式，tabIndex=-1 仅允许脚本聚焦
    <div
      ref={ref}
      className={cls}
      role="option"
      tabIndex={-1}
      aria-selected={active}
      aria-disabled={disabled || undefined}
      onClick={onClick}
    >
      {icon}
      {label}
      {suffix && <span className={vcls("suffix")}>{suffix}</span>}
    </div>
  );
};

/**
 * # Select - 下拉选择器
 * 受控/非受控的下拉单选，基于 RcTrigger，选项复用 dropdown-item 样式体系。
 */
export const Select = forwardRef<HTMLDivElement, SelectProps>(
  (
    {
      value,
      defaultValue,
      options,
      onChange,
      placeholder = "Please select",
      disabled,
      classNames,
      ...props
    },
    ref,
  ) => {
    const [open, setOpen] = useState(false);
    const [inner, setInner] = useState<string | number | undefined>(
      defaultValue,
    );
    /** 键盘导航高亮的选项下标（仅键盘操作时维护，鼠标路径不受影响） */
    const [activeIndex, setActiveIndex] = useState<number | null>(null);
    const triggerRef = useRef<HTMLDivElement | null>(null);
    const itemRefs = useRef<Array<HTMLDivElement | null>>([]);
    /** 标记"打开/移动高亮后需要把 DOM 焦点移到当前高亮项"（键盘打开/移动时置位） */
    const pendingItemFocusRef = useRef(false);

    const current = value !== undefined ? value : inner;
    const selected = options.find((o) => o.value === current);
    const label = selected?.label ?? placeholder;

    const { cls: triggerCls } = useCls(
      ["select", open && "select--open", disabled && "select--disabled"],
      classNames?.trigger,
    );
    // 基类携带 pointer-events:auto（popup root 为 none，点击全靠它），方向由 --vertical 修饰符控制
    const { cls: menuCls } = useCls(
      ["dropdown-menu", "dropdown-menu--vertical"],
      classNames?.dropdown,
    );

    // 外部 ref 与内部 triggerRef（键盘关闭后焦点归还触发器）组合
    const setTriggerRef = (node: HTMLDivElement | null) => {
      triggerRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    };

    const enabledIndexes = () =>
      collectEnabledIndexes(options.length, (i) => !!options[i]?.disabled);

    const handleOpenChange = (next: boolean) => {
      setOpen(next);
      // 关闭时清掉键盘高亮，下次打开重新计算
      if (!next) setActiveIndex(null);
    };

    /** 键盘打开菜单：初始高亮 = 当前选中项（不可导航时取第一项），渲染后焦点移入选项 */
    const openWithKeyboard = (initialIndex: number) => {
      if (initialIndex < 0) return;
      pendingItemFocusRef.current = true;
      setActiveIndex(initialIndex);
      handleOpenChange(true);
    };

    /** 关闭菜单并把焦点还给触发器 */
    const closeAndRefocus = () => {
      if (!open) return;
      handleOpenChange(false);
      triggerRef.current?.focus();
    };

    /** 在非 disabled 选项间移动键盘高亮 */
    const moveActive = (offset: 1 | -1) => {
      const next = moveHighlight(enabledIndexes(), activeIndex, offset);
      if (next >= 0) {
        pendingItemFocusRef.current = true;
        setActiveIndex(next);
      }
    };

    /**
     * 键盘选中当前高亮项：与选项点击语义完全一致
     * （键盘事件按 MouseEvent 透传给用户回调）
     */
    const selectActive = (e: ReactKeyboardEvent) => {
      const option = activeIndex != null ? options[activeIndex] : undefined;
      if (!option || option.disabled) return;
      const event = e as unknown as MouseEvent<HTMLElement>;
      const isSwitch = option.value !== current;
      if (isSwitch) {
        setInner(option.value);
        onChange?.(option.value, option);
      }
      closeAndRefocus();
      // 每次点击都触发（对齐 Trigger）
      option.onClick?.(option.value, event);
      // 仅切换选中时触发（已选中不触发，对齐 Trigger）
      if (isSwitch) option.onSelect?.(option.value, event);
    };

    const handleTriggerKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (disabled) return;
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
            // 初始高亮：当前选中项（ disabled 时回退到第一个可导航项）
            const selectedIndex = options.findIndex(
              (o) => o.value === current && !o.disabled,
            );
            openWithKeyboard(selectedIndex >= 0 ? selectedIndex : enabled[0] ?? -1);
          } else if (activeIndex != null) {
            e.preventDefault();
            selectActive(e);
          }
          break;
        case "Escape":
          // Esc 关闭已由 RcTrigger 全局处理，这里只负责把焦点还给触发器
          closeAndRefocus();
          break;
        default:
          break;
      }
    };

    // 菜单打开期间焦点在选项内，事件冒泡到容器统一处理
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

    return (
      <RcTrigger
        action={disabled ? [] : ["click"]}
        popup={
          <div
            className={menuCls}
            role="listbox"
            tabIndex={-1}
            onKeyDown={handleMenuKeyDown}
          >
            {options.map((option, index) => (
              <SelectItem
                key={option.value}
                option={option}
                active={option.value === current}
                className={classNames?.option}
                keyboardActive={activeIndex === index}
                ref={(el: HTMLDivElement | null) => {
                  itemRefs.current[index] = el;
                }}
                onClick={(e) => {
                  if (option.disabled) return;
                  e.stopPropagation();
                  const isSwitch = option.value !== current;
                  if (isSwitch) {
                    setInner(option.value);
                    onChange?.(option.value, option);
                  }
                  setOpen(false);
                  setActiveIndex(null);
                  // 每次点击都触发（对齐 Trigger）
                  option.onClick?.(option.value, e);
                  // 仅切换选中时触发（已选中不触发，对齐 Trigger）
                  if (isSwitch) option.onSelect?.(option.value, e);
                }}
              />
            ))}
          </div>
        }
        popupPlacement="bottomLeft"
        builtinPlacements={builtinPlacements}
        getPopupContainer={getPopupContainer}
        popupVisible={open}
        onOpenChange={handleOpenChange}
      >
        <div
          {...props}
          ref={setTriggerRef}
          className={triggerCls}
          tabIndex={disabled ? -1 : 0}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-disabled={disabled || undefined}
          onKeyDown={handleTriggerKeyDown}
        >
          <div className="vauid-select-value">{label}</div>
        </div>
      </RcTrigger>
    );
  },
);

Select.displayName = "Select";
