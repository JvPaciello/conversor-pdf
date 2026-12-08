'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { TOOLS } from '@/lib/tools';

/** `short` uses the compact labels (“Word”, “Excel”…) that fit the desktop header. */
export function NavLinks({
  className,
  linkClassName,
  short = false,
}: {
  className?: string;
  linkClassName?: string;
  short?: boolean;
}) {
  const pathname = usePathname();
  return (
    <ul className={className}>
      {TOOLS.map((tool) => {
        const current = pathname === tool.path;
        return (
          <li key={tool.id}>
            <Link
              href={tool.path}
              aria-current={current ? 'page' : undefined}
              className={`${linkClassName} ${current ? 'text-stamp' : 'text-ink-2 hover:text-ink'}`}
            >
              {short ? tool.navLabel : tool.name}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
