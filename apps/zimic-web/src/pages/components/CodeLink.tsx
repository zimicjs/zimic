import Link from '@docusaurus/Link';
import { ReactNode } from 'react';

interface Props {
  href: string;
  children: ReactNode;
}

function CodeLink({ href, children }: Props) {
  return (
    <Link href={href}>
      <code>{children}</code>
    </Link>
  );
}

export default CodeLink;
