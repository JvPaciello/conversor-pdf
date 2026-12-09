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
      {TOOLS.filter((tool) => !short || tool.nav !== false).map((tool) => {
        // The desktop “Converter PDF” entry stands for every PDF-to-X page.
        const current = pathname === tool.path || (short && !!tool.output && TOOLS.some((t) => t.output && t.path === pathname));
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
