import Link from 'next/link'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '../../../lib/utils'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost'
export type ButtonSize = 'sm' | 'md' | 'lg'

type Common = { variant?: ButtonVariant; size?: ButtonSize; className?: string; children: ReactNode }
type AsLink = Common & { href: string; target?: string; 'aria-label'?: string }
type AsButton = Common & { href?: undefined } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'>

/** One dark pill, one white pill, one ghost. 44 px at the smallest (the tap size), 48 and 56 to 64 px above. A link when it has an href. */
export function Button(props: AsLink | AsButton) {
  const { variant = 'primary', size = 'md', className, children } = props
  const cls = cn('v8-btn', className)
  if (props.href !== undefined) {
    const { href, target } = props
    const outside = /^https?:\/\//.test(href)
    if (outside) return <a className={cls} data-variant={variant} data-size={size} href={href} target={target} rel="noopener noreferrer" aria-label={props['aria-label']}>{children}</a>
    return <Link className={cls} data-variant={variant} data-size={size} href={href} target={target} aria-label={props['aria-label']}>{children}</Link>
  }
  const { variant: _v, size: _s, className: _c, children: _ch, href: _h, type = 'button', ...rest } = props
  void _v; void _s; void _c; void _ch; void _h
  return <button type={type} className={cls} data-variant={variant} data-size={size} {...rest}>{children}</button>
}
