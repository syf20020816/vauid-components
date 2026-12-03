import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { useCls } from "../std/hooks/cls";
import "./index.scss";

// 继承 ButtonHTMLAttributes（含原生 type / disabled 等 button 专属属性），
// HTMLAttributes 不含这些字段
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children?: ReactNode;
  icon?: ReactNode;
  iconPosition?: "left" | "right";
  round?: boolean;
  size?: "small" | "medium" | "large";
  /** 禁用状态 */
  disabled?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      size = "medium",
      children,
      icon,
      iconPosition = "left",
      round = false,
      disabled,
      ...rest
    }: ButtonProps,
    ref,
  ) => {
    const { cls } = useCls(
      [
        icon && children ? "button" : icon ? "button--icon" : "button",
        round && "button--round",
        `button${icon && !children ? "--icon" : ""}--${size}`,
        disabled && "button--disabled",
      ],
      rest.className,
    );

    return (
      <button {...rest} ref={ref} className={cls} disabled={disabled}>
        {iconPosition === "left" && icon}
        {children}
        {iconPosition === "right" && icon}
      </button>
    );
  },
);
