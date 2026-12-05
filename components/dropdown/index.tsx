import RcTrigger from "@rc-component/trigger";
import "@rc-component/trigger/assets/index.css";
import { useCls } from "../std/hooks/cls";
import "./index.scss";
import {
  useState,
  useEffect,
  forwardRef,
  useImperativeHandle,
  useRef,
  type ReactNode,
  type MouseEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { getPopupContainer, builtinPlacements } from "../trigger/config";
import { collectEnabledIndexes, moveHighlight } from "../trigger/menuKeyboard";
import type { Option } from "../trigger/types";

export type DropdownPlacement = "top" | "bottom" | "left" | "right";
export type DropdownDirection = "vertical" | "horizontal";
export type DropdownTrigger = "click" | "hover" | "contextMenu";

export interface DropdownProps {
  /** 触发方式，默认 click；contextMenu 为右键弹出在鼠标位置（placement 仅决定防溢出方向） */
  trigger?: DropdownTrigger;
  /** 弹出方向 */
  placement?: DropdownPlacement;
  /** 选项排列方向（horizontal 时自动转为横向排列的菜单） */
  direction?: DropdownDirection;
  /**
   * 选项列表（与 Trigger 的 Option 同构）。
   * onSelect 为 Trigger 的选中语义，Dropdown 不消费，故从类型上排除
   */
  items?: Omit<Option, "onSelect">[];
  /** 自定义下拉内容（优先级高于 items） */
  popup?: ReactNode;
  /** 禁用 */
  disabled?: boolean;
  children?: ReactNode;
  classNames?: {
    trigger?: string;
    dropdown?: string;
    item?: string;
  };
  styles?: {
    trigger?: React.CSSProperties;
    dropdown?: React.CSSProperties;
    item?: React.CSSProperties;
  };
  onOpenChange?: (open: boolean) => void;
}

/** 菜单项内部 props：Dropdown 注入点击处理（useCls 需在组件顶层调用，故抽为独立组件） */
type DropdownItemProps = {
  item: Omit<Option, "onSelect">;
  className?: string;
  style?: React.CSSProperties;
  onClick: (e: MouseEvent<HTMLElement>) => void;
  /** 键盘导航高亮态 */
  keyboardActive?: boolean;
  /** React 19：函数组件 ref 可作为普通 prop 接收，用于键盘导航时聚焦菜单项 */
  ref?: React.Ref<HTMLDivElement>;
};

/** 菜单项：选中/禁用/危险态共用 dropdown-item 修饰符体系，suffix 推到尾部 */
const DropdownItem = ({
  item,
  className,
  style,
  onClick,
  keyboardActive,
  ref,
}: DropdownItemProps) => {
  const { icon, label, suffix, active, disabled, danger } = item;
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
    // 键盘导航采用"焦点落在菜单项"的漫游模式，tabIndex=-1 仅允许脚本聚焦
    <div
      ref={ref}
      className={cls}
      style={style}
      role="menuitem"
      tabIndex={-1}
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
 * Dropdown 通过 ref 暴露已处理好的 className，
 * 方便用户在自定义 popup / trigger 时复用统一样式，无需二次重写。
 */
export interface DropdownRef {
  /** 触发器 className（含 --open / --disabled 修饰） */
  triggerClassName: string;
  /** 弹出菜单 className（含 --vertical / --horizontal 修饰） */
  popupClassName: string;
  /** 菜单项基础 className（未含 disabled / danger 修饰） */
  itemClassName: string;
}

const placementMap: Record<DropdownPlacement, string> = {
  top: "topLeft",
  bottom: "bottomLeft",
  left: "leftTop",
  right: "rightTop",
};

export const Dropdown = forwardRef<DropdownRef, DropdownProps>(
  (
    {
      trigger: triggerType = "click",
      placement = "bottom",
      direction = "vertical",
      items,
      popup,
      disabled,
      children,
      classNames,
      styles,
      onOpenChange,
    },
    ref,
  ) => {
    const [open, setOpen] = useState(false);
    /** 键盘导航高亮的选项下标（仅键盘操作时维护，鼠标路径不受影响） */
    const [activeIndex, setActiveIndex] = useState<number | null>(null);
    const triggerRef = useRef<HTMLDivElement>(null);
    const itemRefs = useRef<Array<HTMLDivElement | null>>([]);
    /** 标记"打开/移动高亮后需要把 DOM 焦点移到当前高亮项"（键盘打开/移动时置位） */
    const pendingItemFocusRef = useRef(false);

    const { cls: menuCls } = useCls(
      ["dropdown-menu", `dropdown-menu--${direction}`],
      classNames?.dropdown,
    );
    const { cls: triggerCls } = useCls(
      [
        "dropdown-trigger",
        open && "dropdown-trigger--open",
        disabled && "dropdown-trigger--disabled",
      ],
      classNames?.trigger,
    );
    const { cls: itemClassName } = useCls("dropdown-item", classNames?.item);

    // 暴露已处理好的 className，供外部自定义 popup / trigger 复用
    useImperativeHandle(
      ref,
      () => ({
        triggerClassName: triggerCls,
        popupClassName: menuCls,
        itemClassName,
      }),
      [triggerCls, menuCls, itemClassName],
    );

    const handleOpenChange = (next: boolean) => {
      if (disabled) return;
      setOpen(next);
      // 关闭时清掉键盘高亮，下次打开重新计算
      if (!next) setActiveIndex(null);
      onOpenChange?.(next);
    };

    const enabledIndexes = () =>
      collectEnabledIndexes(items?.length ?? 0, (i) => !!items?.[i]?.disabled);

    /** 键盘打开菜单：设置初始高亮并等待渲染后把焦点移入菜单项 */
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

    /** 键盘选中当前高亮项：复用菜单项点击语义（键盘事件按 MouseEvent 透传给用户回调） */
    const selectActive = (e: ReactKeyboardEvent) => {
      const item = activeIndex != null ? items?.[activeIndex] : undefined;
      if (!item || item.disabled) return;
      item.onClick?.(item.value, e as unknown as MouseEvent<HTMLElement>);
      closeAndRefocus();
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
            openWithKeyboard(enabled[0] ?? -1);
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

    // 菜单打开期间焦点在菜单项内，事件冒泡到容器统一处理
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

    const popupPlacement = placementMap[placement];
    const isContextMenu = triggerType === "contextMenu";

    const dropdownContent = popup ?? (
      <div
        className={menuCls}
        style={styles?.dropdown}
        role="menu"
        tabIndex={-1}
        onKeyDown={handleMenuKeyDown}
      >
        {items?.map((item, index) => (
          <DropdownItem
            key={item.value}
            item={item}
            className={classNames?.item}
            style={styles?.item}
            keyboardActive={activeIndex === index}
            ref={(el: HTMLDivElement | null) => {
              itemRefs.current[index] = el;
            }}
            onClick={(e: MouseEvent<HTMLElement>) => {
              e.stopPropagation();
              if (item.disabled) return;
              item.onClick?.(item.value, e);
              setOpen(false);
              setActiveIndex(null);
            }}
          />
        ))}
      </div>
    );

    return (
      <RcTrigger
        action={[triggerType]}
        alignPoint={isContextMenu}
        popup={disabled ? null : dropdownContent}
        popupPlacement={popupPlacement}
        builtinPlacements={builtinPlacements}
        getPopupContainer={getPopupContainer}
        popupVisible={open}
        onOpenChange={handleOpenChange}
        mouseEnterDelay={0.1}
        mouseLeaveDelay={0.1}
      >
        <div
          ref={triggerRef}
          className={triggerCls}
          style={styles?.trigger}
          tabIndex={disabled ? -1 : 0}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-disabled={disabled || undefined}
          onKeyDown={handleTriggerKeyDown}
        >
          {children}
        </div>
      </RcTrigger>
    );
  },
);

Dropdown.displayName = "Dropdown";
